import { apiRequest } from './client';
import type { components } from './schema';

export type RecipeCreate = components['schemas']['RecipeCreate'];
export type RecipeRead = components['schemas']['RecipeRead'];
export type RecipeList = components['schemas']['RecipeListRead'];
export type RecipeSummary = components['schemas']['RecipeSummaryRead'];
export type IngredientCreate = components['schemas']['IngredientInput-Input'];
export type StepCreate = components['schemas']['StepInput-Input'];

export function createRecipe(body: RecipeCreate): Promise<RecipeRead> {
  return apiRequest<RecipeRead>('/recipes', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getRecipe(id: string, signal?: AbortSignal): Promise<RecipeRead> {
  return apiRequest<RecipeRead>(`/recipes/${encodeURIComponent(id)}`, { signal });
}

export function listRecipes(signal?: AbortSignal): Promise<RecipeList> {
  return apiRequest<RecipeList>('/recipes', { signal });
}

export type RecipeVersionCreate = components['schemas']['RecipeVersionCreate'];
export type RecipeContent = components['schemas']['RecipeContent-Output'];

export function createRecipeVersion(recipeId: string, body: RecipeVersionCreate): Promise<RecipeRead> {
  return apiRequest<RecipeRead>(`/recipes/${encodeURIComponent(recipeId)}/versions`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
