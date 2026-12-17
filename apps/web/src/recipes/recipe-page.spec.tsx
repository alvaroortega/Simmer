import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import type { RecipeRead } from '../api/recipes';
import { RecipePage } from './recipe-page';

const RECIPE_ID = '123e4567-e89b-42d3-a456-426614174000';

const recipe: RecipeRead = {
  id: RECIPE_ID,
  created_at: '2026-12-17T10:00:00Z',
  updated_at: '2026-12-17T10:00:00Z',
  current_version: {
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    schema_version: 1,
    origin: 'user_edit',
    review_status: 'approved',
    created_at: '2026-12-17T10:00:00Z',
    approved_at: '2026-12-17T10:00:00Z',
    content: {
      title: 'Tomato pasta',
      description: 'Quick weeknight dinner',
      language: null,
      ingredients: [
        {
          id: 'i1',
          original_text: '200 g spaghetti',
          item: 'spaghetti',
          quantity: 200,
          unit: 'g',
          preparation: null,
        },
        { id: 'i2', original_text: 'salt to taste', item: 'salt', quantity: null, unit: null, preparation: null },
      ],
      steps: [
        { id: 's1', instruction: 'Boil the pasta.' },
        { id: 's2', instruction: 'Season to taste.' },
      ],
    },
  },
};

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderAt(id: string) {
  render(
    <MemoryRouter initialEntries={[`/recipes/${id}`]}>
      <Routes>
        <Route path="/recipes/:recipeId" element={<RecipePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RecipePage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads and shows the recipe', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(recipe, 200));
    renderAt(RECIPE_ID);

    expect(screen.getByText('Loading recipe…')).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tomato pasta' })).toBeTruthy();
    expect(screen.getByText('Quick weeknight dinner')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit recipe' }).getAttribute('href')).toBe(
      `/recipes/${RECIPE_ID}/edit`,
    );
    expect(fetch).toHaveBeenCalledWith(`/api/recipes/${RECIPE_ID}`, expect.anything());

    const [ingredientList, stepList] = screen.getAllByRole('list');
    expect(within(ingredientList).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '200 g spaghetti',
      'salt to taste',
    ]);
    expect(stepList.tagName).toBe('OL');
    expect(within(stepList).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Boil the pasta.',
      'Season to taste.',
    ]);
  });

  it('says when there are no ingredients or steps', async () => {
    const titleOnly = {
      ...recipe,
      current_version: {
        ...recipe.current_version,
        content: { ...recipe.current_version.content, description: null, ingredients: [], steps: [] },
      },
    };
    vi.mocked(fetch).mockResolvedValue(jsonResponse(titleOnly, 200));
    renderAt(RECIPE_ID);

    expect(await screen.findByText('No ingredients yet.')).toBeTruthy();
    expect(screen.getByText('No steps yet.')).toBeTruthy();
  });

  it.each([
    [404, { detail: 'Recipe not found' }],
    [422, { detail: [{ loc: ['path', 'recipe_id'], msg: 'Input should be a valid UUID', type: 'uuid_parsing' }] }],
  ])('shows "Recipe not found" for HTTP %i', async (status, body) => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(body, status));
    renderAt('whatever');

    expect(await screen.findByRole('heading', { level: 1, name: 'Recipe not found' })).toBeTruthy();
  });

  it('shows an error when loading fails for another reason', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('Internal Server Error', { status: 500 }));
    renderAt(RECIPE_ID);

    expect((await screen.findByRole('alert')).textContent).toBe(
      "Couldn't load the recipe: Request failed (HTTP 500)",
    );
  });
});
