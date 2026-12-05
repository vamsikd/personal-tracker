export interface FormatPaiseOptions {
  /** Omit `.00` when the value has zero fractional paise (e.g. compact summary chips). */
  compact?: boolean;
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

/**
 * Formats an integer amount in paise as Indian Rupees (`₹`) with Indian digit grouping (`en-IN`).
 * Examples:
 * - `formatPaise(12450000)` -> `"₹1,24,500.00"`
 * - `formatPaise(12450000, { compact: true })` -> `"₹1,24,500"`
 * - `formatPaise(-125050)` -> `"-₹1,250.50"`
 */
export function formatPaise(paise: number, options: FormatPaiseOptions = {}): string {
  if (!Number.isInteger(paise)) {
    throw new RangeError(`Expected integer paise amount, received: ${paise}`);
  }

  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const rupeesPart = Math.trunc(absPaise / 100);
  const paisePart = absPaise % 100;

  const formattedRupees = groupIndianDigits(String(rupeesPart));
  const prefix = isNegative ? '-₹' : '₹';

  if (options.compact && paisePart === 0) {
    return `${prefix}${formattedRupees}`;
  }

  const formattedPaise = String(paisePart).padStart(2, '0');
  return `${prefix}${formattedRupees}.${formattedPaise}`;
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
