import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppNotificationTone = 'primary' | 'warning' | 'destructive' | 'success';
export type AppNotificationIcon = 'sms' | 'budget' | 'share' | 'info';

export interface AppNotificationItem {
  /** Deterministic key encoding state/threshold so dismissed alerts auto-reappear only on new state. */
  id: string;
  /** Optional prominent leading count rendered larger & bold beside the title (e.g. `3` + `Transactions to Review`). */
  highlightCount?: number;
  title: string;
  subtitle: string;
  tone: AppNotificationTone;
  icon: AppNotificationIcon;
  onPress: () => void;
}

const DISMISSED_NOTIFICATIONS_KEY = 'personal-tracker.notifications.dismissed.v1';
const MAX_DISMISSED_IDS = 100;

export function filterActiveNotifications(
  items: readonly AppNotificationItem[],
  dismissedIds: ReadonlySet<string>,
): AppNotificationItem[] {
  const seen = new Set<string>();
  const active: AppNotificationItem[] = [];
  for (const item of items) {
    if (dismissedIds.has(item.id) || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    active.push(item);
  }
  return active;
}

export function appendDismissedNotificationIds(
  existing: readonly string[],
  toAdd: readonly string[],
): string[] {
  const merged = [...existing];
  const seen = new Set(existing);
  for (const id of toAdd) {
    if (id && !seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  if (merged.length > MAX_DISMISSED_IDS) {
    return merged.slice(merged.length - MAX_DISMISSED_IDS);
  }
  return merged;
}

export async function loadDismissedNotificationIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_NOTIFICATIONS_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string').slice(-MAX_DISMISSED_IDS);
  } catch {
    return [];
  }
}

export async function saveDismissedNotificationIds(ids: readonly string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(
      DISMISSED_NOTIFICATIONS_KEY,
      JSON.stringify(ids.slice(-MAX_DISMISSED_IDS)),
    );
  } catch {
    // Ignore storage persistence errors; in-memory dismissed state still applies.
  }
}
