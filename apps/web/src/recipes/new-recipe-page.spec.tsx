import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';

import { NewRecipePage } from './new-recipe-page';

const RECIPE_ID = '123e4567-e89b-42d3-a456-426614174000';

function OpenedRecipe() {
  return <p>Opened {useParams().recipeId}</p>;
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/recipes/new']}>
      <Routes>
        <Route path="/recipes/new" element={<NewRecipePage />} />
        <Route path="/recipes/:recipeId" element={<OpenedRecipe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ingredient = (n: number) => within(screen.getByRole('group', { name: `Ingredient ${n}` }));

function sentBody(): unknown {
  const [, init] = vi.mocked(fetch).mock.calls[0];
  return JSON.parse(init?.body as string);
}

describe('NewRecipePage', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('saves the recipe and opens it', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ id: RECIPE_ID }, 201));
    renderPage();

    await user.type(screen.getByLabelText('Title'), 'Tomato pasta');
    await user.type(ingredient(1).getByLabelText('As written in the recipe'), '200 g spaghetti');
    await user.type(ingredient(1).getByLabelText('Quantity'), '200');
    await user.type(ingredient(1).getByLabelText('Unit'), 'g');
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.type(ingredient(2).getByLabelText('As written in the recipe'), 'salt to taste');
    await user.type(screen.getByLabelText('Step 1'), 'Boil the pasta.');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    expect(await screen.findByText(`Opened ${RECIPE_ID}`)).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/recipes', expect.objectContaining({ method: 'POST' }));
    expect(sentBody()).toEqual({
      content: {
        title: 'Tomato pasta',
        description: null,
        ingredients: [
          { original_text: '200 g spaghetti', item: null, quantity: 200, unit: 'g', preparation: null },
          { original_text: 'salt to taste', item: null, quantity: null, unit: null, preparation: null },
        ],
        steps: [{ instruction: 'Boil the pasta.' }],
      },
    });
  });

  it('shows form errors without calling the API', async () => {
    renderPage();

    await user.type(ingredient(1).getByLabelText('As written in the recipe'), 'flour');
    await user.type(ingredient(1).getByLabelText('Quantity'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Title is required.')).toBeTruthy();
    expect(within(alert).getByText('Ingredient 1: quantity must be a number of 0 or more.')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('removes rows so they are not sent', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ id: RECIPE_ID }, 201));
    renderPage();

    await user.type(screen.getByLabelText('Title'), 'Omelette');
    await user.type(ingredient(1).getByLabelText('As written in the recipe'), 'eggs');
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.type(ingredient(2).getByLabelText('As written in the recipe'), 'cheese');
    await user.click(screen.getByRole('button', { name: 'Remove ingredient 1' }));
    await user.click(screen.getByRole('button', { name: 'Remove step 1' }));
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    await screen.findByText(`Opened ${RECIPE_ID}`);
    expect(sentBody()).toMatchObject({
      content: { ingredients: [{ original_text: 'cheese' }], steps: [] },
    });
  });

  it('shows API validation errors against the right form row', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        {
          detail: [
            {
              loc: ['body', 'content', 'ingredients', 0, 'quantity'],
              msg: 'Input should be greater than or equal to 0',
              type: 'greater_than_equal',
            },
          ],
        },
        422,
      ),
    );
    renderPage();

    await user.type(screen.getByLabelText('Title'), 'Pancakes');
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.type(ingredient(2).getByLabelText('As written in the recipe'), 'milk');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    // Row 1 is empty and not sent, so the API's ingredient 0 is form row 2.
    expect(
      await screen.findByText('Ingredient 2 quantity: Input should be greater than or equal to 0'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save recipe' })).toHaveProperty('disabled', false);
  });

  it('shows an error when the API cannot be reached', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();

    await user.type(screen.getByLabelText('Title'), 'Soup');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    expect(await screen.findByText('Failed to fetch')).toBeTruthy();
  });

  it('disables saving while the request is in flight', async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => undefined));
    renderPage();

    await user.type(screen.getByLabelText('Title'), 'Soup');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    const saving = screen.getByRole('button', { name: 'Saving…' });
    expect(saving).toHaveProperty('disabled', true);
    await user.click(saving);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
