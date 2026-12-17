from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, text

from simmer_backend.db.models import Recipe, RecipeVersion
from simmer_backend.db.session import SessionLocal
from simmer_backend.schemas.recipes import RecipeCreate
from simmer_backend.services.recipes import (
    CreatedRecipe,
    approve_version,
    create_recipe_draft,
    get_recipe,
    get_recipe_version,
)

OWNER = UUID("00000000-0000-4000-8000-0000000000a1")
OTHER_OWNER = UUID("00000000-0000-4000-8000-0000000000b2")

PAYLOAD = RecipeCreate.model_validate(
    {
        "content": {
            "title": "Tomato pasta",
            "ingredients": [
                {
                    "original_text": "200 g spaghetti",
                    "item": "spaghetti",
                    "quantity": 200,
                    "unit": "g",
                },
                {"original_text": "add cream", "item": "cream"},
            ],
            "steps": [{"instruction": "Boil the pasta."}],
        }
    }
)


def create(owner_id: UUID = OWNER) -> CreatedRecipe:
    with SessionLocal.begin() as session:
        return create_recipe_draft(session, owner_id=owner_id, data=PAYLOAD)


def test_creates_recipe_and_initial_draft() -> None:
    recipe, version = create()

    # Usable after the transaction closed: server defaults were loaded on insert.
    assert recipe.owner_id == OWNER
    assert recipe.current_version_id is None
    assert recipe.created_at is not None and recipe.updated_at is not None
    assert recipe.archived_at is None

    assert version.recipe_id == recipe.id
    assert version.origin == "user_edit"
    assert version.review_status == "draft"
    assert version.schema_version == 1
    assert version.parent_version_id is None
    assert version.approved_at is None
    assert version.created_at is not None


def test_retrieves_persisted_version_for_its_owner() -> None:
    recipe, version = create()

    with SessionLocal() as session:
        found = get_recipe_version(
            session, owner_id=OWNER, recipe_id=recipe.id, version_id=version.id
        )
        stored_recipe = session.get(Recipe, recipe.id)

    assert found is not None
    assert found.id == version.id
    assert found.content == PAYLOAD.content.model_dump(mode="json")
    assert found.content["ingredients"][1]["quantity"] is None
    assert stored_recipe is not None and stored_recipe.current_version_id is None


def test_content_is_stored_as_json_with_uuid_strings_and_nulls() -> None:
    _, version = create()

    with SessionLocal() as session:
        row = session.execute(
            text(
                """
                SELECT jsonb_typeof(content -> 'ingredients' -> 0 -> 'id') AS id_type,
                       content -> 'ingredients' -> 0 ->> 'id'               AS id_value,
                       jsonb_typeof(content -> 'ingredients' -> 1 -> 'quantity') AS qty_type,
                       jsonb_typeof(content -> 'steps' -> 0 -> 'id')        AS step_id_type
                FROM recipe_versions WHERE id = :id
                """
            ),
            {"id": version.id},
        ).one()

    assert row.id_type == "string"
    assert row.id_value == str(PAYLOAD.content.ingredients[0].id)
    assert row.qty_type == "null"
    assert row.step_id_type == "string"


def test_rollback_persists_neither_record() -> None:
    class Abort(Exception):
        pass

    with pytest.raises(Abort):
        with SessionLocal.begin() as session:
            recipe, version = create_recipe_draft(session, owner_id=OWNER, data=PAYLOAD)
            # Both rows were flushed inside the transaction...
            assert session.get(RecipeVersion, version.id) is not None
            raise Abort

    # ...and neither survives the rollback.
    with SessionLocal() as session:
        assert session.get(Recipe, recipe.id) is None
        assert session.get(RecipeVersion, version.id) is None
        assert session.scalar(select(Recipe).limit(1)) is None


def test_service_does_not_commit() -> None:
    with SessionLocal() as session:
        recipe, _ = create_recipe_draft(session, owner_id=OWNER, data=PAYLOAD)
        session.rollback()

    with SessionLocal() as session:
        assert session.get(Recipe, recipe.id) is None


def test_other_owner_and_missing_records_look_identical() -> None:
    recipe, version = create()
    other_recipe, other_version = create(owner_id=OTHER_OWNER)

    with SessionLocal() as session:
        lookups = {
            "other owner": dict(owner_id=OTHER_OWNER, recipe_id=recipe.id, version_id=version.id),
            "missing version": dict(owner_id=OWNER, recipe_id=recipe.id, version_id=uuid4()),
            "missing recipe": dict(owner_id=OWNER, recipe_id=uuid4(), version_id=version.id),
            "version of a different recipe": dict(
                owner_id=OWNER, recipe_id=recipe.id, version_id=other_version.id
            ),
        }
        for label, args in lookups.items():
            assert get_recipe_version(session, **args) is None, label

        # The other owner can still read their own record.
        assert (
            get_recipe_version(
                session,
                owner_id=OTHER_OWNER,
                recipe_id=other_recipe.id,
                version_id=other_version.id,
            )
            is not None
        )


def create_approved(owner_id: UUID = OWNER) -> CreatedRecipe:
    with SessionLocal.begin() as session:
        created = create_recipe_draft(session, owner_id=owner_id, data=PAYLOAD)
        approve_version(session, recipe=created.recipe, version=created.version)
        return created


def test_approve_version_makes_draft_current() -> None:
    recipe, version = create_approved()

    # Readable after the transaction closed.
    assert version.review_status == "approved"
    assert version.approved_at is not None
    assert recipe.current_version_id == version.id
    # Same database clock and transaction as the insert, so never "before" creation.
    assert version.approved_at == version.created_at == recipe.created_at

    with SessionLocal() as session:
        stored_recipe = session.get(Recipe, recipe.id)
        stored_version = session.get(RecipeVersion, version.id)
    assert stored_recipe is not None and stored_recipe.current_version_id == version.id
    assert stored_version is not None and stored_version.review_status == "approved"
    assert stored_version.approved_at == version.approved_at


def test_approve_version_rejects_non_drafts() -> None:
    with SessionLocal.begin() as session:
        recipe, version = create_recipe_draft(session, owner_id=OWNER, data=PAYLOAD)
        approve_version(session, recipe=recipe, version=version)
        with pytest.raises(ValueError, match="Only drafts"):
            approve_version(session, recipe=recipe, version=version)


def test_approve_version_rejects_version_of_another_recipe() -> None:
    with SessionLocal.begin() as session:
        first, _ = create_recipe_draft(session, owner_id=OWNER, data=PAYLOAD)
        _, second_version = create_recipe_draft(session, owner_id=OWNER, data=PAYLOAD)
        with pytest.raises(ValueError, match="does not belong"):
            approve_version(session, recipe=first, version=second_version)
        assert first.current_version_id is None
        assert second_version.review_status == "draft"


def test_get_recipe_is_owner_scoped_and_hides_archived() -> None:
    recipe, _ = create_approved()
    archived, _ = create_approved()
    with SessionLocal.begin() as session:
        session.get(Recipe, archived.id).archived_at = func.now()

    with SessionLocal() as session:
        found = get_recipe(session, owner_id=OWNER, recipe_id=recipe.id)
        assert found is not None and found.id == recipe.id
        assert get_recipe(session, owner_id=OTHER_OWNER, recipe_id=recipe.id) is None
        assert get_recipe(session, owner_id=OWNER, recipe_id=uuid4()) is None
        assert get_recipe(session, owner_id=OWNER, recipe_id=archived.id) is None
