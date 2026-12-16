import {
  buildSmsDraftNotificationPayload,
  dispatchSmsDraftNotificationBestEffort,
  extractActorFirstName,
  formatSafeSmsDraftSummary,
} from '../notificationDispatcher';

describe('notificationDispatcher', () => {
  it('extracts actor first name cleanly including single-letter initials', () => {
    expect(extractActorFirstName('Vamsi Krishna')).toBe('Vamsi');
    expect(extractActorFirstName('D Vamsi Krishna')).toBe('Vamsi');
    expect(extractActorFirstName('D. Vamsi Krishna')).toBe('Vamsi');
    expect(extractActorFirstName('   ')).toBeNull();
    expect(extractActorFirstName(null)).toBeNull();
  });

  it('formats safe non-PII summaries matching Kotlin SmsCoreParser with and without actor name', () => {
    expect(
      formatSafeSmsDraftSummary({
        type: 'expense',
        amountPaise: 45000,
        merchant: 'Swiggy',
      }),
    ).toBe('Spent ₹450 at Swiggy');

    expect(
      formatSafeSmsDraftSummary({
        type: 'expense',
        amountPaise: 1372856,
        merchant: 'AGODA',
        actorDisplayName: 'D Vamsi Krishna',
      }),
    ).toBe('Vamsi spent ₹13,728.56 at AGODA');

    expect(
      formatSafeSmsDraftSummary({
        type: 'income',
        amountPaise: 125050,
        rawCounterparty: 'ACME Corp',
      }),
    ).toBe('Received ₹1,250.50 from ACME Corp');

    expect(
      formatSafeSmsDraftSummary({
        type: 'income',
        amountPaise: 125050,
        rawCounterparty: 'ACME Corp',
        actorDisplayName: 'Vamsi Krishna',
      }),
    ).toBe('Vamsi received ₹1,250.50 from ACME Corp');

    expect(
      formatSafeSmsDraftSummary({
        type: 'refund',
        amountPaise: 45000,
        merchant: 'Swiggy',
      }),
    ).toBe('Refund of ₹450 from Swiggy');

    expect(
      formatSafeSmsDraftSummary({
        type: 'refund',
        amountPaise: 45000,
        merchant: 'Swiggy',
        actorDisplayName: 'Vamsi',
      }),
    ).toBe('Vamsi got a ₹450 refund from Swiggy');

    expect(
      formatSafeSmsDraftSummary({
        type: 'transfer',
        amountPaise: 500000,
        merchant: 'Self',
      }),
    ).toBe('Transferred ₹5,000');

    expect(
      formatSafeSmsDraftSummary({
        type: 'transfer',
        amountPaise: 500000,
        merchant: 'Self',
        actorDisplayName: 'Vamsi',
      }),
    ).toBe('Vamsi transferred ₹5,000');
  });

  it('builds moduleSpace payload with identical idempotencyKey as Kotlin worker', () => {
    const payload = buildSmsDraftNotificationPayload({
      spaceOwnerUid: 'owner-uid-1',
      senderUid: 'alice-uid-1',
      smsMessageHash: 'abc123hash',
      safeSummary: 'Vamsi spent ₹450 at Swiggy',
    });

    expect(payload).toEqual({
      idempotencyKey: 'sms_draft:owner-uid-1:abc123hash',
      moduleKey: 'expenses',
      eventType: 'sms_draft.created',
      target: {
        type: 'moduleSpace',
        spaceOwnerUid: 'owner-uid-1',
        moduleKey: 'expenses',
        roles: ['owner', 'editor'],
        excludeUid: 'alice-uid-1',
      },
      notification: {
        title: 'New transaction to review',
        body: 'Vamsi spent ₹450 at Swiggy',
        deepLink: 'personaltracker://transactions?tab=review',
      },
    });
  });

  it('no-ops cleanly when serviceUrl is unset', async () => {
    const getIdToken = jest.fn();
    const fetchFn = jest.fn();

    const ok = await dispatchSmsDraftNotificationBestEffort({
      serviceUrl: undefined,
      getIdToken,
      spaceOwnerUid: 'owner-uid-1',
      senderUid: 'alice-uid-1',
      smsMessageHash: 'abc123hash',
      safeSummary: 'New expense ₹450 at Swiggy to review',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(ok).toBe(false);
    expect(getIdToken).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fetches fresh Firebase ID token and POSTs to /api/v1/notifications/send', async () => {
    const getIdToken = jest.fn().mockResolvedValue('firebase-jwt-token');
    const fetchFn = jest.fn().mockResolvedValue({ ok: true });

    const ok = await dispatchSmsDraftNotificationBestEffort({
      serviceUrl: 'https://notify.example.run.app///',
      getIdToken,
      spaceOwnerUid: 'owner-uid-1',
      senderUid: 'alice-uid-1',
      smsMessageHash: 'abc123hash',
      safeSummary: 'New expense ₹450 at Swiggy to review',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(ok).toBe(true);
    expect(getIdToken).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://notify.example.run.app/api/v1/notifications/send',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer firebase-jwt-token',
          'Content-Type': 'application/json',
        },
      }),
    );
  });

  it('swallows network/token failures cleanly (best-effort)', async () => {
    const getIdToken = jest.fn().mockRejectedValue(new Error('offline'));

    await expect(
      dispatchSmsDraftNotificationBestEffort({
        serviceUrl: 'https://notify.example.run.app',
        getIdToken,
        spaceOwnerUid: 'owner-uid-1',
        senderUid: 'alice-uid-1',
        smsMessageHash: 'abc123hash',
        safeSummary: 'New expense ₹450 at Swiggy to review',
      }),
    ).resolves.toBe(false);
  });
});
