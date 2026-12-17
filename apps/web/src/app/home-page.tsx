import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { listRecipes, type RecipeList } from '../api/recipes';
import styles from './home-page.module.css';

type LoadState =
  | { status: 'loading' }
  | { status: 'loaded'; list: RecipeList }
  | { status: 'error'; message: string };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

export function HomePage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    listRecipes(controller.signal)
      .then((list) => setState({ status: 'loaded', list }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      });

    return () => controller.abort();
  }, []);

  return (
    <>
      <h1>Your recipes</h1>
      <RecipeListView state={state} />
    </>
  );
}

function RecipeListView({ state }: { state: LoadState }) {
  if (state.status === 'loading') return <p>Loading recipes…</p>;

  if (state.status === 'error') {
    return (
      <p role="alert" className={styles.error}>
        Couldn't load your recipes: {state.message}
      </p>
    );
  }

  const { items, has_more, limit } = state.list;
  if (items.length === 0) {
    return (
      <p>
        No recipes yet. <Link to="/recipes/new">Add your first recipe</Link>.
      </p>
    );
  }

  return (
    <>
      <ul className={styles.list}>
        {items.map((recipe) => (
          <li key={recipe.id}>
            <Link to={`/recipes/${recipe.id}`}>{recipe.title}</Link>
            <time dateTime={recipe.updated_at} className={styles.date}>
              {formatDate(recipe.updated_at)}
            </time>
          </li>
        ))}
      </ul>
      {has_more && <p className={styles.note}>Showing your {limit} most recently updated recipes.</p>}
    </>
  );
}
