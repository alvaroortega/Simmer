from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from simmer_backend.api.dependencies import CurrentOwnerDep, SessionDep
from simmer_backend.db.models import Recipe, RecipeVersion
from simmer_backend.schemas.recipes import (
    RecipeCreate,
    RecipeListRead,
    RecipeRead,
    RecipeSummaryRead,
    RecipeVersionCreate,
    RecipeVersionRead,
)
from simmer_backend.services.recipes import (
    StaleVersionError,
    approve_version,
    create_recipe_draft,
    create_recipe_version,
    get_recipe,
    get_recipe_version,
    list_recipes,
)

router = APIRouter(prefix="/recipes", tags=["recipes"])


def _recipe_read(recipe: Recipe, version: RecipeVersion) -> RecipeRead:
    return RecipeRead(
        id=recipe.id,
        created_at=recipe.created_at,
        updated_at=recipe.updated_at,
        current_version=RecipeVersionRead.model_validate(version),
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_recipe(
    payload: RecipeCreate,
    session: SessionDep,
    owner_id: CurrentOwnerDep,
) -> RecipeRead:
    """Create a manually entered recipe.

    Manual entries are approved immediately (decision A11); review-before-
    approval applies to extracted and AI-proposed versions.
    """
    with session.begin():
        recipe, version = create_recipe_draft(session, owner_id=owner_id, data=payload)
        approve_version(session, recipe=recipe, version=version)

    return _recipe_read(recipe, version)


@router.get("")
def read_recipes(
    session: SessionDep,
    owner_id: CurrentOwnerDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> RecipeListRead:
    """List the owner's recipes, most recently updated first."""
    page = list_recipes(session, owner_id=owner_id, limit=limit, offset=offset)
    return RecipeListRead(
        items=[RecipeSummaryRead(**item._asdict()) for item in page.items],
        limit=limit,
        offset=offset,
        has_more=page.has_more,
    )


@router.get("/{recipe_id}")
def read_recipe(
    recipe_id: UUID,
    session: SessionDep,
    owner_id: CurrentOwnerDep,
) -> RecipeRead:
    """Return a recipe with its current approved version.

    Missing, archived and other owners' recipes all return the same 404.
    """
    not_found = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")

    recipe = get_recipe(session, owner_id=owner_id, recipe_id=recipe_id)
    # Known gap: a recipe whose only version is still a draft (future extraction
    # flow) has no current version and is reported as not found for now.
    if recipe is None or recipe.current_version_id is None:
        raise not_found

    version = get_recipe_version(
        session,
        owner_id=owner_id,
        recipe_id=recipe.id,
        version_id=recipe.current_version_id,
    )
    if version is None:
        raise not_found

    return _recipe_read(recipe, version)


@router.post("/{recipe_id}/versions", status_code=status.HTTP_201_CREATED)
def edit_recipe(
    recipe_id: UUID,
    payload: RecipeVersionCreate,
    session: SessionDep,
    owner_id: CurrentOwnerDep,
) -> RecipeRead:
    """Save an edit as a new version and make it current; earlier versions are kept.

    Manual edits are approved immediately, like new manual recipes (A11). Returns
    409 if the recipe changed after `base_version_id` was loaded.
    """
    with session.begin():
        recipe = get_recipe(session, owner_id=owner_id, recipe_id=recipe_id, for_update=True)
        if recipe is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")
        try:
            version = create_recipe_version(
                session,
                recipe=recipe,
                base_version_id=payload.base_version_id,
                content=payload.content,
            )
        except StaleVersionError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The recipe has changed since it was loaded",
            ) from None
        approve_version(session, recipe=recipe, version=version)

    return _recipe_read(recipe, version)
