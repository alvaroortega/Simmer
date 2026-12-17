import type { IngredientCreate, RecipeContent, RecipeCreate, StepCreate } from '../api/recipes';

export interface IngredientRow {
  key: number;
  id?: string;
  originalText: string;
  item: string;
  quantity: string;
  unit: string;
  preparation: string;
}

export interface StepRow {
  key: number;
  id?: string;
  instruction: string;
}

export interface RecipeFormValues {
  title: string;
  description: string;
  ingredients: IngredientRow[];
  steps: StepRow[];
}

export interface FormRowIndexes {
  ingredientFormRows: number[];
  stepFormRows: number[];
}

export type ToPayloadResult =
  | ({ ok: true; payload: RecipeCreate } & FormRowIndexes)
  | { ok: false; errors: string[] };

const nullIfBlank = (value: string): string | null => value.trim() || null;
const isBlank = (value: string): boolean => !value.trim();

export function toRecipePayload(values: RecipeFormValues): ToPayloadResult {
  const errors: string[] = [];
  if (isBlank(values.title)) errors.push('Title is required.');

  const ingredients: IngredientCreate[] = [];
  const ingredientFormRows: number[] = [];
  values.ingredients.forEach((row, index) => {
    const label = `Ingredient ${index + 1}`;
    const hasDetails = [row.item, row.quantity, row.unit, row.preparation].some((d) => !isBlank(d));
    if (isBlank(row.originalText) && !hasDetails) return;

    if (isBlank(row.originalText)) {
      errors.push(`${label}: write the ingredient as it appears in the recipe.`);
    }

    const quantity = isBlank(row.quantity) ? null : Number(row.quantity);
    if (quantity !== null && !(Number.isFinite(quantity) && quantity >= 0)) {
      errors.push(`${label}: quantity must be a number of 0 or more.`);
    }

    ingredients.push({
      ...(row.id && { id: row.id }),
      original_text: row.originalText.trim(),
      item: nullIfBlank(row.item),
      quantity,
      unit: nullIfBlank(row.unit),
      preparation: nullIfBlank(row.preparation),
    });
    ingredientFormRows.push(index);
  });

  const steps: StepCreate[] = [];
  const stepFormRows: number[] = [];
  values.steps.forEach((row, index) => {
    if (isBlank(row.instruction)) return;
    steps.push({ ...(row.id && { id: row.id }), instruction: row.instruction.trim() });
    stepFormRows.push(index);
  });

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
    ingredientFormRows,
    stepFormRows,
  };
}

export function toFormValues(content: RecipeContent, nextKey: () => number): RecipeFormValues {
  return {
    title: content.title,
    description: content.description ?? '',
    ingredients: content.ingredients.map((ingredient) => ({
      key: nextKey(),
      id: ingredient.id,
      originalText: ingredient.original_text,
      item: ingredient.item ?? '',
      quantity: ingredient.quantity === null ? '' : String(ingredient.quantity),
      unit: ingredient.unit ?? '',
      preparation: ingredient.preparation ?? '',
    })),
    steps: content.steps.map((step) => ({
      key: nextKey(),
      id: step.id,
      instruction: step.instruction,
    })),
  };
}

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  original_text: 'ingredient text',
  instruction: 'instruction',
};

const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? field;

export function describeApiError(
  loc: (string | number)[],
  msg: string,
  { ingredientFormRows, stepFormRows }: FormRowIndexes,
): string {
  const [, , section, position, field] = loc; // ["body", "content", section, position, field]

  if (typeof position === 'number' && (section === 'ingredients' || section === 'steps')) {
    const isIngredient = section === 'ingredients';
    const formRow = (isIngredient ? ingredientFormRows : stepFormRows)[position] ?? position;
    const where = `${isIngredient ? 'Ingredient' : 'Step'} ${formRow + 1}`;
    return typeof field === 'string' ? `${where} ${fieldLabel(field)}: ${msg}` : `${where}: ${msg}`;
  }
  if (typeof section === 'string' && position === undefined) {
    return `${fieldLabel(section)}: ${msg}`;
  }
  return msg;
}
