from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func

from simmer_backend.db.models import Recipe
from simmer_backend.db.session import SessionLocal
from simmer_backend.schemas.recipes import RecipeCreate
from simmer_backend.services.recipes import approve_version, create_recipe_draft


def create(client: TestClient, title: str) -> str:
    return client.post("/recipes", json={"content": {"title": title}}).json()["id"]


def titles(client: TestClient, **params: int) -> list[str]:
    return [item["title"] for item in client.get("/recipes", params=params).json()["items"]]


def test_empty_list(client: TestClient) -> None:
    res = client.get("/recipes")

    assert res.status_code == 200
    assert res.json() == {"items": [], "limit": 50, "offset": 0, "has_more": False}


def test_lists_recipes_newest_first(client: TestClient) -> None:
    first = create(client, "Soup")
    second = create(client, "Salad")

    items = client.get("/recipes").json()["items"]

    assert [(i["id"], i["title"]) for i in items] == [(second, "Salad"), (first, "Soup")]
    assert all(i.keys() == {"id", "title", "updated_at"} for i in items)


def test_orders_by_last_update_not_creation(client: TestClient) -> None:
    older = create(client, "Older")
    create(client, "Newer")
    with SessionLocal.begin() as session:
        session.get(Recipe, UUID(older)).updated_at = func.now()

    assert titles(client) == ["Older", "Newer"]


def test_lists_only_own_active_approved_recipes(client: TestClient, owner_id: UUID) -> None:
    create(client, "Visible")
    archived = create(client, "Archived")
    with SessionLocal.begin() as session:
        session.get(Recipe, UUID(archived)).archived_at = func.now()

        data = RecipeCreate.model_validate({"content": {"title": "Draft only"}})
        create_recipe_draft(session, owner_id=owner_id, data=data)

        data = RecipeCreate.model_validate({"content": {"title": "Someone else's"}})
        recipe, version = create_recipe_draft(session, owner_id=uuid4(), data=data)
        approve_version(session, recipe=recipe, version=version)

    assert titles(client) == ["Visible"]


def test_paginates_without_gaps_or_overlap(client: TestClient) -> None:
    for title in ["A", "B", "C"]:
        create(client, title)

    first = client.get("/recipes", params={"limit": 2}).json()
    second = client.get("/recipes", params={"limit": 2, "offset": 2}).json()

    assert [i["title"] for i in first["items"]] == ["C", "B"]
    assert first["has_more"] is True
    assert [i["title"] for i in second["items"]] == ["A"]
    assert second["has_more"] is False
    assert (second["limit"], second["offset"]) == (2, 2)


def test_has_more_is_false_when_page_is_exactly_full(client: TestClient) -> None:
    create(client, "A")
    create(client, "B")

    assert client.get("/recipes", params={"limit": 2}).json()["has_more"] is False


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"limit": "x"}])
def test_rejects_invalid_paging(client: TestClient, params: dict[str, object]) -> None:
    assert client.get("/recipes", params=params).status_code == 422
