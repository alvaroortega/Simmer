import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { RecipeList } from '../api/recipes';
import { HomePage } from './home-page';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const list = (overrides: Partial<RecipeList> = {}): RecipeList => ({
  items: [],
  limit: 50,
  offset: 0,
  has_more: false,
  ...overrides,
});

function renderPage() {
  render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists recipes in the order the API returns, linking to each', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        list({
          items: [
            { id: 'r2', title: 'Salad', updated_at: '2026-12-17T10:00:00Z' },
            { id: 'r1', title: 'Soup', updated_at: '2026-12-16T09:00:00Z' },
          ],
        }),
      ),
    );
    renderPage();

    expect(screen.getByText('Loading recipes…')).toBeTruthy();
    const links = await screen.findAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Salad', '/recipes/r2'],
      ['Soup', '/recipes/r1'],
    ]);
    const firstDate = screen.getAllByRole('listitem')[0].querySelector('time');
    expect(firstDate?.getAttribute('datetime')).toBe('2026-12-17T10:00:00Z');
    expect(fetch).toHaveBeenCalledWith('/api/recipes', expect.anything());
    expect(screen.queryByText(/most recently updated/)).toBeNull();
  });

  it('invites you to add a recipe when there are none', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(list()));
    renderPage();

    const link = await screen.findByRole('link', { name: 'Add your first recipe' });
    expect(link.getAttribute('href')).toBe('/recipes/new');
  });

  it('says when not all recipes are shown', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        list({ items: [{ id: 'r1', title: 'Soup', updated_at: '2026-12-16T09:00:00Z' }], has_more: true }),
      ),
    );
    renderPage();

    expect(await screen.findByText('Showing your 50 most recently updated recipes.')).toBeTruthy();
  });

  it('shows an error when the list cannot be loaded', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();

    expect((await screen.findByRole('alert')).textContent).toBe(
      "Couldn't load your recipes: Failed to fetch",
    );
  });
});
