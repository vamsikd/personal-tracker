import { formatLocalDateIso } from '../types';

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const DATE_TEXT_MONTH_REGEX =
  /\b(\d{1,2})[-\s/](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[-\s/](\d{2,4})\b/i;
const DATE_DMY_NUMERIC_REGEX = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/;
const DATE_DM_NO_YEAR_REGEX = /\bon\s+(\d{1,2})[-/](\d{1,2})(?![-/]\d)\b/i;
const DATE_YMD_REGEX = /\b(\d{4})-(\d{2})-(\d{2})\b/;

function normalizeYear(rawYear: number): number {
  return rawYear < 100 ? 2000 + rawYear : rawYear;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Stage 4: Local calendar date extraction (`YYYY-MM-DD`).
 * Checks ISO, text-month (`07-DEC-26`), and numeric DMY (`05/12/2026`), falling back
 * to the SMS received timestamp or today's local date.
 */
export function parseSmsDateIso(body: string, fallbackIso?: string): string {
  const ymd = DATE_YMD_REGEX.exec(body);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const textMonth = DATE_TEXT_MONTH_REGEX.exec(body);
  if (textMonth) {
    const day = Number(textMonth[1]);
    const month = MONTH_MAP[textMonth[2]?.toLowerCase() ?? ''];
    const year = normalizeYear(Number(textMonth[3]));
    if (month && isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const dmy = DATE_DMY_NUMERIC_REGEX.exec(body);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = normalizeYear(Number(dmy[3]));
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const dmNoYear = DATE_DM_NO_YEAR_REGEX.exec(body);
  if (dmNoYear) {
    const day = Number(dmNoYear[1]);
    const month = Number(dmNoYear[2]);
    const refDate =
      fallbackIso && !Number.isNaN(new Date(fallbackIso).getTime())
        ? new Date(fallbackIso)
        : new Date();
    let year = refDate.getFullYear();
    const candidateMs = Date.UTC(year, month - 1, day);
    const refMs = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    // Handle year wraparound (e.g., "On 30-12" parsed in early January → previous year).
    if (candidateMs - refMs > 30 * 24 * 60 * 60 * 1000) {
      year -= 1;
    }
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDateIso(parsed);
    }
  }

  return formatLocalDateIso(new Date());
}
