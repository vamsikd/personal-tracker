import { z } from 'zod';

import type { BaseEntity } from '@/core/domain';

export const EXPENSE_SCHEMA_VERSION = 1;

export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const LAST_FOUR_REGEX = /^\d{4}$/;
export const MAX_SNAPSHOT_MAP_ENTRIES = 200;
export const MAX_BUCKET_LINKED_CATEGORIES = 50;

export const ALLOCATION_BUCKET_KINDS = ['category', 'investment', 'standalone'] as const;
export type AllocationBucketKind = (typeof ALLOCATION_BUCKET_KINDS)[number];

export const ALLOCATION_MONTH_END_POLICIES = ['rollover', 'sweep_to_buffer'] as const;
export type AllocationMonthEndPolicy = (typeof ALLOCATION_MONTH_END_POLICIES)[number];

export const ALLOCATION_ENTRY_KINDS = [
  'transfer_out',
  'transfer_in',
  'adjustment',
  'monthly_closing',
  'closing_sweep_out',
  'closing_sweep_in',
  'savings_sweep',
] as const;
export type AllocationEntryKind = (typeof ALLOCATION_ENTRY_KINDS)[number];

export const PAIRED_ALLOCATION_ENTRY_KINDS: readonly AllocationEntryKind[] = [
  'transfer_out',
  'transfer_in',
  'closing_sweep_out',
  'closing_sweep_in',
];

export const SYSTEM_ALLOCATION_ENTRY_KINDS: readonly AllocationEntryKind[] = [
  'monthly_closing',
  'closing_sweep_out',
  'closing_sweep_in',
  'savings_sweep',
];

export const TRANSACTION_TYPES = [
  'expense',
  'income',
  'investment',
  'transfer',
  'refund',
  'advance',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/** Backwards-compatible alias for `TRANSACTION_TYPES`. */
export const EXPENSE_TYPES = TRANSACTION_TYPES;
/** Backwards-compatible alias for `TransactionType`. */
export type ExpenseType = TransactionType;

export const ADVANCE_DIRECTIONS = ['given', 'received'] as const;
export type AdvanceDirection = (typeof ADVANCE_DIRECTIONS)[number];

export const RECEIVABLE_STATUSES = ['pending', 'partial', 'settled'] as const;
export type ReceivableStatus = (typeof RECEIVABLE_STATUSES)[number];

export const TRANSFER_DIRECTIONS = ['in', 'out'] as const;
export type TransferDirection = (typeof TRANSFER_DIRECTIONS)[number];

export const INVESTMENT_DIRECTIONS = ['out', 'in'] as const;
export type InvestmentDirection = (typeof INVESTMENT_DIRECTIONS)[number];

export const PAYMENT_SOURCE_TYPES = [
  'credit_card',
  'debit_card',
  'bank_account',
  'upi',
  'cash',
  'other',
] as const;
export type PaymentSourceType = (typeof PAYMENT_SOURCE_TYPES)[number];

export const ENTRY_METHODS = ['manual', 'sms_auto', 'sms_paste'] as const;
export type EntryMethod = (typeof ENTRY_METHODS)[number];

export const CATEGORY_KINDS = ['expense', 'income', 'investment', 'transfer', 'advance'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const CATEGORY_ICON_KEYS = [
  'shopping-cart',
  'utensils',
  'shopping-bag',
  'car',
  'zap',
  'heart-pulse',
  'home',
  'graduation-cap',
  'film',
  'plane',
  'sparkles',
  'arrow-left-right',
  'tag',
  'briefcase',
  'landmark',
  'trending-up',
  'building-2',
  'rotate-ccw',
  'wallet',
  'fuel',
  'smartphone',
  'gift',
  'credit-card',
  'users',
  'shirt',
  'wrench',
  'heart-handshake',
  'shield-plus',
  'repeat',
] as const;
export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export const CATEGORY_COLOR_TOKENS = [
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
  'cyan',
  'orange',
  'teal',
  'indigo',
  'slate',
] as const;
export type CategoryColorToken = (typeof CATEGORY_COLOR_TOKENS)[number];

export const SMS_SCAN_MODES = ['off', 'manual', 'on_open', 'instant'] as const;
export type SmsScanMode = (typeof SMS_SCAN_MODES)[number];

export const DISMISSED_SMS_MAX_HASHES = 500;

export interface ReceivableDetails {
  counterpartyName: string;
  expectedAmountPaise: number;
  receivedAmountPaise: number;
  writtenOffAmountPaise: number;
  status: ReceivableStatus;
  /** UTC ISO timestamp when remaining balance was written off (anchors loss to that month). */
  writtenOffAt?: string | null;
  /** Auth UID of the member who performed the write-off. */
  writtenOffByUid?: string | null;
}

export interface BaseTransaction extends BaseEntity {
  amountPaise: number;
  categoryId: string;
  categoryName: string;
  /** Optional subcategory label selected from `ExpenseCategory.subcategories`. */
  subcategory?: string | null;
  merchant: string | null;
  notes: string | null;
  /** Optional freeform memo kept separate from `notes` (merchant shorthand / alias learning). */
  description?: string | null;
  transactionDate: string; // YYYY-MM-DD local calendar date
  /** Optional ISO 8601 UTC timestamp of when the transaction actually occurred (e.g. SMS receivedAt). */
  transactionAt?: string | null;
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
  cardLastFour: string | null;
  entryMethod: EntryMethod;
  smsMessageHash: string | null;
}

export interface ExpenseTransaction extends BaseTransaction {
  type: 'expense';
  receivable?: ReceivableDetails | null;
}

export interface IncomeTransaction extends BaseTransaction {
  type: 'income';
}

export interface InvestmentTransaction extends BaseTransaction {
  type: 'investment';
  /** Cash-flow direction for `investment` entries (`'out'` = Sent/Invested debit, `'in'` = Received/Redeemed credit). */
  investmentDirection?: InvestmentDirection | null;
}

export interface TransferTransaction extends BaseTransaction {
  type: 'transfer';
  /** Optional cash-flow direction for `transfer` entries (`'in'` = incoming credit, `'out'` = outgoing debit). */
  transferDirection?: TransferDirection | null;
}

export interface RefundTransaction extends BaseTransaction {
  type: 'refund';
  linkedTransactionId?: string | null;
}

export interface AdvanceTransaction extends BaseTransaction {
  type: 'advance';
  advanceDirection: AdvanceDirection;
  receivable?: ReceivableDetails | null;
  linkedTransactionId?: string | null;
}

export type Transaction =
  | ExpenseTransaction
  | IncomeTransaction
  | InvestmentTransaction
  | TransferTransaction
  | RefundTransaction
  | AdvanceTransaction;

/** Backwards-compatible alias for `Transaction`. */
export type Expense = Transaction;

export function getTransactionTransferDirection(tx: Transaction): TransferDirection | null {
  return tx.type === 'transfer' ? (tx.transferDirection ?? null) : null;
}

export function getTransactionInvestmentDirection(tx: Transaction): InvestmentDirection | null {
  return tx.type === 'investment' ? (tx.investmentDirection ?? 'out') : null;
}

export function getTransactionAdvanceDirection(tx: Transaction): AdvanceDirection | null {
  return tx.type === 'advance' ? tx.advanceDirection : null;
}

export interface BuildTransactionInput extends BaseTransaction {
  type: TransactionType;
  investmentDirection?: InvestmentDirection | null;
  transferDirection?: TransferDirection | null;
  advanceDirection?: AdvanceDirection | null;
  receivable?: ReceivableDetails | null;
  linkedTransactionId?: string | null;
}

export function buildTransaction(input: BuildTransactionInput): Transaction {
  const base: BaseTransaction = {
    id: input.id,
    createdByUid: input.createdByUid,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    deletedAt: input.deletedAt,
    schemaVersion: input.schemaVersion,
    amountPaise: input.amountPaise,
    categoryId: input.categoryId,
    categoryName: input.categoryName,
    ...(input.subcategory !== undefined ? { subcategory: input.subcategory } : {}),
    merchant: input.merchant,
    notes: input.notes,
    ...(input.description !== undefined ? { description: input.description } : {}),
    transactionDate: input.transactionDate,
    ...(input.transactionAt !== undefined ? { transactionAt: input.transactionAt } : {}),
    paymentSourceId: input.paymentSourceId,
    paymentSourceName: input.paymentSourceName,
    sourceType: input.sourceType,
    cardLastFour: input.cardLastFour,
    entryMethod: input.entryMethod,
    smsMessageHash: input.smsMessageHash,
  };

  switch (input.type) {
    case 'expense':
      return {
        ...base,
        type: 'expense',
        ...(input.receivable !== undefined ? { receivable: input.receivable } : {}),
      };
    case 'income':
      return { ...base, type: 'income' };
    case 'investment':
      return {
        ...base,
        type: 'investment',
        ...(input.investmentDirection !== undefined
          ? { investmentDirection: input.investmentDirection }
          : {}),
      };
    case 'transfer':
      return {
        ...base,
        type: 'transfer',
        ...(input.transferDirection !== undefined
          ? { transferDirection: input.transferDirection }
          : {}),
      };
    case 'refund':
      return {
        ...base,
        type: 'refund',
        ...(input.linkedTransactionId !== undefined
          ? { linkedTransactionId: input.linkedTransactionId }
          : {}),
      };
    case 'advance':
      return {
        ...base,
        type: 'advance',
        advanceDirection: input.advanceDirection ?? 'given',
        ...(input.receivable !== undefined ? { receivable: input.receivable } : {}),
        ...(input.linkedTransactionId !== undefined
          ? { linkedTransactionId: input.linkedTransactionId }
          : {}),
      };
  }
}

export interface ExpenseCategory extends BaseEntity {
  name: string;
  kind: CategoryKind;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  isActive: boolean;
  isDefault?: boolean;
  /** Optional list of subcategory labels (shows a Subcategory picker when non-empty). */
  subcategories?: string[];
}

export interface PaymentSource extends BaseEntity {
  friendlyName: string;
  institutionName: string | null;
  sourceType: PaymentSourceType;
  lastFourDigits: string | null;
  /** Optional extra comma-separated SMS/UPI match patterns (e.g., ["XX130", "5130", "okicici"]). */
  smsMatchPatterns?: string[];
  /** Optional positive integer paise credit limit (valid only for `credit_card` sources). */
  creditLimitPaise?: number | null;
  isActive: boolean;
  isBuiltIn?: boolean;
}

export interface AllocationBucket extends BaseEntity {
  name: string;
  kind: AllocationBucketKind;
  linkedCategoryId: string | null;
  linkedCategoryIds?: string[];
  includesInvestments?: boolean;
  defaultMonthlyAllocationPaise: number | null;
  monthEndPolicy?: AllocationMonthEndPolicy;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  isActive: boolean;
  sortOrder: number;
}

export function getAllocationBucketMonthEndPolicy(
  bucket: Pick<AllocationBucket, 'kind' | 'monthEndPolicy'>,
): AllocationMonthEndPolicy {
  if (bucket.kind === 'standalone') {
    return 'rollover';
  }
  return bucket.monthEndPolicy ?? 'rollover';
}

export interface AllocationEntry extends BaseEntity {
  bucketId: string;
  monthKey: string; // YYYY-MM accounting month
  entryDate: string; // YYYY-MM-DD local calendar date (must match monthKey)
  entryAt?: string | null; // Optional ISO timestamp for exact ordering & time display
  entryKind: AllocationEntryKind;
  /** Non-zero integer paise representing the exact signed delta applied to `bucketId`. */
  amountPaise: number;
  transferGroupId: string | null;
  counterpartyBucketId: string | null;
  counterpartyBucketName: string | null;
  note: string | null;
  description?: string | null; // Optional multiline context/memo
}

export function isPairedAllocationEntryKind(kind: AllocationEntryKind): boolean {
  return PAIRED_ALLOCATION_ENTRY_KINDS.includes(kind);
}

export function isSystemAllocationEntryKind(kind: AllocationEntryKind): boolean {
  return SYSTEM_ALLOCATION_ENTRY_KINDS.includes(kind);
}

export function buildMonthlyClosingEntryId(monthKey: string, bucketId: string): string {
  return `sys_close_${monthKey}_${bucketId}`;
}

export function buildClosingSweepGroupId(monthKey: string, bucketId: string): string {
  return `sys_sweep_${monthKey}_${bucketId}`;
}

export function buildClosingSweepOutEntryId(monthKey: string, bucketId: string): string {
  return `sys_sweep_out_${monthKey}_${bucketId}`;
}

export function buildClosingSweepInEntryId(monthKey: string, bucketId: string): string {
  return `sys_sweep_in_${monthKey}_${bucketId}`;
}

export function buildSavingsSweepEntryId(monthKey: string): string {
  return `sys_savings_${monthKey}`;
}

export function getAllocationBucketCategoryIds(
  bucket: Pick<AllocationBucket, 'kind' | 'linkedCategoryId' | 'linkedCategoryIds'>,
): string[] {
  if (bucket.linkedCategoryIds && bucket.linkedCategoryIds.length > 0) {
    return Array.from(new Set(bucket.linkedCategoryIds));
  }
  if (bucket.kind === 'category' && bucket.linkedCategoryId) {
    return [bucket.linkedCategoryId];
  }
  return [];
}

export function bucketIncludesInvestments(
  bucket: Pick<AllocationBucket, 'kind' | 'includesInvestments'>,
): boolean {
  return bucket.kind === 'investment' || bucket.includesInvestments === true;
}

export interface MonthlyBalanceSnapshot extends BaseEntity {
  monthKey: string; // YYYY-MM (must equal `id`)
  accountOpeningsPaise: Record<string, number>;
  allocationOpeningsPaise: Record<string, number>;
  allocationContributionOverridesPaise: Record<string, number>;
  allocationAdjustmentsPaise: Record<string, number>;
  closedAt: string | null;
  closedByUid: string | null;
}

export interface MerchantAlias extends BaseEntity {
  alias: string;
  normalizedAlias: string;
  merchantName: string;
  categoryId: string;
  usageCount: number;
}

export interface BudgetConfig extends BaseEntity {
  monthlyLimitPaise: number | null;
  monthlyInvestmentTargetPaise?: number | null;
  warningThresholdPct: number;
  categoryLimits: Record<string, number>;
}

/**
 * Pending parsed bank SMS draft stored in `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` (ADR-0006).
 * Mirrors `Expense` 1:1 so approving atomically moves it into `expenses` and hard-deletes the draft.
 */
export interface SmsDraft extends BaseEntity {
  amountPaise: number;
  type: ExpenseType;
  categoryId: string | null;
  categoryName: string | null;
  subcategory?: string | null;
  merchant: string | null;
  notes: string | null;
  description?: string | null;
  transactionDate: string; // YYYY-MM-DD local calendar date
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
  cardLastFour: string | null;
  entryMethod: 'sms_auto';
  smsMessageHash: string; // deterministic doc ID (`id === smsMessageHash`)
  sourceSms: string | null; // original bank SMS text (max 600 chars)
  // Review-only metadata
  sender: string;
  receivedAt: string; // ISO timestamp for display time & 24h transfer pairing
  rawCounterparty: string | null;
  accountSuffix: string | null;
  investmentDirection?: InvestmentDirection | null;
  transferDirection?: TransferDirection | null;
  transferDirectionLabel: string | null;
  /** True once a user manually edits category or payment source inline so rescans preserve their choice. */
  manuallyEdited?: boolean;
}

/**
 * Bounded ring buffer of dismissed SMS hashes stored at `users/{spaceOwnerUid}/expenseConfig/dismissedSms`
 * so hard-deleted drafts are never re-imported on subsequent 7-day inbox scans across devices.
 */
export interface DismissedSmsConfig extends BaseEntity {
  hashes: string[];
}

export interface MerchantSuggestion {
  merchantName: string;
  categoryId: string;
  categoryName: string;
  source: 'user_alias' | 'builtin_merchant' | 'keyword';
  matchedAlias?: string;
}

export interface ParsedSmsTransaction {
  amountPaise: number;
  type: ExpenseType;
  merchant: string | null;
  rawCounterparty: string | null;
  cardLastFour: string | null;
  accountSuffix: string | null;
  transactionDate: string;
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string | null;
  suggestedMerchantName: string | null;
  /** Cash-flow direction (`'out'` | `'in'`) for investment SMS entries. */
  investmentDirection?: InvestmentDirection | null;
  /** Cash-flow direction (`'in'` | `'out'`) for transfer SMS entries. */
  transferDirection?: TransferDirection | null;
  /** Optional `From → To` direction label when a single SMS names both source and destination accounts. */
  transferDirectionLabel?: string | null;
  normalizedSms: string;
}

const baseEntitySchema = z.object({
  id: z.string().min(1),
  createdByUid: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
  schemaVersion: z.number().int().min(1),
});

export const receivableDetailsSchema = z
  .object({
    counterpartyName: z.string().trim().min(1, 'Counterparty name is required').max(80),
    expectedAmountPaise: z.number().int().positive('Expected amount must be greater than ₹0'),
    receivedAmountPaise: z.number().int().min(0),
    writtenOffAmountPaise: z.number().int().min(0),
    status: z.enum(RECEIVABLE_STATUSES),
    writtenOffAt: z.string().trim().min(10).max(40).nullable().optional(),
    writtenOffByUid: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.receivedAmountPaise + val.writtenOffAmountPaise > val.expectedAmountPaise) {
      ctx.addIssue({
        code: 'custom',
        message: 'Received and written-off amounts cannot exceed expected amount.',
        path: ['receivedAmountPaise'],
      });
    }
    if (val.writtenOffAmountPaise > 0) {
      if (!val.writtenOffAt || val.writtenOffAt.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'writtenOffAt is required when writing off a receivable.',
          path: ['writtenOffAt'],
        });
      }
      if (!val.writtenOffByUid || val.writtenOffByUid.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'writtenOffByUid is required when writing off a receivable.',
          path: ['writtenOffByUid'],
        });
      }
    }
  });

export const baseTransactionSchema = baseEntitySchema.extend({
  amountPaise: z.number().int().positive('Amount must be greater than ₹0'),
  categoryId: z.string().trim().min(1, 'Select a category').max(64),
  categoryName: z.string().trim().min(1).max(50),
  subcategory: z.string().trim().max(40).nullable().optional(),
  merchant: z.string().trim().max(80).nullable(),
  notes: z.string().trim().max(240).nullable(),
  description: z.string().trim().max(240).nullable().optional(),
  transactionDate: z.string().regex(DATE_ONLY_REGEX, 'Date must be YYYY-MM-DD'),
  transactionAt: z.string().trim().min(10).max(40).nullable().optional(),
  paymentSourceId: z.string().trim().min(1).max(64).nullable(),
  paymentSourceName: z.string().trim().min(1).max(60),
  sourceType: z.enum(PAYMENT_SOURCE_TYPES),
  cardLastFour: z
    .string()
    .regex(LAST_FOUR_REGEX, 'Last 4 digits must be exactly 4 numbers')
    .nullable(),
  entryMethod: z.enum(ENTRY_METHODS),
  smsMessageHash: z.string().trim().min(16).max(128).nullable(),
});

export const transactionSchema = z
  .discriminatedUnion('type', [
    baseTransactionSchema.extend({
      type: z.literal('expense'),
      receivable: receivableDetailsSchema.nullable().optional(),
    }),
    baseTransactionSchema.extend({
      type: z.literal('income'),
    }),
    baseTransactionSchema.extend({
      type: z.literal('investment'),
      investmentDirection: z.enum(INVESTMENT_DIRECTIONS).nullable().optional(),
    }),
    baseTransactionSchema.extend({
      type: z.literal('transfer'),
      transferDirection: z.enum(TRANSFER_DIRECTIONS).nullable().optional(),
    }),
    baseTransactionSchema.extend({
      type: z.literal('refund'),
      linkedTransactionId: z.string().trim().min(1).max(64).nullable().optional(),
    }),
    baseTransactionSchema.extend({
      type: z.literal('advance'),
      advanceDirection: z.enum(ADVANCE_DIRECTIONS),
      receivable: receivableDetailsSchema.nullable().optional(),
      linkedTransactionId: z.string().trim().min(1).max(64).nullable().optional(),
    }),
  ])
  .superRefine((val, ctx) => {
    if (val.type === 'expense' && val.receivable) {
      if (val.receivable.expectedAmountPaise >= val.amountPaise) {
        ctx.addIssue({
          code: 'custom',
          message: 'Expected receivable amount must be less than total shared expense amount.',
          path: ['receivable', 'expectedAmountPaise'],
        });
      }
    }
    if (val.type === 'advance' && val.advanceDirection === 'given' && val.receivable) {
      if (val.receivable.expectedAmountPaise !== val.amountPaise) {
        ctx.addIssue({
          code: 'custom',
          message: 'Advance Given expected amount must equal transaction amount.',
          path: ['receivable', 'expectedAmountPaise'],
        });
      }
    }
  });

/** Backwards-compatible alias for `transactionSchema`. */
export const expenseSchema = transactionSchema;

export const expenseCategorySchema = baseEntitySchema.extend({
  name: z.string().trim().min(1, 'Category name is required').max(40),
  kind: z.enum(CATEGORY_KINDS),
  icon: z.enum(CATEGORY_ICON_KEYS),
  colorToken: z.enum(CATEGORY_COLOR_TOKENS),
  isActive: z.boolean(),
  isDefault: z.boolean().optional(),
  subcategories: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
});

export const paymentSourceSchema = baseEntitySchema
  .extend({
    friendlyName: z.string().trim().min(1, 'Name is required').max(50),
    institutionName: z.string().trim().max(50).nullable(),
    sourceType: z.enum(PAYMENT_SOURCE_TYPES),
    lastFourDigits: z
      .string()
      .regex(LAST_FOUR_REGEX, 'Last 4 digits must be 4 numbers')
      .nullable(),
    smsMatchPatterns: z
      .array(z.string().trim().min(2).max(30))
      .max(10)
      .optional(),
    creditLimitPaise: z
      .number()
      .int('Credit limit must be an integer paise amount')
      .positive('Credit limit must be greater than ₹0')
      .nullable()
      .optional(),
    isActive: z.boolean(),
    isBuiltIn: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.creditLimitPaise != null && val.sourceType !== 'credit_card') {
      ctx.addIssue({
        code: 'custom',
        message: 'Credit limit is only valid for credit cards.',
        path: ['creditLimitPaise'],
      });
    }
  });

export const allocationBucketSchema = baseEntitySchema
  .extend({
    name: z.string().trim().min(1, 'Bucket name is required').max(40),
    kind: z.enum(ALLOCATION_BUCKET_KINDS),
    linkedCategoryId: z.string().trim().min(1).max(64).nullable(),
    linkedCategoryIds: z
      .array(z.string().trim().min(1).max(64))
      .max(MAX_BUCKET_LINKED_CATEGORIES)
      .optional(),
    includesInvestments: z.boolean().optional(),
    defaultMonthlyAllocationPaise: z
      .number()
      .int('Default allocation must be an integer paise amount')
      .min(0, 'Default allocation cannot be negative')
      .nullable(),
    monthEndPolicy: z.enum(ALLOCATION_MONTH_END_POLICIES).optional(),
    icon: z.enum(CATEGORY_ICON_KEYS),
    colorToken: z.enum(CATEGORY_COLOR_TOKENS),
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0),
  })
  .superRefine((val, ctx) => {
    if (
      val.linkedCategoryIds &&
      new Set(val.linkedCategoryIds).size !== val.linkedCategoryIds.length
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Linked category IDs must be unique.',
        path: ['linkedCategoryIds'],
      });
    }
    if (val.kind === 'category') {
      if (!val.linkedCategoryId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Category-linked buckets must specify a linkedCategoryId.',
          path: ['linkedCategoryId'],
        });
      }
      if (val.linkedCategoryIds !== undefined) {
        if (val.linkedCategoryIds.length === 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'Category-linked buckets must include at least one category ID.',
            path: ['linkedCategoryIds'],
          });
        } else if (val.linkedCategoryIds[0] !== val.linkedCategoryId) {
          ctx.addIssue({
            code: 'custom',
            message: 'First linkedCategoryIds entry must match linkedCategoryId.',
            path: ['linkedCategoryIds'],
          });
        }
      }
    }
    if (val.kind !== 'category') {
      if (val.linkedCategoryId !== null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Only category-linked buckets may specify a linkedCategoryId.',
          path: ['linkedCategoryId'],
        });
      }
      if (val.linkedCategoryIds !== undefined && val.linkedCategoryIds.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Only category-linked buckets may specify linkedCategoryIds.',
          path: ['linkedCategoryIds'],
        });
      }
    }
    if (val.kind === 'standalone' && val.includesInvestments === true) {
      ctx.addIssue({
        code: 'custom',
        message: 'Standalone buckets cannot include investments.',
        path: ['includesInvestments'],
      });
    }
    if (val.kind === 'standalone' && val.monthEndPolicy === 'sweep_to_buffer') {
      ctx.addIssue({
        code: 'custom',
        message: 'Standalone buckets must use the rollover month-end policy.',
        path: ['monthEndPolicy'],
      });
    }
  });

export const allocationEntrySchema = baseEntitySchema
  .extend({
    bucketId: z.string().trim().min(1, 'Bucket ID is required').max(64),
    monthKey: z.string().regex(MONTH_KEY_REGEX, 'Month key must be YYYY-MM'),
    entryDate: z.string().regex(DATE_ONLY_REGEX, 'Entry date must be YYYY-MM-DD'),
    entryAt: z.string().min(10).max(40).nullable().optional(),
    entryKind: z.enum(ALLOCATION_ENTRY_KINDS),
    amountPaise: z
      .number()
      .int('Amount must be an integer paise value')
      .refine((v) => v !== 0, 'Amount must be non-zero.'),
    transferGroupId: z.string().trim().min(1).max(128).nullable(),
    counterpartyBucketId: z.string().trim().min(1).max(64).nullable(),
    counterpartyBucketName: z.string().trim().min(1).max(40).nullable(),
    note: z.string().trim().max(240).nullable(),
    description: z.string().trim().max(240).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.entryDate.slice(0, 7) !== val.monthKey) {
      ctx.addIssue({
        code: 'custom',
        message: 'entryDate must belong to monthKey.',
        path: ['entryDate'],
      });
    }
    if (val.entryKind === 'transfer_out' && val.amountPaise >= 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'transfer_out amountPaise must be negative.',
        path: ['amountPaise'],
      });
    }
    if (val.entryKind === 'transfer_in' && val.amountPaise <= 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'transfer_in amountPaise must be positive.',
        path: ['amountPaise'],
      });
    }
    const isPaired = isPairedAllocationEntryKind(val.entryKind);
    if (isPaired) {
      if (!val.transferGroupId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Paired allocation entries require transferGroupId.',
          path: ['transferGroupId'],
        });
      }
      if (!val.counterpartyBucketId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Paired allocation entries require counterpartyBucketId.',
          path: ['counterpartyBucketId'],
        });
      } else if (val.counterpartyBucketId === val.bucketId) {
        ctx.addIssue({
          code: 'custom',
          message: 'counterpartyBucketId must differ from bucketId.',
          path: ['counterpartyBucketId'],
        });
      }
    } else {
      if (val.transferGroupId !== null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Non-paired allocation entries cannot specify transferGroupId.',
          path: ['transferGroupId'],
        });
      }
      if (val.counterpartyBucketId !== null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Non-paired allocation entries cannot specify counterpartyBucketId.',
          path: ['counterpartyBucketId'],
        });
      }
      if (val.counterpartyBucketName !== null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Non-paired allocation entries cannot specify counterpartyBucketName.',
          path: ['counterpartyBucketName'],
        });
      }
    }
  });

const snapshotMapKeySchema = z
  .string()
  .min(1)
  .max(64)
  .refine((k) => k.trim() === k, 'Map keys cannot have leading or trailing whitespace');

const signedPaiseMapSchema = z
  .record(snapshotMapKeySchema, z.number().int('Snapshot amount must be an integer paise value'))
  .refine(
    (map) => Object.keys(map).length <= MAX_SNAPSHOT_MAP_ENTRIES,
    `Snapshot map cannot exceed ${MAX_SNAPSHOT_MAP_ENTRIES} entries.`,
  );

const nonNegativePaiseMapSchema = z
  .record(
    snapshotMapKeySchema,
    z
      .number()
      .int('Contribution override must be an integer paise value')
      .min(0, 'Contribution override cannot be negative'),
  )
  .refine(
    (map) => Object.keys(map).length <= MAX_SNAPSHOT_MAP_ENTRIES,
    `Snapshot map cannot exceed ${MAX_SNAPSHOT_MAP_ENTRIES} entries.`,
  );

export const monthlyBalanceSnapshotSchema = baseEntitySchema
  .extend({
    monthKey: z.string().regex(MONTH_KEY_REGEX, 'Month key must be YYYY-MM'),
    accountOpeningsPaise: signedPaiseMapSchema,
    allocationOpeningsPaise: signedPaiseMapSchema,
    allocationContributionOverridesPaise: nonNegativePaiseMapSchema,
    allocationAdjustmentsPaise: signedPaiseMapSchema,
    closedAt: z.string().trim().min(10).max(40).nullable(),
    closedByUid: z.string().trim().min(1).max(128).nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.id !== val.monthKey) {
      ctx.addIssue({
        code: 'custom',
        message: 'Snapshot id must match monthKey.',
        path: ['monthKey'],
      });
    }
    if ((val.closedAt === null) !== (val.closedByUid === null)) {
      ctx.addIssue({
        code: 'custom',
        message: 'closedAt and closedByUid must both be set or both be null.',
        path: [val.closedAt === null ? 'closedAt' : 'closedByUid'],
      });
    }
  });

export const merchantAliasSchema = baseEntitySchema.extend({
  alias: z.string().trim().min(1, 'Alias is required').max(50),
  normalizedAlias: z.string().trim().min(1).max(50),
  merchantName: z.string().trim().min(1, 'Merchant name is required').max(60),
  categoryId: z.string().trim().min(1).max(64),
  usageCount: z.number().int().min(1),
});

export const budgetConfigSchema = baseEntitySchema.extend({
  monthlyLimitPaise: z.number().int().positive().nullable(),
  monthlyInvestmentTargetPaise: z.number().int().positive().nullable().optional(),
  warningThresholdPct: z.number().int().min(50).max(99),
  categoryLimits: z.record(z.string().min(1), z.number().int().positive()),
});

export const smsDraftSchema = baseEntitySchema.extend({
  amountPaise: z.number().int().positive('Amount must be greater than ₹0'),
  type: z.enum(EXPENSE_TYPES),
  categoryId: z.string().trim().min(1).max(64).nullable(),
  categoryName: z.string().trim().min(1).max(50).nullable(),
  subcategory: z.string().trim().max(40).nullable().optional(),
  merchant: z.string().trim().max(80).nullable(),
  notes: z.string().trim().max(240).nullable(),
  description: z.string().trim().max(240).nullable().optional(),
  transactionDate: z.string().regex(DATE_ONLY_REGEX, 'Date must be YYYY-MM-DD'),
  paymentSourceId: z.string().trim().min(1).max(64).nullable(),
  paymentSourceName: z.string().trim().min(1).max(60),
  sourceType: z.enum(PAYMENT_SOURCE_TYPES),
  cardLastFour: z
    .string()
    .regex(LAST_FOUR_REGEX, 'Last 4 digits must be exactly 4 numbers')
    .nullable(),
  entryMethod: z.literal('sms_auto'),
  smsMessageHash: z.string().trim().min(16).max(128),
  sourceSms: z.string().trim().max(600).nullable(),
  sender: z.string().trim().min(1).max(64),
  receivedAt: z.string().trim().min(10).max(40),
  rawCounterparty: z.string().trim().max(80).nullable(),
  accountSuffix: z
    .string()
    .regex(/^\d{3,4}$/, 'Account suffix must be 3 or 4 digits')
    .nullable(),
  investmentDirection: z.enum(INVESTMENT_DIRECTIONS).nullable().optional(),
  transferDirection: z.enum(TRANSFER_DIRECTIONS).nullable().optional(),
  transferDirectionLabel: z.string().trim().max(120).nullable(),
  manuallyEdited: z.boolean().optional(),
});

export const dismissedSmsConfigSchema = baseEntitySchema.extend({
  hashes: z.array(z.string().trim().min(16).max(128)).max(DISMISSED_SMS_MAX_HASHES),
});

export function normalizeAliasKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
}

export function normalizeMatchText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getNextMonthKey(monthKey: string): string {
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    throw new Error('Month key must be YYYY-MM.');
  }
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (month === 12) {
    return `${year + 1}-01`;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}
