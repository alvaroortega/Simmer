import { Link, useNavigate, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { createRecipeVersion, type RecipeRead } from '../api/recipes';
import { RecipeEditor } from './recipe-editor';
import { useRecipe } from './use-recipe';

export const STALE_EDIT_MESSAGE =
  'This recipe was changed since you opened it. Reload the page to edit the latest version.';

export function EditRecipePage() {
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
      return <p role="alert">Couldn't load the recipe: {state.message}</p>;
    case 'loaded':
      return <EditForm recipe={state.recipe} />;
  }
}

function EditForm({ recipe }: { recipe: RecipeRead }) {
  const navigate = useNavigate();

  return (
    <RecipeEditor
      heading="Edit recipe"
      submitLabel="Save changes"
      initialContent={recipe.current_version.content}
      onSave={async ({ content }) => {
        try {
          await createRecipeVersion(recipe.id, {
            base_version_id: recipe.current_version.id,
            content,
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) throw new Error(STALE_EDIT_MESSAGE);
          throw err;
        }
        navigate(`/recipes/${recipe.id}`);
      }}
    />
  );
}
