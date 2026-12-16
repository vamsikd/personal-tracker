import {
  type CategoryColorToken,
  type CategoryIconKey,
  type CategoryKind,
  EXPENSE_SCHEMA_VERSION,
  type ExpenseCategory,
  type ExpenseType,
  type InvestmentDirection,
  type PaymentSource,
  type PaymentSourceType,
  type TransferDirection,
} from './types';

export const ONE_TIME_CATEGORY_ID = 'cat_one_time';
export const ADVANCE_CATEGORY_ID = 'cat_advance';
export const ADVANCE_OTHER_CATEGORY_ID = 'cat_adv_other';

export const DEFAULT_ONE_TIME_SUBCATEGORIES = [
  'Trips',
  'Gadgets',
  'Appliances',
  'Events',
  'Renovation',
  'Other',
] as const;

export interface DefaultCategorySeed {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  defaultActive?: boolean;
  subcategories?: readonly string[];
}

export const DEFAULT_EXPENSE_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'cat_groceries', name: 'Groceries', kind: 'expense', icon: 'shopping-cart', colorToken: 'emerald' },
  { id: 'cat_food', name: 'Food & Dining', kind: 'expense', icon: 'utensils', colorToken: 'orange' },
  { id: 'cat_shopping', name: 'Shopping', kind: 'expense', icon: 'shopping-bag', colorToken: 'violet' },
  { id: 'cat_emi', name: 'EMI', kind: 'expense', icon: 'credit-card', colorToken: 'rose' },
  { id: 'cat_family', name: 'Family', kind: 'expense', icon: 'users', colorToken: 'blue' },
  { id: 'cat_utilities', name: 'Bills & Utilities', kind: 'expense', icon: 'zap', colorToken: 'amber' },
  { id: 'cat_healthcare', name: 'Healthcare', kind: 'expense', icon: 'heart-pulse', colorToken: 'rose' },
  { id: 'cat_rent', name: 'Home & Rent', kind: 'expense', icon: 'home', colorToken: 'indigo' },
  { id: 'cat_entertainment', name: 'Entertainment', kind: 'expense', icon: 'film', colorToken: 'cyan' },
  { id: 'cat_travel', name: 'Travel', kind: 'expense', icon: 'plane', colorToken: 'teal' },
  { id: 'cat_education', name: 'Education', kind: 'expense', icon: 'graduation-cap', colorToken: 'blue' },
  { id: 'cat_clothing', name: 'Clothing', kind: 'expense', icon: 'shirt', colorToken: 'violet' },
  { id: 'cat_service', name: 'Service', kind: 'expense', icon: 'wrench', colorToken: 'amber' },
  { id: 'cat_donation', name: 'Donation', kind: 'expense', icon: 'heart-handshake', colorToken: 'teal' },
  { id: 'cat_health_insurance', name: 'Health Insurance', kind: 'expense', icon: 'shield-plus', colorToken: 'emerald' },
  {
    id: ONE_TIME_CATEGORY_ID,
    name: 'One-Time',
    kind: 'expense',
    icon: 'sparkles',
    colorToken: 'violet',
    subcategories: DEFAULT_ONE_TIME_SUBCATEGORIES,
  },
  { id: 'cat_other_expense', name: 'Other', kind: 'expense', icon: 'tag', colorToken: 'slate' },
] as const;

export const DEFAULT_INCOME_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'cat_salary', name: 'Salary', kind: 'income', icon: 'briefcase', colorToken: 'emerald' },
  { id: 'cat_business', name: 'Business Income', kind: 'income', icon: 'building-2', colorToken: 'blue' },
  { id: 'cat_interest', name: 'Interest', kind: 'income', icon: 'landmark', colorToken: 'teal' },
  { id: 'cat_dividends', name: 'Dividends', kind: 'income', icon: 'trending-up', colorToken: 'indigo' },
  { id: 'cat_rental', name: 'Rental Income', kind: 'income', icon: 'home', colorToken: 'amber' },
  { id: 'cat_refund', name: 'Refunds', kind: 'income', icon: 'rotate-ccw', colorToken: 'cyan' },
  { id: 'cat_other_income', name: 'Other Income', kind: 'income', icon: 'wallet', colorToken: 'slate' },
] as const;

export const DEFAULT_INVESTMENT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'cat_inv_mutual_funds', name: 'Mutual Funds', kind: 'investment', icon: 'trending-up', colorToken: 'emerald' },
  { id: 'cat_inv_equity', name: 'Equity', kind: 'investment', icon: 'landmark', colorToken: 'blue' },
  { id: 'cat_inv_gold', name: 'Gold', kind: 'investment', icon: 'sparkles', colorToken: 'amber' },
  { id: 'cat_inv_debt', name: 'Debt', kind: 'investment', icon: 'briefcase', colorToken: 'teal' },
  { id: 'cat_inv_property', name: 'Property', kind: 'investment', icon: 'home', colorToken: 'indigo' },
  { id: 'cat_inv_other', name: 'Other', kind: 'investment', icon: 'tag', colorToken: 'slate' },
] as const;

export const DEFAULT_TRANSFER_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'cat_transfer', name: 'Transfer', kind: 'transfer', icon: 'arrow-left-right', colorToken: 'slate' },
  { id: 'cat_self_transfer', name: 'Self Transfer', kind: 'transfer', icon: 'repeat', colorToken: 'blue' },
  { id: 'cat_cc_payment', name: 'Credit Card Bill', kind: 'transfer', icon: 'credit-card', colorToken: 'indigo' },
  { id: 'cat_transfer_other', name: 'Other', kind: 'transfer', icon: 'tag', colorToken: 'slate' },
  { id: 'cat_ignored', name: 'Non-Expense', kind: 'transfer', icon: 'tag', colorToken: 'slate' },
] as const;

export const DEFAULT_ADVANCE_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'cat_adv_loan', name: 'Loan', kind: 'advance', icon: 'landmark', colorToken: 'amber' },
  { id: 'cat_adv_adjustment', name: 'Adjustment', kind: 'advance', icon: 'arrow-left-right', colorToken: 'indigo' },
  { id: ADVANCE_OTHER_CATEGORY_ID, name: 'Other', kind: 'advance', icon: 'tag', colorToken: 'slate' },
  // Legacy single advance category kept resolvable for historical transactions, hidden from new pickers.
  { id: ADVANCE_CATEGORY_ID, name: 'Advance', kind: 'advance', icon: 'arrow-left-right', colorToken: 'amber', defaultActive: false },
] as const;

export const ALL_DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  ...DEFAULT_EXPENSE_CATEGORIES,
  ...DEFAULT_INCOME_CATEGORIES,
  ...DEFAULT_INVESTMENT_CATEGORIES,
  ...DEFAULT_TRANSFER_CATEGORIES,
  ...DEFAULT_ADVANCE_CATEGORIES,
];

const EPOCH_ISO = '2026-01-01T00:00:00.000Z';

export function buildDefaultCategories(ownerUid = 'system'): ExpenseCategory[] {
  return ALL_DEFAULT_CATEGORIES.map(({ defaultActive, subcategories, ...seed }) => ({
    ...seed,
    ...(subcategories !== undefined ? { subcategories: [...subcategories] } : {}),
    isActive: defaultActive ?? true,
    isDefault: true,
    createdByUid: ownerUid,
    createdAt: EPOCH_ISO,
    updatedAt: EPOCH_ISO,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  }));
}

export function isOneTimeCategory(catOrId: Pick<ExpenseCategory, 'id'> | string): boolean {
  return (typeof catOrId === 'string' ? catOrId : catOrId.id) === ONE_TIME_CATEGORY_ID;
}

/**
 * Merges persisted custom/overridden categories with built-in defaults so defaults
 * are always available without needing an initial Firestore seeding write.
 */
export function mergeWithDefaultCategories(
  stored: ExpenseCategory[],
  ownerUid = 'system',
): ExpenseCategory[] {
  const byId = new Map<string, ExpenseCategory>();
  for (const def of buildDefaultCategories(ownerUid)) {
    byId.set(def.id, def);
  }
  for (const item of stored) {
    if (item.deletedAt === null && item.id !== 'cat_investment') {
      // Migrate legacy persisted `cat_transfer` overrides that previously used `kind: 'expense'`.
      const normalized =
        item.id === 'cat_transfer' && item.kind === 'expense'
          ? { ...item, kind: 'transfer' as const }
          : item;
      byId.set(normalized.id, normalized);
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

export interface BuiltInPaymentSourceSeed {
  id: string;
  friendlyName: string;
  sourceType: PaymentSourceType;
}

export const BUILT_IN_PAYMENT_SOURCES: readonly BuiltInPaymentSourceSeed[] = [
  { id: 'src_cash', friendlyName: 'Cash', sourceType: 'cash' },
  { id: 'src_other', friendlyName: 'Other', sourceType: 'other' },
] as const;

export function buildBuiltInPaymentSources(ownerUid = 'system'): PaymentSource[] {
  return BUILT_IN_PAYMENT_SOURCES.map((seed) => ({
    id: seed.id,
    friendlyName: seed.friendlyName,
    institutionName: null,
    sourceType: seed.sourceType,
    lastFourDigits: null,
    isActive: true,
    isBuiltIn: true,
    createdByUid: ownerUid,
    createdAt: EPOCH_ISO,
    updatedAt: EPOCH_ISO,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  }));
}

export function mergeWithBuiltInPaymentSources(
  stored: PaymentSource[],
  ownerUid = 'system',
): PaymentSource[] {
  const activeCustom = stored.filter((item) => item.deletedAt === null);
  const byId = new Map<string, PaymentSource>();
  for (const item of activeCustom) {
    byId.set(item.id, item);
  }
  for (const builtIn of buildBuiltInPaymentSources(ownerUid)) {
    if (!byId.has(builtIn.id)) {
      byId.set(builtIn.id, builtIn);
    }
  }
  return Array.from(byId.values());
}

export interface BuiltInMerchantEntry {
  patterns: readonly string[];
  merchantName: string;
  categoryId: string;
}

export const BUILT_IN_INDIAN_MERCHANTS: readonly BuiltInMerchantEntry[] = [
  // Groceries
  { patterns: ['bigbasket', 'big basket', 'bbnow', 'bbdaily'], merchantName: 'BigBasket', categoryId: 'cat_groceries' },
  { patterns: ['blinkit', 'grofers'], merchantName: 'Blinkit', categoryId: 'cat_groceries' },
  { patterns: ['zepto'], merchantName: 'Zepto', categoryId: 'cat_groceries' },
  { patterns: ['instamart'], merchantName: 'Swiggy Instamart', categoryId: 'cat_groceries' },
  { patterns: ['dmart', 'd-mart', 'avenue supermarts'], merchantName: 'DMart', categoryId: 'cat_groceries' },
  { patterns: ['jiomart'], merchantName: 'JioMart', categoryId: 'cat_groceries' },
  { patterns: ['reliance fresh', 'reliance smart'], merchantName: 'Reliance Smart', categoryId: 'cat_groceries' },
  { patterns: ['more supermarket', 'ratnadeep', 'spar hypermarket', 'country delight', 'milkbasket'], merchantName: 'Supermarket', categoryId: 'cat_groceries' },

  // Food & Dining
  { patterns: ['swiggy'], merchantName: 'Swiggy', categoryId: 'cat_food' },
  { patterns: ['zomato'], merchantName: 'Zomato', categoryId: 'cat_food' },
  { patterns: ['dominos', "domino's", 'jubilant food'], merchantName: "Domino's", categoryId: 'cat_food' },
  { patterns: ['starbucks', 'tata starbucks'], merchantName: 'Starbucks', categoryId: 'cat_food' },
  { patterns: ['mcdonalds', "mcdonald's", 'kfc', 'burger king', 'pizza hut', 'subway', 'haldiram', 'barbeque nation'], merchantName: 'Dining', categoryId: 'cat_food' },

  // Shopping
  { patterns: ['amazon', 'amzn'], merchantName: 'Amazon', categoryId: 'cat_shopping' },
  { patterns: ['flipkart'], merchantName: 'Flipkart', categoryId: 'cat_shopping' },
  { patterns: ['myntra'], merchantName: 'Myntra', categoryId: 'cat_shopping' },
  { patterns: ['ajio'], merchantName: 'AJIO', categoryId: 'cat_shopping' },
  { patterns: ['nykaa'], merchantName: 'Nykaa', categoryId: 'cat_shopping' },
  { patterns: ['croma'], merchantName: 'Croma', categoryId: 'cat_shopping' },
  { patterns: ['decathlon'], merchantName: 'Decathlon', categoryId: 'cat_shopping' },
  { patterns: ['ikea'], merchantName: 'IKEA', categoryId: 'cat_shopping' },
  { patterns: ['meesho', 'tata cliq', 'firstcry'], merchantName: 'Online Shopping', categoryId: 'cat_shopping' },

  // Travel & Commute
  { patterns: ['uber'], merchantName: 'Uber', categoryId: 'cat_travel' },
  { patterns: ['ola cabs', 'ani technologies', 'olacabs'], merchantName: 'Ola', categoryId: 'cat_travel' },
  { patterns: ['rapido'], merchantName: 'Rapido', categoryId: 'cat_travel' },
  { patterns: ['hpcl', 'hindustan petroleum'], merchantName: 'HPCL', categoryId: 'cat_travel' },
  { patterns: ['bpcl', 'bharat petroleum'], merchantName: 'BPCL', categoryId: 'cat_travel' },
  { patterns: ['iocl', 'indian oil', 'indianoil'], merchantName: 'IndianOil', categoryId: 'cat_travel' },
  { patterns: ['fastag', 'nhai', 'metro rail', 'bmrc', 'dmrc', 'hmrl'], merchantName: 'Commute & Toll', categoryId: 'cat_travel' },

  // Bills & Utilities
  { patterns: ['airtel', 'bharti airtel'], merchantName: 'Airtel', categoryId: 'cat_utilities' },
  { patterns: ['jio', 'reliance jio'], merchantName: 'Jio', categoryId: 'cat_utilities' },
  { patterns: ['act fibernet', 'hathway', 'excitel'], merchantName: 'Broadband', categoryId: 'cat_utilities' },
  { patterns: ['bescom', 'tsspdcl', 'tangedco', 'msedcl', 'tata power', 'adani electricity', 'bses', 'indane', 'hp gas', 'bharat gas', 'igl', 'mgl'], merchantName: 'Utility Bill', categoryId: 'cat_utilities' },

  // Healthcare
  { patterns: ['apollo pharmacy', 'apollo hospital', 'apollo247'], merchantName: 'Apollo', categoryId: 'cat_healthcare' },
  { patterns: ['1mg', 'tata 1mg', 'pharmeasy', 'netmeds', 'medplus', 'practo', 'lal pathlabs'], merchantName: 'Healthcare', categoryId: 'cat_healthcare' },

  // Entertainment
  { patterns: ['netflix'], merchantName: 'Netflix', categoryId: 'cat_entertainment' },
  { patterns: ['spotify'], merchantName: 'Spotify', categoryId: 'cat_entertainment' },
  { patterns: ['bookmyshow', 'pvr', 'inox'], merchantName: 'BookMyShow', categoryId: 'cat_entertainment' },
  { patterns: ['hotstar', 'disney', 'youtube premium', 'apple.com/bill', 'google play'], merchantName: 'Subscription', categoryId: 'cat_entertainment' },

  // Travel
  { patterns: ['irctc'], merchantName: 'IRCTC', categoryId: 'cat_travel' },
  { patterns: ['makemytrip', 'mmt'], merchantName: 'MakeMyTrip', categoryId: 'cat_travel' },
  { patterns: ['indigo', 'interglobe aviation'], merchantName: 'IndiGo', categoryId: 'cat_travel' },
  { patterns: ['air india', 'vistara', 'akasa', 'goibibo', 'cleartrip', 'redbus', 'airbnb', 'oyo'], merchantName: 'Travel Booking', categoryId: 'cat_travel' },
];

export const KEYWORD_CATEGORY_RULES: readonly {
  keywords: readonly string[];
  categoryId: string;
}[] = [
  { keywords: ['grocery', 'groceries', 'vegetables', 'veggies', 'fruits', 'milk', 'supermarket', 'kirana'], categoryId: 'cat_groceries' },
  { keywords: ['food', 'lunch', 'dinner', 'breakfast', 'coffee', 'tea', 'chai', 'restaurant', 'cafe', 'bakery', 'snacks', 'biryani', 'pizza'], categoryId: 'cat_food' },
  { keywords: ['emi', 'loan emi', 'home loan', 'car loan', 'installment'], categoryId: 'cat_emi' },
  { keywords: ['family', 'parents', 'mom', 'dad', 'kids'], categoryId: 'cat_family' },
  { keywords: ['electricity', 'water bill', 'gas bill', 'broadband', 'wifi', 'recharge', 'mobile bill', 'dth', 'postpaid', 'prepaid'], categoryId: 'cat_utilities' },
  { keywords: ['pharmacy', 'medicine', 'medical', 'doctor', 'hospital', 'clinic', 'dental', 'lab test', 'diagnostic'], categoryId: 'cat_healthcare' },
  { keywords: ['rent', 'maintenance', 'society', 'maid', 'cook', 'plumber', 'electrician', 'furniture'], categoryId: 'cat_rent' },
  { keywords: ['movie', 'cinema', 'concert', 'ott', 'gaming'], categoryId: 'cat_entertainment' },
  { keywords: ['flight', 'hotel', 'train', 'bus ticket', 'vacation', 'trip', 'petrol', 'diesel', 'fuel', 'cab', 'auto', 'taxi', 'metro', 'parking', 'toll'], categoryId: 'cat_travel' },
  { keywords: ['school', 'tuition', 'course', 'books', 'college', 'udemy', 'coursera'], categoryId: 'cat_education' },
  { keywords: ['salary', 'payroll', 'stipend', 'bonus'], categoryId: 'cat_salary' },
  { keywords: ['dividend'], categoryId: 'cat_dividends' },
  { keywords: ['interest credit', 'fd interest', 'savings interest'], categoryId: 'cat_interest' },
  { keywords: ['refund', 'cashback', 'reversal'], categoryId: 'cat_refund' },
  { keywords: ['self transfer'], categoryId: 'cat_self_transfer' },
  { keywords: ['transfer to', 'family transfer'], categoryId: 'cat_transfer' },
];

/**
 * Resolves the `CategoryKind` bucket corresponding to a given `ExpenseType`.
 * Note: `refund` maps to `'expense'` because refunds, returns, and friend-split
 * repayments offset an Expense category (contra-expense) rather than income.
 */
export function categoryKindForExpenseType(type: ExpenseType): CategoryKind {
  if (type === 'income') {
    return 'income';
  }
  if (type === 'investment') {
    return 'investment';
  }
  if (type === 'transfer') {
    return 'transfer';
  }
  if (type === 'advance') {
    return 'advance';
  }
  return 'expense';
}

/**
 * Keeps transaction `type` aligned when the user switches to or away from a Transfer, Investment,
 * or Advance category (e.g., picking a `transfer` category marks the entry as `transfer`;
 * picking an `investment` category marks it as `investment`; picking an `advance` category
 * marks it as `advance`; picking an `expense` or `income` category switches back to the matching
 * cash-flow type).
 */
export function resolveExpenseTypeForCategory(
  currentType: ExpenseType,
  categoryId: string,
  categoryKind?: CategoryKind,
): ExpenseType {
  if (categoryKind === 'transfer' || categoryId === 'cat_transfer') {
    return 'transfer';
  }
  if (categoryKind === 'investment') {
    return 'investment';
  }
  if (categoryKind === 'advance') {
    return 'advance';
  }
  if (currentType === 'transfer' || currentType === 'investment' || currentType === 'advance') {
    return categoryKind === 'income' ? 'income' : 'expense';
  }
  return currentType;
}

/**
 * Resolves the `AmountText` sign (`'plus' | 'minus' | 'none'`) for any transaction,
 * preserving `+` / `−` on muted `transfer` rows when `transferDirection` is known.
 */
export function resolveTransactionAmountSign(
  type: ExpenseType,
  transferDirection?: TransferDirection | null,
  advanceDirection?: 'given' | 'received' | null,
  investmentDirection?: InvestmentDirection | null,
): 'plus' | 'minus' | 'none' {
  if (type === 'income' || type === 'refund') {
    return 'plus';
  }
  if (type === 'advance') {
    return advanceDirection === 'received' ? 'plus' : 'minus';
  }
  if (type === 'investment') {
    return investmentDirection === 'in' ? 'plus' : 'minus';
  }
  if (type === 'transfer') {
    if (transferDirection === 'in') {
      return 'plus';
    }
    if (transferDirection === 'out') {
      return 'minus';
    }
    return 'none';
  }
  return 'minus';
}

export function formatPaymentSourceTypeLabel(sourceType: PaymentSourceType): string {
  switch (sourceType) {
    case 'credit_card':
      return 'Credit Card';
    case 'bank_account':
    case 'debit_card':
      return 'Bank Account';
    default:
      return 'Built-in';
  }
}
