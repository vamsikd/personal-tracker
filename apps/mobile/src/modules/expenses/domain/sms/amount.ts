/**
 * Stage 2: Transaction amount extraction (in integer paise).
 */

export const SMS_AMOUNT_REGEX = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i;

export function parseSmsAmountPaise(body: string): number | null {
  const match = SMS_AMOUNT_REGEX.exec(body);
  if (!match?.[1]) {
    return null;
  }
  const numeric = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }
  return Math.round(numeric * 100);
}
