import { useParams } from 'react-router';

// Placeholder: loading and showing the recipe is built in a later step.
export function RecipePage() {
  const { recipeId } = useParams();
  return <h1>Recipe {recipeId}</h1>;
}
