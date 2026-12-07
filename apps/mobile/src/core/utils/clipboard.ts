import * as Clipboard from 'expo-clipboard';

/**
 * Copies plain text to the system clipboard silently (returns false if native clipboard fails).
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
