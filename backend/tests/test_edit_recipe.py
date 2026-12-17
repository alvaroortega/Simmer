import threading
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import func, select

from simmer_backend.db.models import Recipe, RecipeVersion
from simmer_backend.db.session import SessionLocal
from simmer_backend.schemas.recipes import RecipeContent, RecipeCreate
from simmer_backend.services.recipes import (
    approve_version,
    create_recipe_draft,
    create_recipe_version,
    get_recipe,
)

ORIGINAL = {
    "title": "Tomato pasta",
    "ingredients": [{"original_text": "200 g spaghetti", "quantity": 200, "unit": "g"}],
    "steps": [{"instruction": "Boil the pasta."}],
}


def create(client: TestClient, content: dict[str, Any] = ORIGINAL) -> dict[str, Any]:
    return client.post("/recipes", json={"content": content}).json()


def edit(
    client: TestClient, recipe_id: str, base_version_id: str, content: dict[str, Any]
) -> Response:
    return client.post(
        f"/recipes/{recipe_id}/versions",
        json={"base_version_id": base_version_id, "content": content},
    )


def versions_of(recipe_id: str) -> list[RecipeVersion]:
    with SessionLocal() as session:
        return list(
            session.scalars(
                select(RecipeVersion)
                .where(RecipeVersion.recipe_id == UUID(recipe_id))
                .order_by(RecipeVersion.created_at)
            )
        )


def test_edit_creates_new_current_version_and_keeps_the_old_one(client: TestClient) -> None:
    recipe = create(client)
    original = recipe["current_version"]
    edited_content = {**original["content"], "title": "Creamy tomato pasta"}

    res = edit(client, recipe["id"], original["id"], edited_content)

    assert res.status_code == 201
    body = res.json()
    new = body["current_version"]
    assert body["id"] == recipe["id"]
    assert new["id"] != original["id"]
    assert new["content"]["title"] == "Creamy tomato pasta"
    assert (new["origin"], new["review_status"]) == ("user_edit", "approved")
    assert body["updated_at"] > recipe["updated_at"]

    old, latest = versions_of(recipe["id"])
    assert old.id == UUID(original["id"])
    assert old.content == original["content"]
    assert latest.parent_version_id == old.id
    assert client.get(f"/recipes/{recipe['id']}").json() == body


def test_edit_keeps_ingredient_and_step_ids(client: TestClient) -> None:
    recipe = create(client)
    content = recipe["current_version"]["content"]
    content["ingredients"][0]["original_text"] = "250 g spaghetti"
    content["ingredients"][0]["quantity"] = 250

    new = edit(client, recipe["id"], recipe["current_version"]["id"], content).json()

    new_content = new["current_version"]["content"]
    assert new_content["ingredients"][0]["id"] == content["ingredients"][0]["id"]
    assert new_content["steps"][0]["id"] == content["steps"][0]["id"]
    assert new_content["ingredients"][0]["quantity"] == 250


def test_edited_recipe_moves_to_top_of_list(client: TestClient) -> None:
    first = create(client, {**ORIGINAL, "title": "First"})
    create(client, {**ORIGINAL, "title": "Second"})

    edit(
        client, first["id"], first["current_version"]["id"], {**ORIGINAL, "title": "First, edited"}
    )

    assert [i["title"] for i in client.get("/recipes").json()["items"]] == [
        "First, edited",
        "Second",
    ]


def test_stale_base_version_is_rejected(client: TestClient) -> None:
    recipe = create(client)
    base = recipe["current_version"]["id"]
    assert edit(client, recipe["id"], base, {**ORIGINAL, "title": "Edit 1"}).status_code == 201

    res = edit(client, recipe["id"], base, {**ORIGINAL, "title": "Edit 2"})

    assert res.status_code == 409
    assert res.json() == {"detail": "The recipe has changed since it was loaded"}
    assert len(versions_of(recipe["id"])) == 2
    assert client.get(f"/recipes/{recipe['id']}").json()["current_version"]["content"]["title"] == (
        "Edit 1"
    )


def test_base_version_from_another_recipe_is_rejected(client: TestClient) -> None:
    recipe = create(client)
    other = create(client)

    res = edit(client, recipe["id"], other["current_version"]["id"], ORIGINAL)

    assert res.status_code == 409
    assert len(versions_of(recipe["id"])) == 1


def test_concurrent_edits_cannot_both_win(client: TestClient, owner_id: UUID) -> None:
    recipe = create(client)
    recipe_id, base = UUID(recipe["id"]), UUID(recipe["current_version"]["id"])
    responses: list[Response] = []

    with SessionLocal.begin() as session:
        locked = get_recipe(session, owner_id=owner_id, recipe_id=recipe_id, for_update=True)
        assert locked is not None

        competing = threading.Thread(
            target=lambda: responses.append(
                edit(client, recipe["id"], str(base), {**ORIGINAL, "title": "Second edit"})
            )
        )
        competing.start()
        competing.join(timeout=0.5)
        assert competing.is_alive(), "the competing edit should wait for the row lock"

        version = create_recipe_version(
            session,
            recipe=locked,
            base_version_id=base,
            content=RecipeContent.model_validate({**ORIGINAL, "title": "First edit"}),
        )
        approve_version(session, recipe=locked, version=version)

    competing.join(timeout=5)
    assert [r.status_code for r in responses] == [409]
    assert len(versions_of(recipe["id"])) == 2


def test_unknown_other_owners_and_archived_recipes_are_404(
    client: TestClient, owner_id: UUID
) -> None:
    archived = create(client)
    with SessionLocal.begin() as session:
        session.get_one(Recipe, UUID(archived["id"])).archived_at = func.now()

        data = RecipeCreate.model_validate({"content": ORIGINAL})
        theirs, their_version = create_recipe_draft(session, owner_id=uuid4(), data=data)
        approve_version(session, recipe=theirs, version=their_version)
    assert theirs.owner_id != owner_id

    cases = [
        (str(uuid4()), str(uuid4())),
        (str(theirs.id), str(their_version.id)),
        (archived["id"], archived["current_version"]["id"]),
    ]
    for recipe_id, base in cases:
        res = edit(client, recipe_id, base, ORIGINAL)
        assert res.status_code == 404
        assert res.json() == {"detail": "Recipe not found"}

    assert len(versions_of(str(theirs.id))) == 1
    assert len(versions_of(archived["id"])) == 1


@pytest.mark.parametrize(
    "body",
    [
        {"base_version_id": "not-a-uuid", "content": ORIGINAL},
        {"content": ORIGINAL},
        {"base_version_id": str(uuid4()), "content": {**ORIGINAL, "title": " "}},
        {"base_version_id": str(uuid4()), "content": ORIGINAL, "owner_id": str(uuid4())},
    ],
)
def test_invalid_requests_are_422(client: TestClient, body: dict[str, Any]) -> None:
    recipe = create(client)

    res = client.post(f"/recipes/{recipe['id']}/versions", json=body)

    assert res.status_code == 422
    assert len(versions_of(recipe["id"])) == 1
