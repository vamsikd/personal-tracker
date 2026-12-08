import { z } from 'zod';

import type { BaseEntity } from '@/core/domain';

export const EXPENSE_SCHEMA_VERSION = 1;

export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const LAST_FOUR_REGEX = /^\d{4}$/;

export const EXPENSE_TYPES = ['expense', 'income', 'transfer', 'refund'] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

export const TRANSFER_DIRECTIONS = ['in', 'out'] as const;
export type TransferDirection = (typeof TRANSFER_DIRECTIONS)[number];

export const PAYMENT_SOURCE_TYPES = [
  'credit_card',
  'debit_card',
  'bank_account',
  'upi',
  'cash',
  'planned',
  'other',
] as const;
export type PaymentSourceType = (typeof PAYMENT_SOURCE_TYPES)[number];

export const ENTRY_METHODS = ['manual', 'sms_auto', 'sms_paste'] as const;
export type EntryMethod = (typeof ENTRY_METHODS)[number];

export const CATEGORY_KINDS = ['expense', 'income', 'transfer'] as const;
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

export interface Expense extends BaseEntity {
  amountPaise: number;
  type: ExpenseType;
  categoryId: string;
  categoryName: string;
  merchant: string | null;
  notes: string | null;
  transactionDate: string; // YYYY-MM-DD local calendar date
  /** Optional ISO 8601 UTC timestamp of when the transaction actually occurred (e.g. SMS receivedAt). */
  transactionAt?: string | null;
  /** Optional cash-flow direction for `transfer` entries (`'in'` = incoming credit, `'out'` = outgoing debit). */
  transferDirection?: TransferDirection | null;
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
  cardLastFour: string | null;
  entryMethod: EntryMethod;
  smsMessageHash: string | null;
  /** Optional original bank SMS text (auto-populated for SMS-detected / pasted expenses). */
  sourceSms?: string | null;
}

export interface ExpenseCategory extends BaseEntity {
  name: string;
  kind: CategoryKind;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  isActive: boolean;
  isDefault?: boolean;
}

export interface PaymentSource extends BaseEntity {
  friendlyName: string;
  institutionName: string | null;
  sourceType: PaymentSourceType;
  lastFourDigits: string | null;
  /** Optional extra comma-separated SMS/UPI match patterns (e.g., ["XX130", "5130", "okicici"]). */
  smsMatchPatterns?: string[];
  isActive: boolean;
  isBuiltIn?: boolean;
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
  merchant: string | null;
  notes: string | null;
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

export const expenseSchema = baseEntitySchema.extend({
  amountPaise: z.number().int().positive('Amount must be greater than ₹0'),
  type: z.enum(EXPENSE_TYPES),
  categoryId: z.string().trim().min(1, 'Select a category').max(64),
  categoryName: z.string().trim().min(1).max(50),
  merchant: z.string().trim().max(80).nullable(),
  notes: z.string().trim().max(240).nullable(),
  transactionDate: z.string().regex(DATE_ONLY_REGEX, 'Date must be YYYY-MM-DD'),
  transactionAt: z.string().trim().min(10).max(40).nullable().optional(),
  transferDirection: z.enum(TRANSFER_DIRECTIONS).nullable().optional(),
  paymentSourceId: z.string().trim().min(1).max(64).nullable(),
  paymentSourceName: z.string().trim().min(1).max(60),
  sourceType: z.enum(PAYMENT_SOURCE_TYPES),
  cardLastFour: z
    .string()
    .regex(LAST_FOUR_REGEX, 'Last 4 digits must be exactly 4 numbers')
    .nullable(),
  entryMethod: z.enum(ENTRY_METHODS),
  smsMessageHash: z.string().trim().min(16).max(128).nullable(),
  sourceSms: z.string().trim().max(600).nullable().optional(),
});

export const expenseCategorySchema = baseEntitySchema.extend({
  name: z.string().trim().min(1, 'Category name is required').max(40),
  kind: z.enum(CATEGORY_KINDS),
  icon: z.enum(CATEGORY_ICON_KEYS),
  colorToken: z.enum(CATEGORY_COLOR_TOKENS),
  isActive: z.boolean(),
  isDefault: z.boolean().optional(),
});

export const paymentSourceSchema = baseEntitySchema.extend({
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
  isActive: z.boolean(),
  isBuiltIn: z.boolean().optional(),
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
  warningThresholdPct: z.number().int().min(50).max(99),
  categoryLimits: z.record(z.string().min(1), z.number().int().positive()),
});

export const smsDraftSchema = baseEntitySchema.extend({
  amountPaise: z.number().int().positive('Amount must be greater than ₹0'),
  type: z.enum(EXPENSE_TYPES),
  categoryId: z.string().trim().min(1).max(64).nullable(),
  categoryName: z.string().trim().min(1).max(50).nullable(),
  merchant: z.string().trim().max(80).nullable(),
  notes: z.string().trim().max(240).nullable(),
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
