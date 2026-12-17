import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';

import type { RecipeRead } from '../api/recipes';
import { EditRecipePage, STALE_EDIT_MESSAGE } from './edit-recipe-page';

const RECIPE_ID = '123e4567-e89b-42d3-a456-426614174000';
const VERSION_ID = 'a1b2c3d4-0000-4000-8000-000000000001';

const recipe: RecipeRead = {
  id: RECIPE_ID,
  created_at: '2026-12-17T10:00:00Z',
  updated_at: '2026-12-17T10:00:00Z',
  current_version: {
    id: VERSION_ID,
    schema_version: 1,
    origin: 'user_edit',
    review_status: 'approved',
    created_at: '2026-12-17T10:00:00Z',
    approved_at: '2026-12-17T10:00:00Z',
    content: {
      title: 'Tomato pasta',
      description: null,
      language: null,
      ingredients: [
        { id: 'ing-1', original_text: '200 g spaghetti', item: null, quantity: 200, unit: 'g', preparation: null },
      ],
      steps: [{ id: 'step-1', instruction: 'Boil the pasta.' }],
    },
  },
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderPage() {
  render(
    <MemoryRouter initialEntries={[`/recipes/${RECIPE_ID}/edit`]}>
      <Routes>
        <Route path="/recipes/:recipeId/edit" element={<EditRecipePage />} />
        <Route path="/recipes/:recipeId" element={<p>Recipe page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const saveCall = () => vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST');

describe('EditRecipePage', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefills the form with the current recipe', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(recipe));
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Edit recipe' })).toBeTruthy();
    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Tomato pasta');
    const row = within(screen.getByRole('group', { name: 'Ingredient 1' }));
    expect(row.getByLabelText('As written in the recipe')).toHaveProperty('value', '200 g spaghetti');
    expect(row.getByLabelText('Quantity')).toHaveProperty('value', '200');
    expect(screen.getByLabelText('Step 1')).toHaveProperty('value', 'Boil the pasta.');
  });

  it('saves a new version based on the loaded one, keeping ids, then opens the recipe', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(recipe))
      .mockResolvedValueOnce(jsonResponse(recipe, 201));
    renderPage();

    const title = await screen.findByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Creamy tomato pasta');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Recipe page')).toBeTruthy();
    const [url, init] = saveCall() ?? [];
    expect(url).toBe(`/api/recipes/${RECIPE_ID}/versions`);
    expect(JSON.parse(init?.body as string)).toEqual({
      base_version_id: VERSION_ID,
      content: {
        title: 'Creamy tomato pasta',
        description: null,
        ingredients: [
          { id: 'ing-1', original_text: '200 g spaghetti', item: null, quantity: 200, unit: 'g', preparation: null },
        ],
        steps: [{ id: 'step-1', instruction: 'Boil the pasta.' }],
      },
    });
  });

  it('explains when the recipe changed since it was opened', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(recipe))
      .mockResolvedValueOnce(jsonResponse({ detail: 'The recipe has changed since it was loaded' }, 409));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Save changes' }));

    expect(within(await screen.findByRole('alert')).getByText(STALE_EDIT_MESSAGE)).toBeTruthy();
    expect(screen.queryByText('Recipe page')).toBeNull();
  });

  it('shows "Recipe not found" when the recipe does not exist', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ detail: 'Recipe not found' }, 404));
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Recipe not found' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });
});
