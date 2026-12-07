import * as Clipboard from 'expo-clipboard';

import { copyTextToClipboard } from '../clipboard';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

const mockedSetString = jest.mocked(Clipboard.setStringAsync);

describe('copyTextToClipboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('copies text via expo-clipboard and returns true', async () => {
    mockedSetString.mockResolvedValue(true);

    await expect(copyTextToClipboard('HDFC Bank Rs 500 debited')).resolves.toBe(true);
    expect(mockedSetString).toHaveBeenCalledWith('HDFC Bank Rs 500 debited');
  });

  it('returns false gracefully when native clipboard rejects', async () => {
    mockedSetString.mockRejectedValue(new Error('clipboard unavailable'));

    await expect(copyTextToClipboard('test')).resolves.toBe(false);
  });
});
