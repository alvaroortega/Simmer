import { useEffect, useState } from 'react';

import { ApiError } from '../api/client';
import { getRecipe, type RecipeRead } from '../api/recipes';

export type RecipeLoadState =
  | { status: 'loading' }
  | { status: 'loaded'; recipe: RecipeRead }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

const isNotFound = (err: unknown) =>
  err instanceof ApiError && (err.status === 404 || err.status === 422);

export function useRecipe(recipeId: string): RecipeLoadState {
  const [state, setState] = useState<RecipeLoadState>({ status: 'loading' });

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

  return state;
}
