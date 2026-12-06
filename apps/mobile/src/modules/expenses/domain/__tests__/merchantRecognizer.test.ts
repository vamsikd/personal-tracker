import { buildDefaultCategories } from '../defaults';
import { recognizeMerchantAndCategory } from '../merchantRecognizer';
import { EXPENSE_SCHEMA_VERSION, type MerchantAlias } from '../types';

const categories = buildDefaultCategories('u1');

const aliases: MerchantAlias[] = [
  {
    id: 'bb',
    alias: 'BB',
    normalizedAlias: 'bb',
    merchantName: 'BigBasket',
    categoryId: 'cat_groceries',
    usageCount: 3,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
  {
    id: 'amazon',
    alias: 'Amazon',
    normalizedAlias: 'amazon',
    merchantName: 'Amazon Pantry',
    categoryId: 'cat_groceries',
    usageCount: 2,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
  {
    id: 'old_alias',
    alias: 'old',
    normalizedAlias: 'old',
    merchantName: 'Old Shop',
    categoryId: 'cat_shopping',
    usageCount: 1,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: '2026-12-02T00:00:00.000Z',
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
];

describe('recognizeMerchantAndCategory', () => {
  it('matches exact user alias case-insensitively with highest priority', () => {
    const match = recognizeMerchantAndCategory('bb', aliases, categories);
    expect(match).toEqual({
      merchantName: 'BigBasket',
      categoryId: 'cat_groceries',
      categoryName: 'Groceries',
      source: 'user_alias',
      matchedAlias: 'BB',
    });
  });

  it('lets user alias override built-in Indian merchant default', () => {
    const match = recognizeMerchantAndCategory('Amazon', aliases, categories);
    expect(match?.source).toBe('user_alias');
    expect(match?.merchantName).toBe('Amazon Pantry');
    expect(match?.categoryId).toBe('cat_groceries');
  });

  it('ignores soft-deleted aliases', () => {
    expect(recognizeMerchantAndCategory('old', aliases, categories)).toBeNull();
  });

  it('matches built-in Indian merchants and keyword fallbacks', () => {
    const builtIn = recognizeMerchantAndCategory('Swiggy dinner order', [], categories);
    expect(builtIn?.merchantName).toBe('Swiggy');
    expect(builtIn?.categoryId).toBe('cat_food');
    expect(builtIn?.source).toBe('builtin_merchant');

    const keyword = recognizeMerchantAndCategory('Monthly petrol fill', [], categories);
    expect(keyword?.categoryId).toBe('cat_transport');
    expect(keyword?.source).toBe('keyword');
  });

  it('returns null for short or unrecognized text', () => {
    expect(recognizeMerchantAndCategory('a', aliases, categories)).toBeNull();
    expect(recognizeMerchantAndCategory('Random misc note', aliases, categories)).toBeNull();
  });
});
