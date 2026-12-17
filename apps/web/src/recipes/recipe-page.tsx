import { Link, useParams } from 'react-router';

import type { RecipeRead } from '../api/recipes';
import styles from './recipe-page.module.css';
import { useRecipe } from './use-recipe';

export function RecipePage() {
  const { recipeId = '' } = useParams();
  const state = useRecipe(recipeId);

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
      <p>
        <Link to={`/recipes/${recipe.id}/edit`}>Edit recipe</Link>
      </p>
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
