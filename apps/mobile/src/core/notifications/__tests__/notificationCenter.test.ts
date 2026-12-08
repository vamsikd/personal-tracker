import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  appendDismissedNotificationIds,
  type AppNotificationItem,
  filterActiveNotifications,
  loadDismissedNotificationIds,
  saveDismissedNotificationIds,
} from '../notificationCenter';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const mockedGetItem = jest.mocked(AsyncStorage.getItem);
const mockedSetItem = jest.mocked(AsyncStorage.setItem);

function makeItem(id: string): AppNotificationItem {
  return {
    id,
    title: `Alert ${id}`,
    subtitle: 'Details',
    tone: 'primary',
    icon: 'sms',
    onPress: jest.fn(),
  };
}

describe('notificationCenter helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetItem.mockResolvedValue(null);
    mockedSetItem.mockResolvedValue();
  });

  it('filters out dismissed and duplicate notification IDs while preserving order', () => {
    const items = [makeItem('a'), makeItem('b'), makeItem('a'), makeItem('c')];
    const active = filterActiveNotifications(items, new Set(['b']));

    expect(active.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('appends dismissed IDs without duplicates and caps history length at 100', () => {
    const initial = Array.from({ length: 99 }, (_, i) => `id-${i}`);
    const next = appendDismissedNotificationIds(initial, ['id-0', 'new-1', 'new-2', 'new-3']);

    expect(next).toHaveLength(100);
    expect(next[next.length - 1]).toBe('new-3');
    expect(next[0]).toBe('id-2');
  });

  it('loads and saves dismissed notification IDs safely', async () => {
    mockedGetItem.mockResolvedValueOnce(JSON.stringify(['a', 123, 'b']));
    await expect(loadDismissedNotificationIds()).resolves.toEqual(['a', 'b']);

    mockedGetItem.mockResolvedValueOnce('invalid-json');
    await expect(loadDismissedNotificationIds()).resolves.toEqual([]);

    await saveDismissedNotificationIds(['x', 'y']);
    expect(mockedSetItem).toHaveBeenCalledWith(
      'personal-tracker.notifications.dismissed.v1',
      JSON.stringify(['x', 'y']),
    );
  });
});
