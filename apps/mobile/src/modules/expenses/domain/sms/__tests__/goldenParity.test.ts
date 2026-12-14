import { createHash } from 'node:crypto';

import { parseSmsAmountPaise } from '../amount';
import { parseSmsCounterparty } from '../counterparty';
import { parseSmsDateIso } from '../date';
import { parseSmsCashFlowDirection, parseSmsDirection } from '../direction';
import { isTransactionalSms, normalizeSmsForHash } from '../filter';
import { parseSmsAccountSuffix } from '../paymentSource';

import goldenVectors from './goldenSmsVectors.json';

interface GoldenSmsVector {
  id: string;
  body: string;
  receivedAtIso: string;
  receivedAtMs: number;
  expectedTransactional: boolean;
  expectedHash?: string;
  expectedAmountPaise?: number;
  expectedType?: 'expense' | 'income' | 'refund' | 'transfer';
  expectedTransferDirection?: 'in' | 'out' | null;
  expectedDate?: string;
  expectedAccountSuffix?: string | null;
  expectedCardLastFour?: string | null;
  expectedCounterparty?: string | null;
  expectedSafeSummary?: string;
}

describe('Shared Golden SMS Parity Vectors (TS vs Kotlin)', () => {
  it.each(goldenVectors as GoldenSmsVector[])('matches golden vector: $id', (vector) => {
    expect(isTransactionalSms(vector.body)).toBe(vector.expectedTransactional);

    if (!vector.expectedTransactional) {
      return;
    }

    const normalized = normalizeSmsForHash(vector.body);
    const hash = createHash('sha256').update(normalized, 'utf8').digest('hex');
    expect(hash).toBe(vector.expectedHash);

    const amountPaise = parseSmsAmountPaise(vector.body);
    expect(amountPaise).toBe(vector.expectedAmountPaise);

    const type = parseSmsDirection(vector.body);
    expect(type).toBe(vector.expectedType);

    const transferDirection = type === 'transfer' ? parseSmsCashFlowDirection(vector.body) : null;
    expect(transferDirection).toBe(vector.expectedTransferDirection ?? null);

    const dateIso = parseSmsDateIso(vector.body, vector.receivedAtIso);
    expect(dateIso).toBe(vector.expectedDate);

    const suffix = parseSmsAccountSuffix(vector.body);
    expect(suffix).toBe(vector.expectedAccountSuffix ?? null);

    const cardLastFour = suffix && suffix.length === 4 ? suffix : null;
    expect(cardLastFour).toBe(vector.expectedCardLastFour ?? null);

    const counterparty = parseSmsCounterparty(vector.body, type);
    expect(counterparty).toBe(vector.expectedCounterparty ?? null);
  });
});
