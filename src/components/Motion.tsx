import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardEvent,
  Platform,
  Pressable,
  StyleProp,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Tactile spring-scaled pressable (Apple-style micro-interaction + optional haptic tap).
 */
export function PressableScale({
  children,
  onPress,
  style,
  containerStyle,
  disabled,
  scaleTo = 0.965,
  haptic = false,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  disabled?: boolean;
  scaleTo?: number;
  haptic?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (val: number) => {
    Animated.spring(scale, {
      toValue: val,
      useNativeDriver: true,
      speed: 28,
      bounciness: 6,
    }).start();
  };

  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      onPressIn={() => animateTo(scaleTo)}
      onPressOut={() => animateTo(1)}
      style={[containerStyle, { opacity: disabled ? 0.55 : 1 }]}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Smooth fade + gentle upward slide entrance (staggerable via delayMs).
 */
export function FadeSlideIn({
  children,
  delayMs = 0,
  offsetY = 12,
  duration = 280,
  style,
}: {
  children: React.ReactNode;
  delayMs?: number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offsetY)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay: delayMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay: delayMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateY, delayMs, duration]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Smooth breathing dot for live class badges & active audio recording.
 */
export function PulseDot({ color, size = 8 }: { color: string; size?: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.45, duration: 750, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 750, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 750, useNativeDriver: true }),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scale, opacity]);

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity,
        transform: [{ scale }],
      }}
    />
  );
}

/**
 * Pure GPU-accelerated progress bar (scaleX + useNativeDriver: true → zero lag!).
 */
export function AnimatedProgressBar({
  progress,
  trackColor,
  fillColor,
  height = 7,
}: {
  progress: number; // 0..1
  trackColor: string;
  fillColor: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const anim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration: 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, clamped]);

  return (
    <View style={{ width: '100%', height, borderRadius: height / 2, backgroundColor: trackColor, overflow: 'hidden' }}>
      <Animated.View
        style={{
          width: '100%',
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: fillColor,
          transformOrigin: 'left',
          transform: [{ scaleX: anim }],
        }}
      />
    </View>
  );
}

/**
 * Smooth, curve-matched keyboard avoidance that works reliably inside BOTH normal screens
 * and iOS `presentationStyle="pageSheet"` Modals (fixes composer overlap!).
 */
export function KeyboardSafe({
  children,
  onKeyboardShow,
  style,
}: {
  children: React.ReactNode;
  onKeyboardShow?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const padBottom = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const kbHeight = e.endCoordinates?.height || 0;
      const offset = Math.max(0, kbHeight - (Platform.OS === 'ios' ? Math.max(0, insets.bottom - 4) : 0));
      const duration = Platform.OS === 'ios' ? Math.max(180, e.duration || 250) : 180;
      Animated.timing(padBottom, {
        toValue: offset,
        duration,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start();
      onKeyboardShow?.();
    };

    const onHide = (e: KeyboardEvent) => {
      const duration = Platform.OS === 'ios' ? Math.max(160, e.duration || 220) : 160;
      Animated.timing(padBottom, {
        toValue: 0,
        duration,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start();
    };

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [padBottom, insets.bottom, onKeyboardShow]);

  return (
    <Animated.View style={[{ flex: 1, paddingBottom: padBottom }, style]}>
      {children}
    </Animated.View>
  );
}
