from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import func

from simmer_backend.db.models import Recipe
from simmer_backend.db.session import SessionLocal
from simmer_backend.schemas.recipes import RecipeCreate
from simmer_backend.services.recipes import approve_version, create_recipe_draft

PAYLOAD = {
    "content": {
        "title": "Weeknight tomato pasta",
        "ingredients": [{"original_text": "add cream", "item": "cream"}],
        "steps": [{"instruction": "Boil the pasta."}],
    }
}
NOT_FOUND = {"detail": "Recipe not found"}


def test_returns_own_recipe_as_created(client: TestClient) -> None:
    created = client.post("/recipes", json=PAYLOAD).json()

    res = client.get(f"/recipes/{created['id']}")

    assert res.status_code == 200
    assert res.json() == created


def test_unknown_recipe_is_404(client: TestClient) -> None:
    res = client.get(f"/recipes/{uuid4()}")

    assert res.status_code == 404
    assert res.json() == NOT_FOUND


def test_other_owners_recipe_is_indistinguishable_from_missing(
    client: TestClient, owner_id: UUID
) -> None:
    other_owner = uuid4()
    assert other_owner != owner_id
    with SessionLocal.begin() as session:
        recipe, version = create_recipe_draft(
            session, owner_id=other_owner, data=RecipeCreate.model_validate(PAYLOAD)
        )
        approve_version(session, recipe=recipe, version=version)

    res = client.get(f"/recipes/{recipe.id}")

    assert res.status_code == 404
    assert res.json() == NOT_FOUND


def test_archived_recipe_is_404(client: TestClient) -> None:
    created = client.post("/recipes", json=PAYLOAD).json()
    with SessionLocal.begin() as session:
        session.get(Recipe, UUID(created["id"])).archived_at = func.now()

    res = client.get(f"/recipes/{created['id']}")

    assert res.status_code == 404
    assert res.json() == NOT_FOUND


def test_draft_only_recipe_is_404_for_now(client: TestClient, owner_id: UUID) -> None:
    # Documents the known gap: no approved version means no current version yet.
    with SessionLocal.begin() as session:
        recipe, _ = create_recipe_draft(
            session, owner_id=owner_id, data=RecipeCreate.model_validate(PAYLOAD)
        )

    assert client.get(f"/recipes/{recipe.id}").status_code == 404


def test_malformed_id_is_422(client: TestClient) -> None:
    assert client.get("/recipes/not-a-uuid").status_code == 422
