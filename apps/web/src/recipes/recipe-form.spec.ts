import type { RecipeContent } from '../api/recipes';
import {
  describeApiError,
  type IngredientRow,
  type RecipeFormValues,
  type StepRow,
  toFormValues,
  toRecipePayload,
} from './recipe-form';

let nextKey = 0;

function ingredient(fields: Partial<IngredientRow> = {}): IngredientRow {
  return {
    key: nextKey++,
    originalText: '',
    item: '',
    quantity: '',
    unit: '',
    preparation: '',
    ...fields,
  };
}

function step(instruction: string): StepRow {
  return { key: nextKey++, instruction };
}

function form(fields: Partial<RecipeFormValues> = {}): RecipeFormValues {
  return { title: 'Tomato pasta', description: '', ingredients: [], steps: [], ...fields };
}

describe('toRecipePayload', () => {
  it('builds the API request from filled-in rows', () => {
    const result = toRecipePayload(
      form({
        title: '  Tomato pasta  ',
        description: ' Quick weeknight dinner ',
        ingredients: [
          ingredient({
            originalText: '200 g spaghetti',
            item: 'spaghetti',
            quantity: '200',
            unit: 'g',
          }),
        ],
        steps: [step(' Boil the pasta. '), step('Add the sauce.')],
      }),
    );

    expect(result).toEqual({
      ok: true,
      payload: {
        content: {
          title: 'Tomato pasta',
          description: 'Quick weeknight dinner',
          ingredients: [
            {
              original_text: '200 g spaghetti',
              item: 'spaghetti',
              quantity: 200,
              unit: 'g',
              preparation: null,
            },
          ],
          steps: [{ instruction: 'Boil the pasta.' }, { instruction: 'Add the sauce.' }],
        },
      },
      ingredientFormRows: [0],
      stepFormRows: [0, 1],
    });
  });

  it('keeps vague amounts as text without inventing a quantity', () => {
    const result = toRecipePayload(
      form({ ingredients: [ingredient({ originalText: 'salt to taste', item: 'salt' })] }),
    );

    expect(result.ok && result.payload.content.ingredients).toEqual([
      { original_text: 'salt to taste', item: 'salt', quantity: null, unit: null, preparation: null },
    ]);
  });

  it('sends blank optional fields as null', () => {
    const result = toRecipePayload(
      form({
        description: '   ',
        ingredients: [ingredient({ originalText: 'eggs', item: ' ', unit: '', preparation: '  ' })],
      }),
    );

    expect(result.ok && result.payload.content).toMatchObject({
      description: null,
      ingredients: [{ original_text: 'eggs', item: null, quantity: null, unit: null, preparation: null }],
    });
  });

  it('accepts zero and decimal quantities', () => {
    const result = toRecipePayload(
      form({
        ingredients: [
          ingredient({ originalText: 'no sugar', quantity: '0' }),
          ingredient({ originalText: '1.5 l stock', quantity: '1.5' }),
        ],
      }),
    );

    expect(result.ok && result.payload.content.ingredients?.map((i) => i.quantity)).toEqual([0, 1.5]);
  });

  it('skips completely empty rows', () => {
    const result = toRecipePayload(
      form({
        ingredients: [ingredient(), ingredient({ originalText: 'eggs' }), ingredient({ unit: '  ' })],
        steps: [step(''), step('Whisk.'), step('   ')],
      }),
    );

    expect(result.ok && result.payload.content.ingredients?.map((i) => i.original_text)).toEqual([
      'eggs',
    ]);
    expect(result.ok && result.payload.content.steps).toEqual([{ instruction: 'Whisk.' }]);
  });

  it('allows a recipe with only a title', () => {
    expect(toRecipePayload(form())).toEqual({
      ok: true,
      payload: { content: { title: 'Tomato pasta', description: null, ingredients: [], steps: [] } },
      ingredientFormRows: [],
      stepFormRows: [],
    });
  });

  it('requires a title', () => {
    expect(toRecipePayload(form({ title: '   ' }))).toEqual({
      ok: false,
      errors: ['Title is required.'],
    });
  });

  it('requires the ingredient text when other details are filled in', () => {
    const result = toRecipePayload(form({ ingredients: [ingredient({ item: 'flour', quantity: '100' })] }));

    expect(result).toEqual({
      ok: false,
      errors: ['Ingredient 1: write the ingredient as it appears in the recipe.'],
    });
  });

  it.each(['-1', 'abc', '1,5', 'Infinity', '2-3'])('rejects the quantity %j', (quantity) => {
    const result = toRecipePayload(
      form({ ingredients: [ingredient({ originalText: 'flour', quantity })] }),
    );

    expect(result).toEqual({
      ok: false,
      errors: ['Ingredient 1: quantity must be a number of 0 or more.'],
    });
  });

  it('reports every problem at once, numbered by row', () => {
    const result = toRecipePayload(
      form({
        title: '',
        ingredients: [
          ingredient({ originalText: 'eggs' }),
          ingredient({ originalText: 'flour', quantity: '-5' }),
        ],
      }),
    );

    expect(result).toEqual({
      ok: false,
      errors: ['Title is required.', 'Ingredient 2: quantity must be a number of 0 or more.'],
    });
  });
});

describe('form row tracking', () => {
  it('records which form row each submitted ingredient and step came from', () => {
    const result = toRecipePayload(
      form({
        ingredients: [ingredient(), ingredient({ originalText: 'eggs' }), ingredient(), ingredient({ originalText: 'milk' })],
        steps: [step(''), step('Whisk.')],
      }),
    );

    expect(result.ok && [result.ingredientFormRows, result.stepFormRows]).toEqual([[1, 3], [1]]);
  });
});

describe('describeApiError', () => {
  const rows = { ingredientFormRows: [1, 3], stepFormRows: [2] };

  it('names the form row, not the submitted position', () => {
    expect(
      describeApiError(
        ['body', 'content', 'ingredients', 1, 'quantity'],
        'Input should be greater than or equal to 0',
        rows,
      ),
    ).toBe('Ingredient 4 quantity: Input should be greater than or equal to 0');
    expect(
      describeApiError(['body', 'content', 'steps', 0, 'instruction'], 'String should have at least 1 character', rows),
    ).toBe('Step 3 instruction: String should have at least 1 character');
  });

  it('labels top-level content fields', () => {
    expect(
      describeApiError(['body', 'content', 'title'], 'String should have at least 1 character', rows),
    ).toBe('Title: String should have at least 1 character');
  });

  it('falls back to the message for errors about the whole recipe', () => {
    expect(
      describeApiError(['body', 'content'], 'Value error, ingredients contain duplicate ids', rows),
    ).toBe('Value error, ingredients contain duplicate ids');
  });
});

describe('editing an existing recipe', () => {
  const content: RecipeContent = {
    title: 'Tomato pasta',
    description: null,
    language: null,
    ingredients: [
      { id: 'ing-1', original_text: '200 g spaghetti', item: 'spaghetti', quantity: 200, unit: 'g', preparation: null },
      { id: 'ing-2', original_text: 'salt to taste', item: null, quantity: null, unit: null, preparation: null },
    ],
    steps: [{ id: 'step-1', instruction: 'Boil the pasta.' }],
  };

  it('turns saved content into form rows', () => {
    let key = 0;
    const values = toFormValues(content, () => key++);

    expect(values).toEqual({
      title: 'Tomato pasta',
      description: '',
      ingredients: [
        { key: 0, id: 'ing-1', originalText: '200 g spaghetti', item: 'spaghetti', quantity: '200', unit: 'g', preparation: '' },
        { key: 1, id: 'ing-2', originalText: 'salt to taste', item: '', quantity: '', unit: '', preparation: '' },
      ],
      steps: [{ key: 2, id: 'step-1', instruction: 'Boil the pasta.' }],
    });
  });

  it('round-trips without changes and keeps ingredient and step ids', () => {
    let key = 0;
    const result = toRecipePayload(toFormValues(content, () => key++));

    expect(result.ok && result.payload.content).toEqual({
      title: 'Tomato pasta',
      description: null,
      ingredients: [
        { id: 'ing-1', original_text: '200 g spaghetti', item: 'spaghetti', quantity: 200, unit: 'g', preparation: null },
        { id: 'ing-2', original_text: 'salt to taste', item: null, quantity: null, unit: null, preparation: null },
      ],
      steps: [{ id: 'step-1', instruction: 'Boil the pasta.' }],
    });
  });

  it('sends no id for rows added in the form', () => {
    const result = toRecipePayload(form({ ingredients: [ingredient({ originalText: 'eggs' })], steps: [step('Whisk.')] }));

    expect(result.ok && result.payload.content.ingredients?.[0]).not.toHaveProperty('id');
    expect(result.ok && result.payload.content.steps?.[0]).not.toHaveProperty('id');
  });
});
