import { useNavigate } from 'react-router';

import { createRecipe } from '../api/recipes';
import { RecipeEditor } from './recipe-editor';

export function NewRecipePage() {
  const navigate = useNavigate();

  return (
    <RecipeEditor
      heading="New recipe"
      submitLabel="Save recipe"
      onSave={async (payload) => {
        const recipe = await createRecipe(payload);
        navigate(`/recipes/${recipe.id}`);
      }}
    />
  );
}
