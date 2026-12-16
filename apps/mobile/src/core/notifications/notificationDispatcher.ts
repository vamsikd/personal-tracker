import { formatPaise } from '@/core/utils';

const SMS_DRAFT_DEEP_LINK = 'personaltracker://transactions?tab=review';
const REQUEST_TIMEOUT_MS = 10_000;

export interface ModuleSpaceNotificationPayload {
  idempotencyKey: string;
  moduleKey: string;
  eventType: string;
  target: {
    type: 'moduleSpace';
    spaceOwnerUid: string;
    moduleKey: string;
    roles: ('owner' | 'editor' | 'viewer')[];
    excludeUid: string;
  };
  notification: {
    title: string;
    body: string;
    deepLink: string;
  };
}

const MAX_ACTOR_NAME_CHARS = 24;

export function extractActorFirstName(displayName: string | null | undefined): string | null {
  const trimmed = displayName?.trim() ?? '';
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split(/\s+/);
  const first = parts[0] ?? '';
  const candidate =
    parts.length >= 2 && first.replace(/\.+$/, '').length === 1
      ? (parts[1] ?? first)
      : first;
  const bounded = candidate.slice(0, MAX_ACTOR_NAME_CHARS).trim();
  return bounded.length > 0 ? bounded : null;
}

export function formatSafeSmsDraftSummary(draft: {
  type: string;
  amountPaise: number;
  merchant?: string | null;
  rawCounterparty?: string | null;
  actorDisplayName?: string | null;
}): string {
  const amountText = formatPaise(draft.amountPaise, { compact: true });
  const counterparty = (draft.merchant ?? draft.rawCounterparty ?? '').trim();
  const actor = extractActorFirstName(draft.actorDisplayName);

  if (draft.type === 'income') {
    if (actor) {
      return counterparty
        ? `${actor} received ${amountText} from ${counterparty}`
        : `${actor} received ${amountText}`;
    }
    return counterparty
      ? `Received ${amountText} from ${counterparty}`
      : `Received ${amountText}`;
  }
  if (draft.type === 'refund') {
    if (actor) {
      return counterparty
        ? `${actor} got a ${amountText} refund from ${counterparty}`
        : `${actor} got a ${amountText} refund`;
    }
    return counterparty
      ? `Refund of ${amountText} from ${counterparty}`
      : `Refund of ${amountText}`;
  }
  if (draft.type === 'transfer') {
    return actor ? `${actor} transferred ${amountText}` : `Transferred ${amountText}`;
  }
  if (actor) {
    return counterparty ? `${actor} spent ${amountText} at ${counterparty}` : `${actor} spent ${amountText}`;
  }
  return counterparty ? `Spent ${amountText} at ${counterparty}` : `Spent ${amountText}`;
}

export function buildSmsDraftNotificationPayload(params: {
  spaceOwnerUid: string;
  senderUid: string;
  smsMessageHash: string;
  safeSummary: string;
}): ModuleSpaceNotificationPayload {
  return {
    idempotencyKey: `sms_draft:${params.spaceOwnerUid}:${params.smsMessageHash}`,
    moduleKey: 'expenses',
    eventType: 'sms_draft.created',
    target: {
      type: 'moduleSpace',
      spaceOwnerUid: params.spaceOwnerUid,
      moduleKey: 'expenses',
      roles: ['owner', 'editor'],
      excludeUid: params.senderUid,
    },
    notification: {
      title: 'New transaction to review',
      body: params.safeSummary,
      deepLink: SMS_DRAFT_DEEP_LINK,
    },
  };
}

export async function dispatchSmsDraftNotificationBestEffort(params: {
  serviceUrl: string | undefined | null;
  getIdToken: () => Promise<string>;
  spaceOwnerUid: string;
  senderUid: string;
  smsMessageHash: string;
  safeSummary: string;
  fetchFn?: typeof fetch;
}): Promise<boolean> {
  const baseUrl = (params.serviceUrl ?? '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const idToken = await params.getIdToken();
    if (!idToken) {
      return false;
    }

    const fetchImpl = params.fetchFn ?? fetch;
    const payload = buildSmsDraftNotificationPayload({
      spaceOwnerUid: params.spaceOwnerUid,
      senderUid: params.senderUid,
      smsMessageHash: params.smsMessageHash,
      safeSummary: params.safeSummary,
    });

    const response = await fetchImpl(`${baseUrl}/api/v1/notifications/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    return response.ok;
  } catch {
    // Best-effort only: Firestore draft sync must never fail if push service is unreachable.
    return false;
  } finally {
    clearTimeout(timer);
  }
}
