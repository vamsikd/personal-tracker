import { Banknote, CalendarClock, CreditCard, Landmark, Wallet } from 'lucide-react-native';
import React from 'react';
import { Text as RNText, View } from 'react-native';

import { useTheme } from '@/core/theme';

import type { PaymentSourceType } from '../domain';

interface BankVisual {
  label: string;
  bg: string;
  fg: string;
  accent?: string;
}

export const SUPPORTED_BANKS = [
  { value: 'HDFC Bank', label: 'HDFC' },
  { value: 'ICICI Bank', label: 'ICICI' },
  { value: 'IDBI Bank', label: 'IDBI' },
  { value: 'IndusInd Bank', label: 'IndusInd' },
  { value: 'SBI', label: 'SBI' },
] as const;

const BANK_BRAND_RULES: readonly { pattern: RegExp; visual: BankVisual }[] = [
  {
    pattern: /\bhdfc\b/i,
    visual: { label: 'HDFC', bg: '#004C8F', fg: '#FFFFFF', accent: '#ED232A' },
  },
  {
    pattern: /\bicici\b/i,
    visual: { label: 'ICICI', bg: '#B02A30', fg: '#FFFFFF', accent: '#F37E20' },
  },
  {
    pattern: /\bsbi\b|\bstate\s+bank\b/i,
    visual: { label: 'SBI', bg: '#1D4ED8', fg: '#FFFFFF', accent: '#38BDF8' },
  },
  {
    pattern: /\bidbi\b/i,
    visual: { label: 'IDBI', bg: '#007B47', fg: '#FFFFFF', accent: '#F37E20' },
  },
  {
    pattern: /\baxis\b/i,
    visual: { label: 'AXIS', bg: '#97144D', fg: '#FFFFFF' },
  },
  {
    pattern: /\bkotak\b/i,
    visual: { label: 'KOTAK', bg: '#DC2626', fg: '#FFFFFF', accent: '#003874' },
  },
  {
    pattern: /\bidfc\b/i,
    visual: { label: 'IDFC', bg: '#9C1D26', fg: '#FFFFFF' },
  },
  {
    pattern: /\bamex\b|\bamerican\s+express\b/i,
    visual: { label: 'AMEX', bg: '#006FCF', fg: '#FFFFFF' },
  },
  {
    pattern: /\bindusind\b/i,
    visual: { label: 'INDUS', bg: '#8B1C31', fg: '#FFFFFF', accent: '#E5A93C' },
  },
  {
    pattern: /\byes\s*bank\b/i,
    visual: { label: 'YES', bg: '#0033A0', fg: '#FFFFFF', accent: '#EF4444' },
  },
];

function detectBankVisual(name: string, institutionName?: string | null): BankVisual | null {
  const haystack = `${institutionName ?? ''} ${name}`.trim();
  if (!haystack) {
    return null;
  }
  for (const rule of BANK_BRAND_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.visual;
    }
  }
  return null;
}

export interface BankBadgeProps {
  name: string;
  institutionName?: string | null;
  sourceType?: PaymentSourceType;
  size?: 'sm' | 'md';
}

/**
 * Brand-palette monogram badge for major Indian banks (HDFC, ICICI, SBI, Axis, Kotak, etc.)
 * with clean icon fallbacks for built-in methods (Cash, Planned, Other) and generic cards/accounts.
 */
export function BankBadge({ name, institutionName, sourceType, size = 'md' }: BankBadgeProps) {
  const { palette } = useTheme();
  const boxSize = size === 'sm' ? 32 : 36;
  const radius = size === 'sm' ? 10 : 11;
  const iconSize = size === 'sm' ? 15 : 17;

  const brand = detectBankVisual(name, institutionName);
  if (brand) {
    const fontSize = brand.label.length >= 5 ? 8 : brand.label.length === 4 ? 9 : 10;
    return (
      <View
        style={{
          width: boxSize,
          height: boxSize,
          borderRadius: radius,
          backgroundColor: brand.bg,
        }}
        className="items-center justify-center overflow-hidden"
      >
        {brand.accent ? (
          <View
            style={{ backgroundColor: brand.accent }}
            className="absolute bottom-0 left-0 right-0 h-[3px]"
          />
        ) : null}
        <RNText
          numberOfLines={1}
          style={{ color: brand.fg, fontSize, letterSpacing: 0.3 }}
          className="font-bold"
        >
          {brand.label}
        </RNText>
      </View>
    );
  }

  return (
    <View
      style={{
        width: boxSize,
        height: boxSize,
        borderRadius: radius,
        backgroundColor: palette.primarySoft,
      }}
      className="items-center justify-center"
    >
      {sourceType === 'cash' ? (
        <Banknote size={iconSize} color={palette.primary} />
      ) : sourceType === 'planned' ? (
        <CalendarClock size={iconSize} color={palette.primary} />
      ) : sourceType === 'credit_card' ? (
        <CreditCard size={iconSize} color={palette.primary} />
      ) : sourceType === 'bank_account' || sourceType === 'debit_card' ? (
        <Landmark size={iconSize} color={palette.primary} />
      ) : (
        <Wallet size={iconSize} color={palette.primary} />
      )}
    </View>
  );
}
