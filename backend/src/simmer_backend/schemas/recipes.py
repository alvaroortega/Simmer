from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator


def _blank_to_none(value: object) -> object:
    if isinstance(value, str) and not value.strip():
        return None
    return value


# Optional free text: a blank value means "not provided" and is stored as null.
OptionalText = Annotated[str | None, BeforeValidator(_blank_to_none)]


class InputModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        # Defaulted fields (ids, lists) are optional in requests but always
        # present in responses; publish them as required in response schemas.
        json_schema_serialization_defaults_required=True,
    )


class IngredientInput(InputModel):
    id: UUID = Field(default_factory=uuid4)
    # Source wording such as "to taste" or "2-3 cloves" is kept here verbatim;
    # quantity/unit are only set when actually known.
    original_text: str = Field(min_length=1)
    item: OptionalText = None
    quantity: float | None = Field(
        default=None,
        ge=0,
        allow_inf_nan=False,
        # Real numbers only: no "200" strings or booleans coerced to numbers.
        strict=True,
    )
    unit: OptionalText = None
    preparation: OptionalText = None


class StepInput(InputModel):
    id: UUID = Field(default_factory=uuid4)
    instruction: str = Field(min_length=1)


class RecipeContent(InputModel):
    """Manual-entry recipe content (schema_version 1).

    Step order is the list order. Drafts may be incomplete.
    """

    title: str = Field(min_length=1, max_length=300)
    description: OptionalText = None
    language: OptionalText = None
    ingredients: list[IngredientInput] = Field(default_factory=list)
    steps: list[StepInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def _ids_are_unique(self) -> Self:
        for name, entries in (("ingredients", self.ingredients), ("steps", self.steps)):
            ids = [entry.id for entry in entries]
            if len(ids) != len(set(ids)):
                raise ValueError(f"{name} contain duplicate ids")
        return self


class RecipeCreate(InputModel):
    content: RecipeContent


class RecipeVersionCreate(InputModel):
    base_version_id: UUID
    content: RecipeContent


class RecipeVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    schema_version: int
    origin: Literal["extracted", "user_edit", "ai_proposal"]
    review_status: Literal["draft", "approved", "rejected"]
    content: RecipeContent
    created_at: datetime
    approved_at: datetime | None


class RecipeRead(BaseModel):
    id: UUID
    created_at: datetime
    updated_at: datetime
    current_version: RecipeVersionRead


class RecipeSummaryRead(BaseModel):
    id: UUID
    title: str
    updated_at: datetime


class RecipeListRead(BaseModel):
    items: list[RecipeSummaryRead]
    limit: int
    offset: int
    has_more: bool
