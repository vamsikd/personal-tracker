const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface FormatDateOptions {
  /** Use UTC date parts when formatting a full ISO timestamp or Date object. */
  utc?: boolean;
}

function extractDateParts(
  input: string | Date,
  options: FormatDateOptions,
): { year: number; monthIndex: number; day: number } {
  if (typeof input === 'string') {
    const match = DATE_ONLY_PATTERN.exec(input.trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
      ) {
        throw new RangeError(`Invalid calendar date: ${input}`);
      }
      return { year, monthIndex: month - 1, day };
    }
  }

  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date input: ${String(input)}`);
  }

  if (options.utc) {
    return {
      year: date.getUTCFullYear(),
      monthIndex: date.getUTCMonth(),
      day: date.getUTCDate(),
    };
  }

  return {
    year: date.getFullYear(),
    monthIndex: date.getMonth(),
    day: date.getDate(),
  };
}

/**
 * Formats an ISO date string or Date as `DD MMM YYYY` (e.g. `"04 Dec 2026"`).
 */
export function formatDisplayDate(input: string | Date, options: FormatDateOptions = {}): string {
  const { year, monthIndex, day } = extractDateParts(input, options);
  const monthLabel = SHORT_MONTHS[monthIndex];
  if (!monthLabel) {
    throw new RangeError(`Invalid month index: ${monthIndex}`);
  }
  return `${String(day).padStart(2, '0')} ${monthLabel} ${year}`;
}

/**
 * Formats an ISO date string or Date as a monthly group header `MMM YYYY` (e.g. `"Dec 2026"`).
 */
export function formatMonthHeader(input: string | Date, options: FormatDateOptions = {}): string {
  const { year, monthIndex } = extractDateParts(input, options);
  const monthLabel = SHORT_MONTHS[monthIndex];
  if (!monthLabel) {
    throw new RangeError(`Invalid month index: ${monthIndex}`);
  }
  return `${monthLabel} ${year}`;
}

/**
 * Formats an ISO timestamp as compact `h:mm AM/PM` (e.g. `"7:45 PM"`), or `null` if invalid.
 */
export function formatDisplayTime(
  timestampIso?: string | null,
  options: FormatDateOptions = {},
): string | null {
  if (!timestampIso) {
    return null;
  }
  const dt = new Date(timestampIso);
  if (Number.isNaN(dt.getTime())) {
    return null;
  }
  const rawHours = options.utc ? dt.getUTCHours() : dt.getHours();
  const rawMinutes = options.utc ? dt.getUTCMinutes() : dt.getMinutes();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 || 12;
  const mins = String(rawMinutes).padStart(2, '0');
  return `${hours12}:${mins} ${period}`;
}

/**
 * Formats a calendar date (`YYYY-MM-DD`) paired with an optional ISO timestamp as
 * compact `DD MMM, h:mm AM/PM` (e.g. `"07 Dec, 11:45 AM"`), falling back to `DD MMM YYYY`
 * when no valid timestamp is provided.
 */
export function formatDisplayDateTime(
  dateIso: string,
  timestampIso?: string | null,
  options: FormatDateOptions = {},
): string {
  const fullDate = formatDisplayDate(dateIso, options);
  const timeLabel = formatDisplayTime(timestampIso, options);
  if (!timeLabel) {
    return fullDate;
  }
  const shortDate = fullDate.replace(/\s+\d{4}$/, '');
  return `${shortDate}, ${timeLabel}`;
}
