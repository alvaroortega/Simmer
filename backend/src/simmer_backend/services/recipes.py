"""Recipe persistence.

Functions here never commit: the caller owns the transaction, so several
operations can be combined atomically::

    with SessionLocal.begin() as session:
        created = create_recipe_draft(session, owner_id=owner_id, data=payload)
    # Committed here; rolled back instead if the block raised.
"""

from typing import NamedTuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from simmer_backend.db.models import Recipe, RecipeVersion
from simmer_backend.schemas.recipes import RecipeCreate

SCHEMA_VERSION = 1


class CreatedRecipe(NamedTuple):
    recipe: Recipe
    version: RecipeVersion


def create_recipe_draft(
    session: Session,
    *,
    owner_id: UUID,
    data: RecipeCreate,
) -> CreatedRecipe:
    """Create a recipe and its initial draft version, without committing.

    `owner_id` must come from a trusted source (the authenticated user), never
    from request content. The recipe has no current version until a version
    is approved.
    """
    recipe = Recipe(owner_id=owner_id)
    session.add(recipe)
    # The version references the recipe, so the recipe row must exist first.
    session.flush()

    version = RecipeVersion(
        recipe_id=recipe.id,
        schema_version=SCHEMA_VERSION,
        origin="user_edit",
        review_status="draft",
        # mode="json" turns UUIDs into strings; None stays null.
        content=data.content.model_dump(mode="json"),
    )
    session.add(version)
    session.flush()

    return CreatedRecipe(recipe=recipe, version=version)


def get_recipe_version(
    session: Session,
    *,
    owner_id: UUID,
    recipe_id: UUID,
    version_id: UUID,
) -> RecipeVersion | None:
    """Return one version of an owner's recipe, or None.

    Ownership is part of the query, so a missing version and another owner's
    version are indistinguishable to the caller.
    """
    return session.scalar(
        select(RecipeVersion)
        .join(Recipe, Recipe.id == RecipeVersion.recipe_id)
        .where(
            RecipeVersion.id == version_id,
            RecipeVersion.recipe_id == recipe_id,
            Recipe.owner_id == owner_id,
        )
    )
