import { type FormEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { ApiError } from '../api/client';
import { createRecipe } from '../api/recipes';
import styles from './new-recipe-page.module.css';
import {
  describeApiError,
  type FormRowIndexes,
  type IngredientRow,
  type RecipeFormValues,
  type StepRow,
  toRecipePayload,
} from './recipe-form';

type IngredientField = Exclude<keyof IngredientRow, 'key'>;

export function NewRecipePage() {
  const navigate = useNavigate();
  const nextKey = useRef(0);
  const newIngredient = (): IngredientRow => ({
    key: nextKey.current++,
    originalText: '',
    item: '',
    quantity: '',
    unit: '',
    preparation: '',
  });
  const newStep = (): StepRow => ({ key: nextKey.current++, instruction: '' });

  const [values, setValues] = useState<RecipeFormValues>(() => ({
    title: '',
    description: '',
    ingredients: [newIngredient()],
    steps: [newStep()],
  }));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const updateIngredient = (key: number, field: IngredientField, value: string) =>
    setValues((v) => ({
      ...v,
      ingredients: v.ingredients.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    }));

  const updateStep = (key: number, instruction: string) =>
    setValues((v) => ({
      ...v,
      steps: v.steps.map((row) => (row.key === key ? { ...row, instruction } : row)),
    }));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const result = toRecipePayload(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    setErrors([]);
    setSaving(true);
    try {
      const recipe = await createRecipe(result.payload);
      navigate(`/recipes/${recipe.id}`);
    } catch (err) {
      setErrors(saveErrorMessages(err, result));
      setSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <h1>New recipe</h1>

      {errors.length > 0 && (
        <div role="alert" className={styles.errors}>
          <p>The recipe couldn't be saved:</p>
          <ul>
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      <label className={styles.field}>
        Title
        <input
          value={values.title}
          onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
          required
          maxLength={300}
        />
      </label>

      <label className={styles.field}>
        Description
        <textarea
          value={values.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          rows={2}
        />
      </label>

      <h2>Ingredients</h2>
      {values.ingredients.map((row, index) => (
        <fieldset key={row.key} className={styles.row}>
          <legend>Ingredient {index + 1}</legend>
          <label className={styles.wide}>
            As written in the recipe
            <input
              value={row.originalText}
              onChange={(e) => updateIngredient(row.key, 'originalText', e.target.value)}
              placeholder="200 g spaghetti"
            />
          </label>
          <label>
            Quantity
            <input
              value={row.quantity}
              onChange={(e) => updateIngredient(row.key, 'quantity', e.target.value)}
              inputMode="decimal"
            />
          </label>
          <label>
            Unit
            <input
              value={row.unit}
              onChange={(e) => updateIngredient(row.key, 'unit', e.target.value)}
            />
          </label>
          <label>
            Item
            <input
              value={row.item}
              onChange={(e) => updateIngredient(row.key, 'item', e.target.value)}
            />
          </label>
          <label>
            Preparation
            <input
              value={row.preparation}
              onChange={(e) => updateIngredient(row.key, 'preparation', e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              setValues((v) => ({ ...v, ingredients: v.ingredients.filter((r) => r.key !== row.key) }))
            }
          >
            Remove ingredient {index + 1}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => setValues((v) => ({ ...v, ingredients: [...v.ingredients, newIngredient()] }))}
      >
        Add ingredient
      </button>

      <h2>Steps</h2>
      <ol className={styles.steps}>
        {values.steps.map((row, index) => (
          <li key={row.key} className={styles.row}>
            <label className={styles.wide}>
              Step {index + 1}
              <textarea
                value={row.instruction}
                onChange={(e) => updateStep(row.key, e.target.value)}
                rows={2}
              />
            </label>
            <button
              type="button"
              onClick={() =>
                setValues((v) => ({ ...v, steps: v.steps.filter((r) => r.key !== row.key) }))
              }
            >
              Remove step {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => setValues((v) => ({ ...v, steps: [...v.steps, newStep()] }))}
      >
        Add step
      </button>

      <div className={styles.actions}>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save recipe'}
        </button>
      </div>
    </form>
  );
}

function saveErrorMessages(err: unknown, rows: FormRowIndexes): string[] {
  if (err instanceof ApiError && err.validationErrors.length > 0) {
    return err.validationErrors.map((e) => describeApiError(e.loc, e.msg, rows));
  }
  if (err instanceof Error) return [err.message];
  return ['Something went wrong.'];
}
