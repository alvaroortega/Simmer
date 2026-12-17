"""Recipe persistence.

Functions here never commit: the caller owns the transaction, so several
operations can be combined atomically::

    with SessionLocal.begin() as session:
        created = create_recipe_draft(session, owner_id=owner_id, data=payload)
    # Committed here; rolled back instead if the block raised.
"""

from datetime import datetime
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from simmer_backend.db.models import Recipe, RecipeVersion
from simmer_backend.schemas.recipes import RecipeContent, RecipeCreate

SCHEMA_VERSION = 1


class StaleVersionError(Exception):
    """The edit was based on a version that is no longer the recipe's current one."""


class CreatedRecipe(NamedTuple):
    recipe: Recipe
    version: RecipeVersion


class RecipeSummary(NamedTuple):
    id: UUID
    title: str
    updated_at: datetime


class RecipeSummaryPage(NamedTuple):
    items: list[RecipeSummary]
    has_more: bool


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

    version = _add_draft_version(session, recipe_id=recipe.id, content=data.content)
    return CreatedRecipe(recipe=recipe, version=version)


def create_recipe_version(
    session: Session,
    *,
    recipe: Recipe,
    base_version_id: UUID,
    content: RecipeContent,
) -> RecipeVersion:
    """Add a draft version edited from `base_version_id`, without committing.

    Load `recipe` with `get_recipe(..., for_update=True)` so concurrent edits
    can't both pass the staleness check.
    """
    if recipe.current_version_id != base_version_id:
        raise StaleVersionError
    return _add_draft_version(
        session, recipe_id=recipe.id, content=content, parent_version_id=base_version_id
    )


def _add_draft_version(
    session: Session,
    *,
    recipe_id: UUID,
    content: RecipeContent,
    parent_version_id: UUID | None = None,
) -> RecipeVersion:
    version = RecipeVersion(
        recipe_id=recipe_id,
        parent_version_id=parent_version_id,
        schema_version=SCHEMA_VERSION,
        origin="user_edit",
        review_status="draft",
        # mode="json" turns UUIDs into strings; None stays null.
        content=content.model_dump(mode="json"),
    )
    session.add(version)
    session.flush()
    return version


def approve_version(session: Session, *, recipe: Recipe, version: RecipeVersion) -> None:
    """Approve a draft and make it the recipe's current version, without committing."""
    if version.recipe_id != recipe.id:
        raise ValueError("Version does not belong to this recipe")
    if version.review_status != "draft":
        raise ValueError(f"Only drafts can be approved, not {version.review_status!r} versions")

    version.review_status = "approved"
    # Use the database clock, like created_at/updated_at, so timestamps are
    # comparable (the app and DB clocks can differ).
    version.approved_at = func.now()
    recipe.current_version_id = version.id
    session.flush()
    # An assigned SQL expression isn't loaded back by the flush; load it now so
    # it stays readable after the caller's session closes.
    session.refresh(version, attribute_names=["approved_at"])


def get_recipe(
    session: Session,
    *,
    owner_id: UUID,
    recipe_id: UUID,
    for_update: bool = False,
) -> Recipe | None:
    """Return an owner's non-archived recipe, or None.

    As with get_recipe_version, a missing recipe and another owner's recipe
    are indistinguishable to the caller. `for_update` locks the row until the
    transaction ends.
    """
    query = select(Recipe).where(
        Recipe.id == recipe_id,
        Recipe.owner_id == owner_id,
        Recipe.archived_at.is_(None),
    )
    if for_update:
        query = query.with_for_update()
    return session.scalar(query)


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


def list_recipes(
    session: Session,
    *,
    owner_id: UUID,
    limit: int,
    offset: int,
) -> RecipeSummaryPage:
    """Owner's non-archived recipes that have an approved version, newest first."""
    rows = session.execute(
        select(
            Recipe.id,
            RecipeVersion.content["title"].astext.label("title"),
            Recipe.updated_at,
        )
        .join(RecipeVersion, RecipeVersion.id == Recipe.current_version_id)
        .where(Recipe.owner_id == owner_id, Recipe.archived_at.is_(None))
        .order_by(Recipe.updated_at.desc(), Recipe.id.desc())
        .limit(limit + 1)
        .offset(offset)
    ).all()

    items = [RecipeSummary(*row) for row in rows[:limit]]
    return RecipeSummaryPage(items=items, has_more=len(rows) > limit)
