import type { IngredientCreate, RecipeCreate, StepCreate } from '../api/recipes';

/** One ingredient row as typed in the form; every field is raw input text. */
export interface IngredientRow {
  key: number;
  originalText: string;
  item: string;
  quantity: string;
  unit: string;
  preparation: string;
}

export interface StepRow {
  key: number;
  instruction: string;
}

export interface RecipeFormValues {
  title: string;
  description: string;
  ingredients: IngredientRow[];
  steps: StepRow[];
}

export type ToPayloadResult =
  | { ok: true; payload: RecipeCreate }
  | { ok: false; errors: string[] };

const nullIfBlank = (value: string): string | null => value.trim() || null;

/**
 * Convert form input into the API request.
 *
 * Completely empty rows are ignored. Optional fields left blank are sent as
 * null; nothing is guessed or filled in (e.g. "salt to taste" stays text with
 * no quantity).
 */
export function toRecipePayload(values: RecipeFormValues): ToPayloadResult {
  const errors: string[] = [];

  if (!values.title.trim()) errors.push('Title is required.');

  const ingredients: IngredientCreate[] = [];
  values.ingredients.forEach((row, index) => {
    const label = `Ingredient ${index + 1}`;
    const details = [row.item, row.quantity, row.unit, row.preparation];
    if (!row.originalText.trim() && details.every((d) => !d.trim())) return;

    if (!row.originalText.trim()) {
      errors.push(`${label}: write the ingredient as it appears in the recipe.`);
    }

    let quantity: number | null = null;
    if (row.quantity.trim()) {
      quantity = Number(row.quantity);
      if (!Number.isFinite(quantity) || quantity < 0) {
        errors.push(`${label}: quantity must be a number of 0 or more.`);
      }
    }

    ingredients.push({
      original_text: row.originalText.trim(),
      item: nullIfBlank(row.item),
      quantity,
      unit: nullIfBlank(row.unit),
      preparation: nullIfBlank(row.preparation),
    });
  });

  const steps: StepCreate[] = values.steps
    .filter((row) => row.instruction.trim())
    .map((row) => ({ instruction: row.instruction.trim() }));

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      content: {
        title: values.title.trim(),
        description: nullIfBlank(values.description),
        ingredients,
        steps,
      },
    },
  };
}
