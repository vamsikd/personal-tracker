import { buildBuiltInPaymentSources, buildDefaultCategories } from '../defaults';
import { normalizeSmsForHash, parseFinancialSms } from '../smsParser';
import { EXPENSE_SCHEMA_VERSION, type MerchantAlias, type PaymentSource } from '../types';

const categories = buildDefaultCategories('u1');
const baseSources = buildBuiltInPaymentSources('u1');

const customSources: PaymentSource[] = [
  ...baseSources,
  {
    id: 'card_4521',
    friendlyName: 'HDFC Regalia',
    institutionName: 'HDFC Bank',
    sourceType: 'credit_card',
    lastFourDigits: '4521',
    isActive: true,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
  {
    id: 'acct_1234',
    friendlyName: 'SBI Salary Account',
    institutionName: 'SBI',
    sourceType: 'bank_account',
    lastFourDigits: '1234',
    isActive: true,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
];

const userAliases: MerchantAlias[] = [
  {
    id: 'bb',
    alias: 'BB',
    normalizedAlias: 'bb',
    merchantName: 'BigBasket',
    categoryId: 'cat_groceries',
    usageCount: 5,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
];

describe('parseFinancialSms', () => {
  it('parses HDFC credit card spend and matches configured card + built-in merchant', () => {
    const result = parseFinancialSms({
      body: 'Rs. 2,499 spent on your HDFC Credit Card ending 4521 at AMAZON on 06-Dec-2026. Avl limit Rs. 1,50,000.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(249900);
    expect(result?.type).toBe('expense');
    expect(result?.merchant).toBe('Amazon');
    expect(result?.cardLastFour).toBe('4521');
    expect(result?.paymentSourceId).toBe('card_4521');
    expect(result?.paymentSourceName).toBe('HDFC Regalia');
    expect(result?.sourceType).toBe('credit_card');
    expect(result?.suggestedCategoryId).toBe('cat_shopping');
    expect(result?.transactionDate).toBe('2026-12-06');
  });

  it('parses bank account debit towards BigBasket with decimal paise', () => {
    const result = parseFinancialSms({
      body: 'Your A/c XX1234 is debited for Rs. 1,250.50 on 06-Dec-2026 towards BIGBASKET. Ref 991827.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(125050);
    expect(result?.type).toBe('expense');
    expect(result?.merchant).toBe('BigBasket');
    expect(result?.paymentSourceId).toBe('acct_1234');
    expect(result?.suggestedCategoryId).toBe('cat_groceries');
    expect(result?.transactionDate).toBe('2026-12-06');
  });

  it('parses UPI debit and assigns UPI source when card is not configured', () => {
    const result = parseFinancialSms({
      body: 'INR 620.00 debited from A/c **9999 via UPI to SWIGGY on 05/12/2026. UTR 434567890.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(62000);
    expect(result?.merchant).toBe('Swiggy');
    expect(result?.cardLastFour).toBe('9999');
    expect(result?.paymentSourceId).toBe('src_upi');
    expect(result?.sourceType).toBe('upi');
    expect(result?.suggestedCategoryId).toBe('cat_food');
    expect(result?.transactionDate).toBe('2026-12-05');
  });

  it('defaults unknown non-UPI card to Other while preserving cardLastFour', () => {
    const result = parseFinancialSms({
      body: 'Spent INR 850 on card ending 7788 at UBER on 04-Dec-26.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(85000);
    expect(result?.cardLastFour).toBe('7788');
    expect(result?.paymentSourceId).toBe('src_other');
    expect(result?.paymentSourceName).toBe('Other');
    expect(result?.suggestedCategoryId).toBe('cat_transport');
    expect(result?.transactionDate).toBe('2026-12-04');
  });

  it('parses salary credit as income and refund SMS as refund', () => {
    const salary = parseFinancialSms({
      body: 'Your A/c XX1234 is credited with INR 1,20,000.00 on 01-Dec-2026 towards SALARY.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });
    expect(salary?.type).toBe('income');
    expect(salary?.amountPaise).toBe(12000000);
    expect(salary?.suggestedCategoryId).toBe('cat_salary');

    const refund = parseFinancialSms({
      body: 'Refund of Rs. 499.00 credited to HDFC Credit Card ending 4521 from AMAZON on 06-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });
    expect(refund?.type).toBe('refund');
    expect(refund?.amountPaise).toBe(49900);
    expect(refund?.paymentSourceId).toBe('card_4521');
  });

  it('ignores OTPs, promotional loan offers, and credit card due reminders', () => {
    const samples = [
      'Your OTP is 458912 for Rs. 2,499 transaction at AMAZON. Do not share this OTP with anyone.',
      'Congratulations! You have a pre-approved loan offer of Rs. 5,00,000. Apply now.',
      'Your HDFC Credit Card statement is generated. Minimum amount due is Rs. 1,200. Payment due on 20-Dec-2026.',
      'Hi, your delivery arrives today.',
    ];

    for (const body of samples) {
      expect(
        parseFinancialSms({
          body,
          paymentSources: customSources,
          aliases: userAliases,
          categories,
        }),
      ).toBeNull();
    }
  });

  it('normalizes whitespace and casing deterministically for duplicate hashing', () => {
    const a = normalizeSmsForHash('  Rs. 500   debited at  Swiggy \n on 06-Dec-2026 ');
    const b = normalizeSmsForHash('rs. 500 debited at swiggy on 06-dec-2026');
    expect(a).toBe(b);
  });
});
