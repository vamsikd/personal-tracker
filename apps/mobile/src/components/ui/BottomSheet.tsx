import { X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/core/theme';

import { Text } from './Text';

const SLIDE_OFFSET = 420;

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Reusable smooth slide-up bottom sheet with synchronized backdrop fade and
 * explicit Android/iOS keyboard-height lift so inputs are never obscured.
 */
export function BottomSheet({ visible, onClose, title, children, footer }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();

  const [isRendered, setIsRendered] = useState(visible);
  if (visible && !isRendered) {
    setIsRendered(true);
  }

  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [slideAnim] = useState(() => new Animated.Value(SLIDE_OFFSET));
  const [fadeAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      if (visible) {
        setKeyboardHeight(event.endCoordinates.height);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      // Only reset keyboard offset while sheet is open; while closing we keep
      // the current offset so the slide-down transition never jumps vertically.
      if (visible) {
        setKeyboardHeight(0);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(SLIDE_OFFSET);
      fadeAnim.setValue(0);

      const frameId = requestAnimationFrame(() => {
        Animated.parallel([
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 210,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start();
      });

      return () => cancelAnimationFrame(frameId);
    }

    if (!isRendered) {
      return;
    }

    Keyboard.dismiss();
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: SLIDE_OFFSET,
        duration: 210,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 170,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setIsRendered(false);
        setKeyboardHeight(0);
      }
    });
  }, [fadeAnim, isRendered, slideAnim, visible]);

  if (!isRendered) {
    return null;
  }

  return (
    <Modal
      visible={isRendered}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end">
        <Animated.View
          style={{ opacity: fadeAnim }}
          className="absolute bottom-0 left-0 right-0 top-0 bg-black/60"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Close ${title}`}
            onPress={() => {
              Keyboard.dismiss();
              onClose();
            }}
            className="flex-1"
          />
        </Animated.View>

        <Animated.View
          style={{
            transform: [{ translateY: slideAnim }],
            marginBottom: keyboardHeight,
            paddingBottom: Math.max(insets.bottom, 16),
            maxHeight: '85%',
          }}
          className="rounded-t-3xl border-t border-border bg-card px-4 pt-2.5"
        >
          <View className="mb-2 h-1 w-10 self-center rounded-full bg-border" />

          <View className="mb-3 flex-row items-center justify-between gap-2">
            <Text variant="heading" className="flex-1">
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Dismiss ${title}`}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              className="h-9 w-9 items-center justify-center rounded-xl active:opacity-75"
            >
              <X size={20} color={palette.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerClassName="gap-3 pb-3"
          >
            {children}
          </ScrollView>

          {footer ? <View className="pt-2">{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}
