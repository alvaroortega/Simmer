import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { getRecipe, type RecipeRead } from '../api/recipes';
import styles from './recipe-page.module.css';

type LoadState =
  | { status: 'loading' }
  | { status: 'loaded'; recipe: RecipeRead }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

const isNotFound = (err: unknown) =>
  err instanceof ApiError && (err.status === 404 || err.status === 422);

export function RecipePage() {
  const { recipeId = '' } = useParams();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    getRecipe(recipeId, controller.signal)
      .then((recipe) => setState({ status: 'loaded', recipe }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(err)) setState({ status: 'not-found' });
        else setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      });

    return () => controller.abort();
  }, [recipeId]);

  switch (state.status) {
    case 'loading':
      return <p>Loading recipe…</p>;
    case 'not-found':
      return (
        <>
          <h1>Recipe not found</h1>
          <p>
            <Link to="/">Back to your recipes</Link>
          </p>
        </>
      );
    case 'error':
      return (
        <p role="alert" className={styles.error}>
          Couldn't load the recipe: {state.message}
        </p>
      );
    case 'loaded':
      return <RecipeView recipe={state.recipe} />;
  }
}

function RecipeView({ recipe }: { recipe: RecipeRead }) {
  const { title, description, ingredients, steps } = recipe.current_version.content;

  return (
    <article>
      <h1>{title}</h1>
      {description && <p>{description}</p>}

      <h2>Ingredients</h2>
      {ingredients.length > 0 ? (
        <ul>
          {ingredients.map((ingredient) => (
            <li key={ingredient.id}>{ingredient.original_text}</li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>No ingredients yet.</p>
      )}

      <h2>Steps</h2>
      {steps.length > 0 ? (
        <ol>
          {steps.map((step) => (
            <li key={step.id}>{step.instruction}</li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>No steps yet.</p>
      )}
    </article>
  );
}
