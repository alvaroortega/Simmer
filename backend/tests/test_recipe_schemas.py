from typing import Any
from uuid import UUID

import pytest
from pydantic import ValidationError

from simmer_backend.schemas.recipes import RecipeContent, RecipeCreate

DUP_ID = "11111111-1111-4111-8111-111111111111"


def content(**fields: Any) -> dict[str, Any]:
    return {"content": {"title": "Tomato pasta", **fields}}


def ingredient(**fields: Any) -> dict[str, Any]:
    return content(ingredients=[{"original_text": "salt", **fields}])


def test_valid_draft_keeps_unknowns_null_and_source_wording() -> None:
    data = RecipeCreate.model_validate(
        content(
            ingredients=[
                {
                    "original_text": "200 g spaghetti",
                    "item": "spaghetti",
                    "quantity": 200,
                    "unit": "g",
                },
                {"original_text": "salt to taste", "item": "salt"},
                {"original_text": "2-3 cloves garlic"},
            ],
            steps=[{"instruction": "Boil."}, {"instruction": "Season."}],
        )
    )

    spaghetti, salt, garlic = data.content.ingredients
    assert spaghetti.quantity == 200 and spaghetti.unit == "g"
    # Nothing is invented for vague or ranged amounts.
    assert salt.quantity is None and salt.unit is None
    assert garlic.original_text == "2-3 cloves garlic"
    assert garlic.item is None and garlic.quantity is None
    # List position is step order; IDs are generated when omitted.
    assert [s.instruction for s in data.content.steps] == ["Boil.", "Season."]
    assert all(isinstance(e.id, UUID) for e in [*data.content.ingredients, *data.content.steps])


def test_minimal_draft_is_allowed_with_independent_lists() -> None:
    a = RecipeContent(title="A")
    b = RecipeContent(title="B")
    a.ingredients.append(RecipeCreate.model_validate(ingredient()).content.ingredients[0])

    assert b.ingredients == [] and b.steps == []


def test_strings_are_trimmed_and_blank_optionals_become_null() -> None:
    data = RecipeCreate.model_validate(
        {
            "content": {
                "title": "  Tomato pasta  ",
                "description": "   ",
                "ingredients": [{"original_text": " salt ", "unit": "", "preparation": " "}],
            }
        }
    )

    assert data.content.title == "Tomato pasta"
    assert data.content.description is None
    ing = data.content.ingredients[0]
    assert ing.original_text == "salt"
    assert ing.unit is None and ing.preparation is None


def test_title_length_limit_applies_after_trimming() -> None:
    assert RecipeCreate.model_validate(content(title=f"  {'a' * 300}  "))
    with pytest.raises(ValidationError):
        RecipeCreate.model_validate(content(title="a" * 301))


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param(content(title="   "), id="blank title"),
        pytest.param({"content": {}}, id="missing title"),
        pytest.param(content(steps=[{"instruction": "  "}]), id="blank instruction"),
        pytest.param(content(ingredients=[{"original_text": " "}]), id="blank original_text"),
        pytest.param(ingredient(quantity=-1), id="negative quantity"),
        pytest.param(ingredient(quantity=float("inf")), id="infinite quantity"),
        pytest.param(ingredient(quantity=float("nan")), id="nan quantity"),
        pytest.param(ingredient(quantity="200"), id="string quantity"),
        pytest.param(ingredient(quantity="to taste"), id="text quantity"),
        pytest.param(ingredient(quantity=True), id="boolean quantity"),
        pytest.param(
            content(
                ingredients=[
                    {"id": DUP_ID, "original_text": "a"},
                    {"id": DUP_ID, "original_text": "b"},
                ]
            ),
            id="duplicate ingredient ids",
        ),
        pytest.param(
            content(steps=[{"id": DUP_ID, "instruction": "a"}, {"id": DUP_ID, "instruction": "b"}]),
            id="duplicate step ids",
        ),
        pytest.param(content(unexpected=True), id="unknown content field"),
        pytest.param(ingredient(grams=5), id="unknown ingredient field"),
    ],
)
def test_rejects_invalid_content(payload: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        RecipeCreate.model_validate(payload)


@pytest.mark.parametrize(
    "field",
    ["owner_id", "review_status", "origin", "schema_version", "approved_at"],
)
def test_rejects_ownership_and_lifecycle_fields(field: str) -> None:
    # Neither at the top level nor inside content.
    with pytest.raises(ValidationError):
        RecipeCreate.model_validate({**content(), field: "x"})
    with pytest.raises(ValidationError):
        RecipeCreate.model_validate(content(**{field: "x"}))
