import { buildBuiltInPaymentSources, buildDefaultCategories } from '../../defaults';
import {
  type Expense,
  EXPENSE_SCHEMA_VERSION,
  type MerchantAlias,
  type PaymentSource,
  type SmsDraft,
} from '../../types';
import { parseSmsAmountPaise } from '../amount';
import { resolveSmsMerchantAndCategory } from '../category';
import { parseSmsCounterparty } from '../counterparty';
import { parseSmsDateIso } from '../date';
import { parseSmsDirection } from '../direction';
import { isTransactionalSms, normalizeSmsForHash } from '../filter';
import {
  isUnassignedPaymentSource,
  matchPaymentSourceFromSms,
  parseSmsAccountSuffix,
  parseSmsMatchPatternsInput,
} from '../paymentSource';
import { detectPairedTransfers, detectSingleSmsTransfer } from '../transferDetector';

const categories = buildDefaultCategories('u1');
const baseSources = buildBuiltInPaymentSources('u1');

const sampleSources: PaymentSource[] = [
  ...baseSources,
  {
    id: 'hdfc_cc',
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
    id: 'icici_bank',
    friendlyName: 'ICICI Savings',
    institutionName: 'ICICI Bank',
    sourceType: 'bank_account',
    lastFourDigits: '4821',
    smsMatchPatterns: ['XX130', '5130'],
    isActive: true,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
  {
    id: 'sbi_bank',
    friendlyName: 'SBI Salary',
    institutionName: 'SBI',
    sourceType: 'bank_account',
    lastFourDigits: '9130',
    isActive: true,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
];

const sampleAliases: MerchantAlias[] = [
  {
    id: 'sri_ayyappa_sw',
    alias: 'SRI AYYAPPA SW',
    normalizedAlias: 'sri_ayyappa_sw',
    merchantName: 'Ayyappa Sweets',
    categoryId: 'cat_food',
    usageCount: 2,
    createdByUid: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
  },
];

describe('SMS Stage 1: filter (isTransactionalSms & normalizeSmsForHash)', () => {
  it('accepts genuine debit, credit, and refund alerts', () => {
    expect(isTransactionalSms('Rs. 450 debited from A/c XX1234 at Swiggy.')).toBe(true);
    expect(isTransactionalSms('INR 50,000 credited to your A/c XX1234.')).toBe(true);
    expect(isTransactionalSms('Refund of Rs. 299 processed on Card 4521.')).toBe(true);
  });

  it('rejects OTPs, promos, due reminders, and short non-financial texts', () => {
    expect(isTransactionalSms('OTP is 123456 for Rs. 500 debit. Do not share.')).toBe(false);
    expect(isTransactionalSms('Pre-approved loan offer of Rs. 5,00,000. Apply now!')).toBe(false);
    expect(isTransactionalSms('Statement is generated. Minimum amount due Rs. 1,200.')).toBe(false);
    expect(isTransactionalSms('Hi')).toBe(false);
  });

  it('normalizes whitespace and case deterministically', () => {
    expect(normalizeSmsForHash('  Rs. 500 \n debited  at  SWIGGY ')).toBe(
      'rs. 500 debited at swiggy',
    );
  });
});

describe('SMS Stage 2: amount (parseSmsAmountPaise)', () => {
  it('extracts Rs., Rs, INR, and ₹ amounts with Indian comma grouping and decimals', () => {
    expect(parseSmsAmountPaise('Rs. 2,499 spent at Amazon')).toBe(249900);
    expect(parseSmsAmountPaise('debited for Rs 10000 on 07-DEC-26')).toBe(1000000);
    expect(parseSmsAmountPaise('INR 1,20,000.50 credited towards salary')).toBe(12000050);
    expect(parseSmsAmountPaise('Paid ₹89.75 via UPI')).toBe(8975);
  });

  it('returns null when no valid positive currency amount exists', () => {
    expect(parseSmsAmountPaise('Your card ending 4521 was updated.')).toBeNull();
    expect(parseSmsAmountPaise('Rs. 0.00 debited')).toBeNull();
  });
});

describe('SMS Stage 3: direction (parseSmsDirection)', () => {
  it('classifies expense, income, refund, and transfer accurately', () => {
    expect(parseSmsDirection('Rs. 500 debited from A/c XX1234')).toBe('expense');
    expect(parseSmsDirection('ICICI ACCT XX130 debited Rs 10000. SRI AYYAPPA SW credited')).toBe(
      'expense',
    );
    expect(parseSmsDirection('INR 1,20,000 credited to A/c XX1234 towards SALARY')).toBe('income');
    expect(parseSmsDirection('Refund of Rs. 499 credited to HDFC Card 4521')).toBe('refund');
    expect(parseSmsDirection('Rs. 5,000 transferred via self transfer to own account')).toBe(
      'transfer',
    );
    expect(
      parseSmsDirection('Payment of Rs. 18,500 received towards your HDFC Credit Card ending 4521'),
    ).toBe('transfer');
    expect(
      parseSmsDirection('Rs. 12,000 debited from ICICI ACCT XX130 via CRED Club on 07-Dec-2026'),
    ).toBe('transfer');
    expect(
      parseSmsDirection('Rs. 2,499 spent on your HDFC Credit Card ending 4521 at AMAZON'),
    ).toBe('expense');
  });
});

describe('SMS Stage 4: date (parseSmsDateIso)', () => {
  it('parses YYYY-MM-DD, DD-Mon-YY(YY), and DD/MM/YY(YY) dates and falls back cleanly', () => {
    expect(parseSmsDateIso('Paid on 2026-12-07 at Swiggy')).toBe('2026-12-07');
    expect(parseSmsDateIso('debited on 07-DEC-26. Ref 123')).toBe('2026-12-07');
    expect(parseSmsDateIso('debited on 05/12/2026 via UPI')).toBe('2026-12-05');
    expect(parseSmsDateIso('Paid Rs. 200 at Cafe', '2026-12-03T10:00:00.000Z')).toBe('2026-12-03');
  });
});

describe('SMS Stage 5: paymentSource (parseSmsAccountSuffix & matchPaymentSourceFromSms)', () => {
  it('extracts 4-digit and 3-digit masked suffixes across Indian bank formats', () => {
    expect(parseSmsAccountSuffix('HDFC Credit Card ending 4521')).toBe('4521');
    expect(parseSmsAccountSuffix('HDFC Bank Card 4521 at ZOMATO')).toBe('4521');
    expect(parseSmsAccountSuffix('ICICI Bank ACCT XX130 debited')).toBe('130');
    expect(parseSmsAccountSuffix('Paid via **4521 at Amazon')).toBe('4521');
  });

  it('parses comma-separated SMS match patterns with dedupe and cap', () => {
    expect(parseSmsMatchPatternsInput(' XX130, 5130 , xx130 , a , okicici ')).toEqual([
      'XX130',
      '5130',
      'okicici',
    ]);
  });

  it('matches via lastFourDigits, custom smsMatchPatterns, and disambiguates colliding 3-digit masks by bank name', () => {
    // Both ICICI (pattern 5130/XX130) and SBI (lastFour 9130) end in 130 — ICICI body disambiguates!
    const icici = matchPaymentSourceFromSms(
      'ICICI Bank ACCT XX130 debited for Rs 10000.',
      '130',
      sampleSources,
    );
    expect(icici.paymentSourceId).toBe('icici_bank');

    const sbi = matchPaymentSourceFromSms(
      'SBI A/c X130 debited for Rs 2000.',
      '130',
      sampleSources,
    );
    expect(sbi.paymentSourceId).toBe('sbi_bank');

    const debit = matchPaymentSourceFromSms(
      'ICICI Debit Card ending 4821 spent Rs 500.',
      '4821',
      sampleSources,
    );
    expect(debit.paymentSourceId).toBe('icici_bank');
  });
});

describe('SMS Stage 6: counterparty (parseSmsCounterparty)', () => {
  it('extracts outgoing payees (at/towards/to, Info: UPI, VPA, ICICI credited)', () => {
    expect(
      parseSmsCounterparty('Rs. 500 spent on Card 4521 at AMAZON on 06-Dec-2026.', 'expense'),
    ).toBe('AMAZON');
    expect(
      parseSmsCounterparty(
        'ICICI ACCT XX130 debited Rs 10000 on 07-DEC-26. SRI AYYAPPA SW credited UPI-9913.',
        'expense',
      ),
    ).toBe('SRI AYYAPPA SW');
    expect(
      parseSmsCounterparty('A/c XX1234 debited Rs 250 Info: UPI/P2M/12345/ZOMATO/UPI', 'expense'),
    ).toBe('ZOMATO');
  });

  it('extracts incoming senders via from/by without misfiring on debited-from clauses', () => {
    expect(
      parseSmsCounterparty(
        'Rs. 5,000 credited to ICICI ACCT XX130 from RAHUL SHARMA via UPI.',
        'income',
      ),
    ).toBe('RAHUL SHARMA');
    expect(
      parseSmsCounterparty('Rs. 500 debited from ICICI Bank A/c XX130 on 07-Dec-2026.', 'expense'),
    ).toBeNull();
  });

  it('extracts counterparty from IB FUNDS TRANSFER / NEFT / IMPS narrations and ignores cheque clearing boilerplate', () => {
    expect(
      parseSmsCounterparty(
        'Update! INR 3,50,000.00 deposited in HDFC Bank A/c XX5555 on 07-DEC-26 for IB FUNDS TRANSFER CR-XXXXXXXXXX6666-PRIYA SHARMA.Avl bal INR 3,87,184.00. Cheque deposits in A/C are subject to clearing',
        'income',
      ),
    ).toBe('PRIYA SHARMA');
    expect(
      parseSmsCounterparty(
        'INR 25,000 credited to HDFC A/c XX5555 via NEFT CR-SBIN0001234-RAHUL VERMA-UTR9988. Avl bal INR 1,00,000.',
        'income',
      ),
    ).toBe('RAHUL VERMA');
    expect(
      parseSmsCounterparty(
        'Rs 10,000 credited to A/c XX1234 IMPS/P2A/434567890/ANITA NAIR. Cheque deposits in A/C are subject to clearing',
        'income',
      ),
    ).toBe('ANITA NAIR');
  });
});

describe('SMS Stage 7: category (resolveSmsMerchantAndCategory)', () => {
  it('resolves user alias mapping raw SMS counterparty to clean name & category', () => {
    const resolved = resolveSmsMerchantAndCategory({
      counterparty: 'SRI AYYAPPA SW',
      body: 'ICICI Bank ACCT XX130 debited Rs 10000. SRI AYYAPPA SW credited.',
      direction: 'expense',
      aliases: sampleAliases,
      categories,
    });
    expect(resolved.merchant).toBe('Ayyappa Sweets');
    expect(resolved.suggestedCategoryId).toBe('cat_food');
    expect(resolved.source).toBe('user_alias');
  });

  it('falls back to SMS body cues (e.g., Loan EMI or FASTag) when counterparty is missing', () => {
    const emi = resolveSmsMerchantAndCategory({
      counterparty: null,
      body: 'Rs. 24,500 debited from A/c XX1234 for Home Loan EMI auto-debit on 05-Dec-2026.',
      direction: 'expense',
      aliases: sampleAliases,
      categories,
    });
    expect(emi.suggestedCategoryId).toBe('cat_emi');
    expect(emi.merchant).toBe('EMI');
    expect(emi.source).toBe('sms_body');

    const fastag = resolveSmsMerchantAndCategory({
      counterparty: null,
      body: 'INR 120 deducted for FASTag toll plaza crossing on 06-Dec-2026.',
      direction: 'expense',
      aliases: sampleAliases,
      categories,
    });
    expect(fastag.suggestedCategoryId).toBe('cat_travel');
    expect(fastag.merchant).toBe('Commute & Toll');
    expect(fastag.source).toBe('builtin_merchant');

    const utility = resolveSmsMerchantAndCategory({
      counterparty: null,
      body: 'INR 1,850 debited for electricity bill payment on 06-Dec-2026.',
      direction: 'expense',
      aliases: sampleAliases,
      categories,
    });
    expect(utility.suggestedCategoryId).toBe('cat_utilities');
    expect(utility.source).toBe('sms_body');
  });

  it('falls back to direction category for unmatched income, refund, and transfer', () => {
    const income = resolveSmsMerchantAndCategory({
      counterparty: 'RAHUL SHARMA',
      body: 'Rs. 5,000 credited from RAHUL SHARMA.',
      direction: 'income',
      aliases: [],
      categories,
    });
    expect(income.suggestedCategoryId).toBe('cat_other_income');
    expect(income.merchant).toBe('RAHUL SHARMA');
    expect(income.source).toBe('direction_fallback');
  });
});

describe('SMS Transfer Detection: Tier 1 single-SMS & Tier 2 batch pairing', () => {
  it('detects single-SMS cross-source transfers with accurate From → To direction', () => {
    const debitToCard = detectSingleSmsTransfer({
      body: 'Rs. 15,000 debited from ICICI Bank ACCT XX130 towards HDFC Credit Card 4521 on 07-Dec-2026.',
      primarySourceId: 'icici_bank',
      primarySourceName: 'ICICI Savings',
      initialType: 'transfer',
      paymentSources: sampleSources,
    });
    expect(debitToCard).toEqual({
      isTransfer: true,
      transferDirectionLabel: 'ICICI Savings → HDFC Regalia',
    });

    const creditFromIcici = detectSingleSmsTransfer({
      body: 'Rs. 20,000 credited to SBI A/c XX9130 from ICICI ACCT XX130 on 07-Dec-2026.',
      primarySourceId: 'sbi_bank',
      primarySourceName: 'SBI Salary',
      initialType: 'income',
      paymentSources: sampleSources,
    });
    expect(creditFromIcici).toEqual({
      isTransfer: true,
      transferDirectionLabel: 'ICICI Savings → SBI Salary',
    });

    const regularExpense = detectSingleSmsTransfer({
      body: 'ICICI Bank ACCT XX130 debited for Rs 500 at SWIGGY on 07-Dec-2026.',
      primarySourceId: 'icici_bank',
      primarySourceName: 'ICICI Savings',
      initialType: 'expense',
      paymentSources: sampleSources,
    });
    expect(regularExpense).toEqual({
      isTransfer: false,
      transferDirectionLabel: null,
    });
  });

  const makeDraft = (overrides: Partial<SmsDraft>): SmsDraft => {
    const hash = overrides.smsMessageHash ?? overrides.id ?? 'h_default_1234567890';
    return {
      id: hash,
      createdByUid: 'u1',
      createdAt: '2026-12-07T10:00:00.000Z',
      updatedAt: '2026-12-07T10:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      smsMessageHash: hash,
      sender: 'VM-BANK',
      receivedAt: '2026-12-07T10:00:00.000Z',
      sourceSms: 'Rs. 50,000 debited from ICICI ACCT XX130',
      amountPaise: 5000000,
      type: 'expense',
      categoryId: null,
      categoryName: null,
      merchant: 'SELF',
      notes: 'SELF',
      rawCounterparty: 'SELF',
      cardLastFour: '4821',
      accountSuffix: '130',
      transactionDate: '2026-12-07',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
      sourceType: 'bank_account',
      entryMethod: 'sms_auto',
      transferDirectionLabel: null,
      ...overrides,
    };
  };

  it('pairs opposite-flow drafts across two configured sources within 24h and keeps both cards', () => {
    const iciciDebit = makeDraft({
      smsMessageHash: 'h_debit_1234567890',
      receivedAt: '2026-12-07T10:00:00.000Z',
      type: 'expense',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });
    const sbiCredit = makeDraft({
      smsMessageHash: 'h_credit_1234567890',
      receivedAt: '2026-12-07T10:02:00.000Z',
      sourceSms: 'Rs. 50,000 credited to SBI A/c XX9130',
      type: 'income',
      paymentSourceId: 'sbi_bank',
      paymentSourceName: 'SBI Salary',
    });

    const paired = detectPairedTransfers([iciciDebit, sbiCredit]);
    expect(paired).toHaveLength(2);
    expect(paired[0]?.type).toBe('transfer');
    expect(paired[0]?.categoryId).toBe('cat_transfer');
    expect(paired[0]?.transferDirectionLabel).toBe('ICICI Savings → SBI Salary');
    expect(paired[1]?.type).toBe('transfer');
    expect(paired[1]?.categoryId).toBe('cat_transfer');
    expect(paired[1]?.transferDirectionLabel).toBe('ICICI Savings → SBI Salary');
  });

  it('pairs Tier-1 credit card bill payment debit + received SMS into From → To direction', () => {
    const bankDebit = makeDraft({
      smsMessageHash: 'h_cc_debit_12345678',
      receivedAt: '2026-12-07T11:00:00.000Z',
      sourceSms: 'Rs. 18,500 debited from ICICI ACCT XX130 via CRED Club.',
      amountPaise: 1850000,
      type: 'transfer',
      categoryId: 'cat_transfer',
      categoryName: 'Transfer',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });
    const cardCredit = makeDraft({
      smsMessageHash: 'h_cc_recv_123456789',
      receivedAt: '2026-12-07T11:05:00.000Z',
      sourceSms: 'Payment of Rs. 18,500 received towards your HDFC Credit Card ending 4521.',
      amountPaise: 1850000,
      type: 'transfer',
      categoryId: 'cat_transfer',
      categoryName: 'Transfer',
      paymentSourceId: 'hdfc_cc',
      paymentSourceName: 'HDFC Regalia',
      sourceType: 'credit_card',
    });

    const paired = detectPairedTransfers([bankDebit, cardCredit]);
    expect(paired[0]?.transferDirectionLabel).toBe('ICICI Savings → HDFC Regalia');
    expect(paired[1]?.transferDirectionLabel).toBe('ICICI Savings → HDFC Regalia');
  });

  it('does not falsely pair different amounts, >24h gaps, same source, src_other, or 3rd duplicate', () => {
    const d1 = makeDraft({
      smsMessageHash: 'h1_1234567890123456',
      receivedAt: '2026-12-07T10:00:00.000Z',
      amountPaise: 100000,
      type: 'expense',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });
    const d2SameClose = makeDraft({
      smsMessageHash: 'h2_1234567890123456',
      receivedAt: '2026-12-07T10:01:00.000Z',
      amountPaise: 100000,
      type: 'income',
      paymentSourceId: 'sbi_bank',
      paymentSourceName: 'SBI Salary',
    });
    const d3ExtraDebit = makeDraft({
      smsMessageHash: 'h3_1234567890123456',
      receivedAt: '2026-12-07T12:00:00.000Z',
      amountPaise: 100000,
      type: 'expense',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });
    const d4TooLate = makeDraft({
      smsMessageHash: 'h4_1234567890123456',
      receivedAt: '2026-12-09T12:00:00.000Z',
      amountPaise: 250000,
      type: 'income',
      paymentSourceId: 'sbi_bank',
      paymentSourceName: 'SBI Salary',
    });
    const d5EarlyDebit = makeDraft({
      smsMessageHash: 'h5_1234567890123456',
      receivedAt: '2026-12-07T08:00:00.000Z',
      amountPaise: 250000,
      type: 'expense',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });
    const d6OtherSource = makeDraft({
      smsMessageHash: 'h6_1234567890123456',
      receivedAt: '2026-12-07T09:00:00.000Z',
      amountPaise: 300000,
      type: 'income',
      paymentSourceId: 'src_other',
      paymentSourceName: 'Other',
      sourceType: 'other',
    });
    const d7SameSourceCredit = makeDraft({
      smsMessageHash: 'h7_1234567890123456',
      receivedAt: '2026-12-07T09:01:00.000Z',
      amountPaise: 300000,
      type: 'expense',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
    });

    const out = detectPairedTransfers([
      d1,
      d2SameClose,
      d3ExtraDebit,
      d4TooLate,
      d5EarlyDebit,
      d6OtherSource,
      d7SameSourceCredit,
    ]);

    expect(out[0]?.type).toBe('transfer');
    expect(out[1]?.type).toBe('transfer');
    // Greedy 1-to-1: 2nd identical debit stays expense
    expect(out[2]?.type).toBe('expense');
    // >24h gap stays unpaired
    expect(out[3]?.type).toBe('income');
    expect(out[4]?.type).toBe('expense');
    // src_other never pairs
    expect(out[5]?.type).toBe('income');
    expect(out[6]?.type).toBe('expense');
  });

  it('pairs a newly arrived pending credit draft against a recent confirmed debit expense', () => {
    const pendingCredit = makeDraft({
      smsMessageHash: 'h_late_credit_123456',
      amountPaise: 4000000,
      type: 'income',
      transactionDate: '2026-12-07',
      paymentSourceId: 'sbi_bank',
      paymentSourceName: 'SBI Salary',
    });
    const confirmedDebit: Expense = {
      id: 'exp_1',
      createdByUid: 'u1',
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      amountPaise: 4000000,
      type: 'expense',
      categoryId: 'cat_other_expense',
      categoryName: 'Other',
      merchant: 'SELF',
      notes: 'SELF',
      transactionDate: '2026-12-07',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
      sourceType: 'bank_account',
      cardLastFour: '4821',
      entryMethod: 'sms_auto',
      smsMessageHash: 'h_already_approved_debit',
    };

    const paired = detectPairedTransfers([pendingCredit], [confirmedDebit]);
    expect(paired[0]?.type).toBe('transfer');
    expect(paired[0]?.categoryId).toBe('cat_transfer');
    expect(paired[0]?.transferDirectionLabel).toBe('ICICI Savings → SBI Salary');
  });

  it('pairs a pending credit draft against a confirmed transfer debit using transferDirection (without sourceSms)', () => {
    const pendingCredit = makeDraft({
      smsMessageHash: 'h_late_cc_credit_1234',
      amountPaise: 1500000,
      type: 'income',
      transactionDate: '2026-12-07',
      paymentSourceId: 'hdfc_4521',
      paymentSourceName: 'HDFC Regalia',
      sourceSms: 'Rs. 15,000 credited to HDFC Card 4521 on 07-Dec-2026.',
    });
    const confirmedTransferDebit: Expense = {
      id: 'trf_out_1',
      createdByUid: 'u1',
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      amountPaise: 1500000,
      type: 'transfer',
      transferDirection: 'out',
      categoryId: 'cat_transfer',
      categoryName: 'Transfer',
      merchant: 'HDFC CARD',
      notes: 'HDFC CARD',
      transactionDate: '2026-12-07',
      paymentSourceId: 'icici_bank',
      paymentSourceName: 'ICICI Savings',
      sourceType: 'bank_account',
      cardLastFour: '4821',
      entryMethod: 'sms_auto',
      smsMessageHash: 'h_already_approved_trf_out',
    };

    const paired = detectPairedTransfers([pendingCredit], [confirmedTransferDebit]);
    expect(paired[0]?.type).toBe('transfer');
    expect(paired[0]?.categoryId).toBe('cat_transfer');
    expect(paired[0]?.transferDirection).toBe('in');
    expect(paired[0]?.transferDirectionLabel).toBe('ICICI Savings → HDFC Regalia');
  });
});

describe('isUnassignedPaymentSource', () => {
  it('flags null, undefined, empty string, src_other, and sourceType other', () => {
    expect(isUnassignedPaymentSource(null)).toBe(true);
    expect(isUnassignedPaymentSource(undefined)).toBe(true);
    expect(isUnassignedPaymentSource('')).toBe(true);
    expect(isUnassignedPaymentSource('src_other')).toBe(true);
    expect(isUnassignedPaymentSource('custom_1', 'other')).toBe(true);
  });

  it('accepts Cash and configured credit card or bank account sources', () => {
    expect(isUnassignedPaymentSource('src_cash', 'cash')).toBe(false);
    expect(isUnassignedPaymentSource('hdfc_cc', 'credit_card')).toBe(false);
    expect(isUnassignedPaymentSource('icici_bank', 'bank_account')).toBe(false);
    expect(isUnassignedPaymentSource('hdfc_cc')).toBe(false);
  });
});
