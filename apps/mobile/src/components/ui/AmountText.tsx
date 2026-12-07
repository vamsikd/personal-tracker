import React from 'react';
import { Text as RNText } from 'react-native';

import { cn, splitFormattedPaise } from '@/core/utils';

export type AmountTextSize = 'sm' | 'md' | 'lg' | 'hero';
export type AmountTextTone = 'default' | 'expense' | 'income' | 'muted' | 'destructive';
export type AmountTextSign = 'auto' | 'plus' | 'minus' | 'none';

export interface AmountTextProps {
  paise: number;
  compact?: boolean;
  /** Round to whole rupees (no decimals) — use for consolidated/aggregated totals. */
  round?: boolean;
  /** Abbreviate large rupee totals in Indian K / L / Cr notation (`1.8K`, `1.2L`). */
  abbreviate?: boolean;
  size?: AmountTextSize;
  tone?: AmountTextTone;
  sign?: AmountTextSign;
  className?: string;
}

const SIZE_STYLES: Record<
  AmountTextSize,
  { digits: string; symbol: string; paise: string; tracking: number }
> = {
  sm: {
    digits: 'text-[13px] leading-5 font-semibold',
    symbol: 'text-[11px] font-medium',
    paise: 'text-[11px] font-medium',
    tracking: 0.25,
  },
  md: {
    digits: 'text-[15px] leading-6 font-semibold',
    symbol: 'text-[13px] font-medium',
    paise: 'text-[12px] font-medium',
    tracking: 0.3,
  },
  lg: {
    digits: 'text-[18px] leading-6 font-bold',
    symbol: 'text-[15px] font-medium',
    paise: 'text-[14px] font-medium',
    tracking: 0.25,
  },
  hero: {
    digits: 'text-[20px] leading-7 font-bold',
    symbol: 'text-[16px] font-medium',
    paise: 'text-[15px] font-medium',
    tracking: 0.2,
  },
};

const TONE_CLASSES: Record<AmountTextTone, { digits: string; sign: string; symbol: string }> = {
  default: {
    digits: 'text-foreground',
    sign: 'text-muted-foreground',
    symbol: 'text-muted-foreground',
  },
  expense: {
    digits: 'text-foreground',
    sign: 'text-destructive',
    symbol: 'text-muted-foreground',
  },
  income: {
    digits: 'text-success',
    sign: 'text-success',
    symbol: 'text-success/80',
  },
  muted: {
    digits: 'text-muted-foreground',
    sign: 'text-muted-foreground',
    symbol: 'text-muted-foreground',
  },
  destructive: {
    digits: 'text-destructive',
    sign: 'text-destructive',
    symbol: 'text-destructive/80',
  },
};

const NBSP = '\u00A0';
const MINUS_SIGN = '\u2212';

/**
 * Standard fintech-grade INR amount typography primitive.
 * Separates the softer `₹` symbol from airy tabular rupee digits (`−₹ 10,000`, `+₹ 5,000`)
 * and styles optional paise subtly so numbers read cleanly on Android Roboto.
 */
export function AmountText({
  paise,
  compact = true,
  round = false,
  abbreviate = false,
  size = 'md',
  tone = 'default',
  sign = 'auto',
  className,
}: AmountTextProps) {
  const parts = splitFormattedPaise(paise, { compact, round, abbreviate });
  const sizing = SIZE_STYLES[size];
  const paletteTone = TONE_CLASSES[tone];

  const resolvedSign =
    sign === 'none'
      ? ''
      : sign === 'plus'
        ? '+'
        : sign === 'minus'
          ? MINUS_SIGN
          : parts.isNegative
            ? MINUS_SIGN
            : '';

  return (
    <RNText
      numberOfLines={1}
      className={cn(sizing.digits, paletteTone.digits, className)}
      style={{ fontVariant: ['tabular-nums'], letterSpacing: sizing.tracking }}
    >
      {resolvedSign ? (
        <RNText className={cn(sizing.symbol, paletteTone.sign)}>{resolvedSign}</RNText>
      ) : null}
      <RNText className={cn(sizing.symbol, paletteTone.symbol)}>{`₹${NBSP}`}</RNText>
      {parts.rupees}
      {parts.paise !== null ? (
        <RNText className={cn(sizing.paise, 'opacity-75')}>{`.${parts.paise}`}</RNText>
      ) : null}
    </RNText>
  );
}
