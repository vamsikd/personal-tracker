import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';

interface TabPressNavigable {
  addListener?: (event: 'tabPress', listener: () => void) => () => void;
}

/**
 * Invokes `onReset` whenever the user taps the active bottom tab button,
 * allowing multi-subtab screens to return cleanly to their default view.
 */
export function useResetOnTabPress(onReset: () => void): void {
  const navigation = useNavigation();
  const onResetRef = useRef(onReset);

  useEffect(() => {
    onResetRef.current = onReset;
  }, [onReset]);

  useEffect(() => {
    const nav = navigation as unknown as TabPressNavigable;
    const unsubscribe = nav.addListener?.('tabPress', () => {
      onResetRef.current();
    });
    return () => {
      unsubscribe?.();
    };
  }, [navigation]);
}
