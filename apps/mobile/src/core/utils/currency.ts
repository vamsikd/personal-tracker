export interface FormatPaiseOptions {
  /** Omit `.00` when the value has zero fractional paise (e.g. compact summary chips). */
  compact?: boolean;
  /** Round to the nearest whole rupee with no decimal places (for consolidated totals/charts). */
  round?: boolean;
  /** Abbreviate large rupee amounts in compact Indian notation (`1.8K`, `1.2L`, `1.5Cr`). */
  abbreviate?: boolean;
  /** Insert a non-breaking space between `₹` and digits (e.g. `"₹ 1,24,500"`). */
  spaced?: boolean;
}

function formatAbbreviatedRupees(rupees: number): string {
  const formatUnit = (value: number, suffix: string): string => {
    const rounded = Math.round(value * 100) / 100;
    const text = rounded.toFixed(2).replace(/\.?0+$/, '');
    return `${text}${suffix}`;
  };

  if (rupees >= 10_000_000) {
    return formatUnit(rupees / 10_000_000, 'Cr');
  }
  if (rupees >= 100_000) {
    return formatUnit(rupees / 100_000, 'L');
  }
  if (rupees >= 1_000) {
    return formatUnit(rupees / 1_000, 'K');
  }
  return String(Math.round(rupees));
}

function groupIndianDigits(intStr: string): string {
  if (intStr.length <= 3) {
    return intStr;
  }
  const lastThree = intStr.slice(-3);
  const leading = intStr.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedLeading},${lastThree}`;
}

export interface SplitFormattedPaise {
  isNegative: boolean;
  rupees: string;
  paise: string | null;
}

/**
 * Splits an integer paise amount into Indian-grouped rupees and optional two-digit paise
 * so UI components like `AmountText` can style the sign, `₹` symbol, rupees, and paise cleanly.
 */
export function splitFormattedPaise(
  paise: number,
  options: FormatPaiseOptions = {},
): SplitFormattedPaise {
  if (!Number.isInteger(paise)) {
    throw new RangeError(`Expected integer paise amount, received: ${paise}`);
  }
  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);

  if (options.abbreviate) {
    const absRupees = absPaise / 100;
    const formatted = formatAbbreviatedRupees(absRupees);
    return {
      isNegative: isNegative && Math.round(absRupees) > 0,
      rupees: formatted,
      paise: null,
    };
  }

  if (options.round) {
    const roundedRupees = Math.round(absPaise / 100);
    return {
      isNegative: isNegative && roundedRupees > 0,
      rupees: groupIndianDigits(String(roundedRupees)),
      paise: null,
    };
  }

  const rupeesPart = Math.trunc(absPaise / 100);
  const paisePart = absPaise % 100;

  return {
    isNegative,
    rupees: groupIndianDigits(String(rupeesPart)),
    paise: options.compact && paisePart === 0 ? null : String(paisePart).padStart(2, '0'),
  };
}

/**
 * Formats an integer amount in paise as Indian Rupees (`₹`) with Indian digit grouping (`en-IN`).
 * Examples:
 * - `formatPaise(12450000)` -> `"₹1,24,500.00"`
 * - `formatPaise(12450000, { compact: true })` -> `"₹1,24,500"`
 * - `formatPaise(1245050, { round: true, spaced: true })` -> `"₹\u00A012,451"`
 * - `formatPaise(-125050)` -> `"-₹1,250.50"`
 */
export function formatPaise(paise: number, options: FormatPaiseOptions = {}): string {
  const parts = splitFormattedPaise(paise, options);
  const gap = options.spaced ? '\u00A0' : '';
  const prefix = parts.isNegative ? `-₹${gap}` : `₹${gap}`;
  return parts.paise === null
    ? `${prefix}${parts.rupees}`
    : `${prefix}${parts.rupees}.${parts.paise}`;
}

/**
 * Converts a rupee value (e.g. user form input) to exact integer paise.
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new RangeError(`Expected finite rupee amount, received: ${rupees}`);
  }
  return Math.round(rupees * 100);
}
