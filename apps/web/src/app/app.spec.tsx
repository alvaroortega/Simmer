import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import App from './app';

const RECIPE_ID = '123e4567-e89b-42d3-a456-426614174000';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('App routing', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url === '/api/health'
            ? jsonResponse({ status: 'ok' })
            : url === '/api/recipes'
              ? jsonResponse({ items: [], limit: 50, offset: 0, has_more: false })
              : jsonResponse({ detail: 'Recipe not found' }, 404),
        ),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the home page with the shared header', async () => {
    renderAt('/');

    expect(screen.getByRole('heading', { level: 1, name: 'Your recipes' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Simmer' })).toBeTruthy();
    expect(await screen.findByText('API: ok')).toBeTruthy();
  });

  it('routes /recipes/new to the new recipe page, not the recipe page', () => {
    renderAt('/recipes/new');

    expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
  });

  it('routes /recipes/:recipeId to the recipe page', async () => {
    renderAt(`/recipes/${RECIPE_ID}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Recipe not found' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(`/api/recipes/${RECIPE_ID}`, expect.anything());
  });

  it('shows a not-found page for unknown URLs', () => {
    renderAt('/no/such/page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
  });

  it('navigates from the header link to the new recipe page', async () => {
    renderAt('/');

    // The home page also has its own "New recipe" link; use the header's.
    const nav = screen.getByRole('navigation');
    await userEvent.click(within(nav).getByRole('link', { name: 'New recipe' }));

    expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
  });
});
