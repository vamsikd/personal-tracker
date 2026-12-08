import { buildBuiltInPaymentSources, buildDefaultCategories } from '../defaults';
import {
  detectPairedTransfers,
  normalizeSmsForHash,
  parseFinancialSms,
  reconcileSmsDraft,
} from '../smsParser';
import {
  EXPENSE_SCHEMA_VERSION,
  type MerchantAlias,
  type PaymentSource,
  type SmsDraft,
} from '../types';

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

  it('parses UPI debit and falls back to Other when card/account is not configured', () => {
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
    expect(result?.paymentSourceId).toBe('src_other');
    expect(result?.sourceType).toBe('other');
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
    expect(result?.suggestedCategoryId).toBe('cat_travel');
    expect(result?.transactionDate).toBe('2026-12-04');
  });

  it('extracts last 4 digits across varied Indian bank formats (Card 4521, A/c No. *1234, standalone **4521)', () => {
    const plainCard = parseFinancialSms({
      body: 'Rs. 1,200 spent on HDFC Bank Card 4521 at ZOMATO on 06-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });
    expect(plainCard?.cardLastFour).toBe('4521');
    expect(plainCard?.paymentSourceId).toBe('card_4521');

    const maskedStar = parseFinancialSms({
      body: 'INR 450 debited from SBI A/c No. *1234 towards SWIGGY on 06-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });
    expect(maskedStar?.cardLastFour).toBe('1234');
    expect(maskedStar?.paymentSourceId).toBe('acct_1234');

    const standaloneStars = parseFinancialSms({
      body: 'Paid Rs. 799 using HDFC **4521 at AMAZON on 06-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });
    expect(standaloneStars?.cardLastFour).toBe('4521');
    expect(standaloneStars?.paymentSourceId).toBe('card_4521');
  });

  it('parses ICICI 3-digit masked ACCT XX130 UPI SMS and extracts "<Merchant> credited" payee', () => {
    const sourcesWithIcici: PaymentSource[] = [
      ...customSources,
      {
        id: 'acct_5130',
        friendlyName: 'ICICI Savings',
        institutionName: 'ICICI Bank',
        sourceType: 'bank_account',
        lastFourDigits: '5130',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const result = parseFinancialSms({
      body: 'ICICI Bank ACCT XX130 debited for Rs 10000 on 07-DEC-26. SRI AYYAPPA SW credited UPI-9913141092. Call 1800262 for dispute.',
      paymentSources: sourcesWithIcici,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(1000000);
    expect(result?.type).toBe('expense');
    expect(result?.transactionDate).toBe('2026-12-07');
    expect(result?.merchant).toBe('SRI AYYAPPA SW');
    expect(result?.paymentSourceId).toBe('acct_5130');
    expect(result?.paymentSourceName).toBe('ICICI Savings');
    expect(result?.sourceType).toBe('bank_account');
    expect(result?.cardLastFour).toBe('5130');
  });

  it('matches a single bank account across both Debit Card last-4 and UPI smsMatchPatterns (e.g., XX130)', () => {
    const unifiedIcici: PaymentSource[] = [
      ...customSources,
      {
        id: 'icici_unified',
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
    ];

    const debitPos = parseFinancialSms({
      body: 'Rs. 1,500 spent on ICICI Bank Debit Card ending 4821 at DMART on 07-Dec-2026.',
      paymentSources: unifiedIcici,
      aliases: userAliases,
      categories,
    });
    expect(debitPos?.paymentSourceId).toBe('icici_unified');
    expect(debitPos?.paymentSourceName).toBe('ICICI Savings');

    const upiAccount = parseFinancialSms({
      body: 'ICICI Bank ACCT XX130 debited for Rs 10000 on 07-DEC-26. SRI AYYAPPA SW credited UPI-9913141092.',
      paymentSources: unifiedIcici,
      aliases: userAliases,
      categories,
    });
    expect(upiAccount?.paymentSourceId).toBe('icici_unified');
    expect(upiAccount?.paymentSourceName).toBe('ICICI Savings');
    expect(upiAccount?.merchant).toBe('SRI AYYAPPA SW');

    const upiCredit = parseFinancialSms({
      body: 'Rs. 5,000 credited to ICICI Bank ACCT XX130 from RAHUL SHARMA via UPI on 07-Dec-2026.',
      paymentSources: unifiedIcici,
      aliases: userAliases,
      categories,
    });
    expect(upiCredit?.type).toBe('income');
    expect(upiCredit?.amountPaise).toBe(500000);
    expect(upiCredit?.paymentSourceId).toBe('icici_unified');
    expect(upiCredit?.merchant).toBe('RAHUL SHARMA');
    expect(upiCredit?.rawCounterparty).toBe('RAHUL SHARMA');
  });

  it('auto-categorizes Loan EMI from SMS body even when no merchant clause is present', () => {
    const result = parseFinancialSms({
      body: 'Rs. 32,450 debited from your A/c XX1234 for Home Loan EMI on 05-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.amountPaise).toBe(3245000);
    expect(result?.paymentSourceId).toBe('acct_1234');
    expect(result?.suggestedCategoryId).toBe('cat_emi');
    expect(result?.merchant).toBe('EMI');
  });

  it('preserves rawCounterparty while applying learned alias to friendly merchant & category for 1-swipe approval', () => {
    const learnedAliases: MerchantAlias[] = [
      ...userAliases,
      {
        id: 'sri_ayyappa_sw',
        alias: 'SRI AYYAPPA SW',
        normalizedAlias: 'sri_ayyappa_sw',
        merchantName: 'Ayyappa Sweets',
        categoryId: 'cat_food',
        usageCount: 1,
        createdByUid: 'u1',
        createdAt: '2026-12-07T00:00:00.000Z',
        updatedAt: '2026-12-07T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const result = parseFinancialSms({
      body: 'ICICI Bank ACCT XX130 debited for Rs 10000 on 07-DEC-26. SRI AYYAPPA SW credited UPI-9913141092.',
      paymentSources: [
        ...customSources,
        {
          id: 'icici_unified',
          friendlyName: 'ICICI Savings',
          institutionName: 'ICICI Bank',
          sourceType: 'bank_account',
          lastFourDigits: '4821',
          smsMatchPatterns: ['XX130'],
          isActive: true,
          createdByUid: 'u1',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
        },
      ],
      aliases: learnedAliases,
      categories,
    });

    expect(result?.paymentSourceId).toBe('icici_unified');
    expect(result?.rawCounterparty).toBe('SRI AYYAPPA SW');
    expect(result?.merchant).toBe('Ayyappa Sweets');
    expect(result?.suggestedCategoryId).toBe('cat_food');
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

  it('classifies credit card bill payments and single-SMS cross-source transfers as transfer', () => {
    const ccBill = parseFinancialSms({
      body: 'Rs. 15,000 debited from A/c XX1234 towards HDFC Credit Card 4521 on 07-Dec-2026.',
      paymentSources: customSources,
      aliases: userAliases,
      categories,
    });

    expect(ccBill).not.toBeNull();
    expect(ccBill?.type).toBe('transfer');
    expect(ccBill?.suggestedCategoryId).toBe('cat_transfer');
    expect(ccBill?.transferDirectionLabel).toBe('SBI Salary Account → HDFC Regalia');

    const hdfcIbTransfer = parseFinancialSms({
      body: 'Update! INR 3,50,000.00 deposited in HDFC Bank A/c XX5555 on 07-DEC-26 for IB FUNDS TRANSFER CR-XXXXXXXXXX1234-PRIYA SHARMA.Avl bal INR 3,87,184.00. Cheque deposits in A/C are subject to clearing',
      paymentSources: [
        ...customSources,
        {
          id: 'hdfc_5555',
          friendlyName: 'HDFC Savings',
          institutionName: 'HDFC Bank',
          sourceType: 'bank_account',
          lastFourDigits: '5555',
          isActive: true,
          createdByUid: 'u1',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
        },
      ],
      aliases: userAliases,
      categories,
    });

    expect(hdfcIbTransfer).not.toBeNull();
    expect(hdfcIbTransfer?.type).toBe('transfer');
    expect(hdfcIbTransfer?.amountPaise).toBe(35000000);
    expect(hdfcIbTransfer?.merchant).toBe('PRIYA SHARMA');
    expect(hdfcIbTransfer?.suggestedCategoryId).toBe('cat_transfer');
    expect(hdfcIbTransfer?.paymentSourceId).toBe('hdfc_5555');
    expect(hdfcIbTransfer?.transferDirectionLabel).toBe('SBI Salary Account → HDFC Savings');
  });

  it('promotes SMS to transfer when a user Merchant Alias maps the counterparty to cat_transfer (Tier 3)', () => {
    const transferAliases: MerchantAlias[] = [
      ...userAliases,
      {
        id: 'self_vamsi',
        alias: 'VAMSI SELF',
        normalizedAlias: 'self_vamsi',
        merchantName: 'Self Transfer',
        categoryId: 'cat_transfer',
        usageCount: 3,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const result = parseFinancialSms({
      body: 'Your A/c XX1234 is debited for Rs. 25,000 on 07-Dec-2026 towards VAMSI SELF.',
      paymentSources: customSources,
      aliases: transferAliases,
      categories,
    });

    expect(result).not.toBeNull();
    expect(result?.type).toBe('transfer');
    expect(result?.suggestedCategoryId).toBe('cat_transfer');
    expect(result?.merchant).toBe('Self Transfer');
  });

  it('normalizes whitespace and casing deterministically for duplicate hashing', () => {
    const a = normalizeSmsForHash('  Rs. 500   debited at  Swiggy \n on 06-Dec-2026 ');
    const b = normalizeSmsForHash('rs. 500 debited at swiggy on 06-dec-2026');
    expect(a).toBe(b);
  });
});

describe('reconcileSmsDraft', () => {
  const staleUpiDraft: SmsDraft = {
    id: 'hash_6004_1234567890',
    createdByUid: 'u1',
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    smsMessageHash: 'hash_6004_1234567890',
    sender: 'VM-HDFCBK',
    receivedAt: '2026-12-06T10:00:00.000Z',
    sourceSms: null,
    amountPaise: 54000,
    type: 'expense',
    categoryId: null,
    categoryName: null,
    merchant: 'BB',
    notes: 'BB',
    rawCounterparty: 'BB',
    cardLastFour: '6004',
    accountSuffix: '6004',
    transactionDate: '2026-12-06',
    paymentSourceId: 'src_upi',
    paymentSourceName: 'UPI',
    sourceType: 'upi',
    entryMethod: 'sms_auto',
    transferDirectionLabel: null,
  };

  it('re-matches a cached draft to a newly added card by last 4 digits and applies aliases', () => {
    const updatedSources: PaymentSource[] = [
      ...customSources,
      {
        id: 'card_6004',
        friendlyName: 'HDFC Tata Neu RuPay',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '6004',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-06T12:00:00.000Z',
        updatedAt: '2026-12-06T12:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const reconciled = reconcileSmsDraft({
      draft: staleUpiDraft,
      paymentSources: updatedSources,
      aliases: userAliases,
      categories,
    });

    expect(reconciled.paymentSourceId).toBe('card_6004');
    expect(reconciled.paymentSourceName).toBe('HDFC Tata Neu RuPay');
    expect(reconciled.sourceType).toBe('credit_card');
    expect(reconciled.merchant).toBe('BigBasket');
    expect(reconciled.categoryId).toBe('cat_groceries');
  });

  it('falls back stale src_upi drafts to Other when no card matches last 4 digits', () => {
    const reconciled = reconcileSmsDraft({
      draft: staleUpiDraft,
      paymentSources: customSources,
      aliases: [],
      categories,
    });

    expect(reconciled.paymentSourceId).toBe('src_other');
    expect(reconciled.paymentSourceName).toBe('Other');
    expect(reconciled.sourceType).toBe('other');
  });

  it('parses leading-digit masked BIN card (6xxx9012) and pairs ICICI savings debit + CC payment received as transfer', () => {
    const iciciSources: PaymentSource[] = [
      ...buildBuiltInPaymentSources(),
      {
        id: 'icici_sav_345',
        friendlyName: 'ICICI Savings',
        institutionName: 'ICICI Bank',
        sourceType: 'bank_account',
        lastFourDigits: '4345',
        smsMatchPatterns: ['XX345'],
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
      {
        id: 'icici_rupay_9012',
        friendlyName: 'ICICI RuPay',
        institutionName: 'ICICI Bank',
        sourceType: 'credit_card',
        lastFourDigits: '9012',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const ccPaymentBody =
      'Dear Customer, Payment of INR 8,450.25 has been received on your ICICI Bank Credit Card Account 6xxx9012 on 04-DEC-26.Thank you.';
    const savingsDebitBody =
      'ICICI Bank Acc XX345 debited Rs. 8,450.25 on 04-Dec-26 InfoBIL*INFT*AB12.Avl Bal Rs. 1,25,000.00.To dispute call 18002662 or SMS BLOCK 345 to 9215676766';

    const parsedCc = parseFinancialSms({
      body: ccPaymentBody,
      receivedAtIso: '2026-12-04T09:05:00.000Z',
      paymentSources: iciciSources,
      aliases: [],
      categories,
    });
    const parsedSav = parseFinancialSms({
      body: savingsDebitBody,
      receivedAtIso: '2026-12-04T09:00:00.000Z',
      paymentSources: iciciSources,
      aliases: [],
      categories,
    });

    expect(parsedCc).not.toBeNull();
    expect(parsedCc?.accountSuffix).toBe('9012');
    expect(parsedCc?.paymentSourceId).toBe('icici_rupay_9012');
    expect(parsedCc?.paymentSourceName).toBe('ICICI RuPay');
    expect(parsedCc?.type).toBe('transfer');
    expect(parsedCc?.suggestedCategoryId).toBe('cat_transfer');

    expect(parsedSav).not.toBeNull();
    expect(parsedSav?.paymentSourceId).toBe('icici_sav_345');
    expect(parsedSav?.amountPaise).toBe(845025);

    const drafts: SmsDraft[] = [
      {
        id: 'draft_cc_9012',
        createdByUid: 'u1',
        createdAt: '2026-12-04T09:05:00.000Z',
        updatedAt: '2026-12-04T09:05:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        amountPaise: parsedCc!.amountPaise,
        type: parsedCc!.type,
        categoryId: parsedCc!.suggestedCategoryId,
        categoryName: parsedCc!.suggestedCategoryName,
        merchant: parsedCc!.merchant,
        notes: parsedCc!.merchant,
        transactionDate: parsedCc!.transactionDate,
        paymentSourceId: parsedCc!.paymentSourceId,
        paymentSourceName: parsedCc!.paymentSourceName,
        sourceType: parsedCc!.sourceType,
        cardLastFour: parsedCc!.cardLastFour,
        entryMethod: 'sms_auto',
        smsMessageHash: 'draft_cc_9012',
        sourceSms: ccPaymentBody,
        sender: 'VM-ICICIB',
        receivedAt: '2026-12-04T09:05:00.000Z',
        rawCounterparty: parsedCc!.rawCounterparty,
        accountSuffix: parsedCc!.accountSuffix,
        transferDirectionLabel: parsedCc!.transferDirectionLabel ?? null,
      },
      {
        id: 'draft_sav_345',
        createdByUid: 'u1',
        createdAt: '2026-12-04T09:00:00.000Z',
        updatedAt: '2026-12-04T09:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        amountPaise: parsedSav!.amountPaise,
        type: parsedSav!.type,
        categoryId: parsedSav!.suggestedCategoryId,
        categoryName: parsedSav!.suggestedCategoryName,
        merchant: parsedSav!.merchant,
        notes: parsedSav!.merchant,
        transactionDate: parsedSav!.transactionDate,
        paymentSourceId: parsedSav!.paymentSourceId,
        paymentSourceName: parsedSav!.paymentSourceName,
        sourceType: parsedSav!.sourceType,
        cardLastFour: parsedSav!.cardLastFour,
        entryMethod: 'sms_auto',
        smsMessageHash: 'draft_sav_345',
        sourceSms: savingsDebitBody,
        sender: 'VM-ICICIB',
        receivedAt: '2026-12-04T09:00:00.000Z',
        rawCounterparty: parsedSav!.rawCounterparty,
        accountSuffix: parsedSav!.accountSuffix,
        transferDirectionLabel: parsedSav!.transferDirectionLabel ?? null,
      },
    ];

    const paired = detectPairedTransfers(drafts);
    expect(paired).toHaveLength(2);
    expect(paired[0]?.type).toBe('transfer');
    expect(paired[0]?.categoryId).toBe('cat_transfer');
    expect(paired[0]?.transferDirectionLabel).toBe('ICICI Savings → ICICI RuPay');
    expect(paired[1]?.type).toBe('transfer');
    expect(paired[1]?.categoryId).toBe('cat_transfer');
    expect(paired[1]?.transferDirectionLabel).toBe('ICICI Savings → ICICI RuPay');
  });

  it('preserves manuallyEdited inline category and payment source overrides during reconcileSmsDraft', () => {
    const editedDraft: SmsDraft = {
      id: 'draft_manual_override',
      createdByUid: 'u1',
      createdAt: '2026-12-06T10:00:00.000Z',
      updatedAt: '2026-12-06T10:05:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      amountPaise: 42500,
      type: 'expense',
      categoryId: 'cat_family',
      categoryName: 'Family',
      merchant: 'UNKNOWN MERCHANT',
      notes: 'UNKNOWN MERCHANT',
      transactionDate: '2026-12-06',
      paymentSourceId: 'card_4521',
      paymentSourceName: 'HDFC Regalia',
      sourceType: 'credit_card',
      cardLastFour: '4521',
      entryMethod: 'sms_auto',
      smsMessageHash: 'draft_manual_override',
      sourceSms: 'Rs. 425.00 debited from A/c XX9999 at UNKNOWN MERCHANT on 06-12-26',
      sender: 'HDFCBK',
      receivedAt: '2026-12-06T10:00:00.000Z',
      rawCounterparty: 'UNKNOWN MERCHANT',
      accountSuffix: '9999',
      transferDirectionLabel: null,
      manuallyEdited: true,
    };

    const reconciled = reconcileSmsDraft({
      draft: editedDraft,
      paymentSources: customSources,
      aliases: [],
      categories,
    });

    expect(reconciled.categoryId).toBe('cat_family');
    expect(reconciled.categoryName).toBe('Family');
    expect(reconciled.paymentSourceId).toBe('card_4521');
    expect(reconciled.paymentSourceName).toBe('HDFC Regalia');
  });

  it('extracts merchant from ICICI RuPay Credit Card UPI narration and strips To dispute boilerplate', () => {
    const rupaySources: PaymentSource[] = [
      ...buildBuiltInPaymentSources(),
      {
        id: 'icici_rupay_9012',
        friendlyName: 'ICICI RuPay',
        institutionName: 'ICICI Bank',
        sourceType: 'credit_card',
        lastFourDigits: '9012',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const parsed = parseFinancialSms({
      body: 'ICICI Bank Credit Card XX9012 debited for INR 315.00 on 05-Dec-26 for UPI-112233445566-ACMECAFE. To dispute call 18001080/SMS BLOCK 9012 to 9215676766',
      receivedAtIso: '2026-12-05T04:00:00.000Z',
      paymentSources: rupaySources,
      aliases: [],
      categories,
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.amountPaise).toBe(31500);
    expect(parsed?.paymentSourceId).toBe('icici_rupay_9012');
    expect(parsed?.rawCounterparty).toBe('ACMECAFE');
    expect(parsed?.merchant).toBe('ACMECAFE');
  });

  it('parses multi-line HDFC RuPay Credit Card UPI Txn SMS with VPA merchant and DD-MM date', () => {
    const hdfcRupayBody = [
      'Txn Rs.349.00',
      'On HDFC Bank Card 4521',
      'At *.rzp@rx ',
      'by UPI 112233445566',
      'On 30-11',
      'Not You?',
      'Call 18002586161/SMS BLOCK CC 4521 to 7308080808',
    ].join('\n');

    const parsed = parseFinancialSms({
      body: hdfcRupayBody,
      receivedAtIso: '2026-12-01T06:30:00.000Z',
      paymentSources: customSources,
      aliases: [],
      categories,
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.amountPaise).toBe(34900);
    expect(parsed?.type).toBe('expense');
    expect(parsed?.paymentSourceId).toBe('card_4521');
    expect(parsed?.cardLastFour).toBe('4521');
    expect(parsed?.transactionDate).toBe('2026-11-30');
    expect(parsed?.rawCounterparty).toBe('rzp@rx');
    expect(parsed?.merchant).toBe('rzp@rx');
  });
});
