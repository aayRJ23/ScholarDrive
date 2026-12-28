import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../theme/theme';
import { TabKey } from '../types/models';

export interface DockGridItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon?: keyof typeof Ionicons.glyphMap;
  tint?: string;
  danger?: boolean;
  onPress: () => void;
  isActive?: boolean;
}

const ROW_HEIGHT = 72;
const EXTRA_ROWS_COUNT = 2; // Row 2 + Row 3 emerge right beneath Row 1!
const EXTRA_HEIGHT = ROW_HEIGHT * EXTRA_ROWS_COUNT; // 144px hidden below when collapsed

/**
 * Ultra-smooth 60/120fps GPU-accelerated bottom navbar (`useNativeDriver: true`).
 *
 * - Collapsed (translateY = EXTRA_HEIGHT): only Row 1 (5 primary tabs) sits flush at bottom.
 * - Drag UP: tracks your finger 1:1! Row 1 physically slides UP while Rows 2 & 3
 *   emerge smoothly right beneath it in the EXACT SAME 5-column icon pattern!
 * - Stops smoothly wherever you drag/release (snap to Row 1 / Row 2 / Full Row 3).
 * - Zero JS-thread layout thrashing (pure `transform: [{ translateY }]`!).
 */
export function MapsDockAndSheet({
  theme,
  activeTab,
  expanded,
  onSetExpanded,
  onSelectTab,
  onOpenSettings,
  onOpenSearch,
  onOpenCapture,
  onQuickAction,
  onToggleTheme,
  onTestAlert,
  onCopyBackup,
  onLogout,
  isGuest,
  currentThemeMode,
}: {
  theme: AppTheme;
  activeTab: TabKey;
  expanded: boolean;
  onSetExpanded: (open: boolean) => void;
  onSelectTab: (tab: TabKey) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenCapture: () => void;
  onQuickAction: (action: 'reminders' | 'notes' | 'voice' | 'vault_ids') => void;
  onToggleTheme: () => void;
  onTestAlert: () => void;
  onCopyBackup: () => void;
  onLogout: () => void;
  isGuest: boolean;
  currentThemeMode: 'system' | 'light' | 'dark';
}) {
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(10, insets.bottom);

  // GPU-only translateY: EXTRA_HEIGHT = collapsed (only Row 1 visible), 0 = fully expanded (all 3 rows visible)
  const translateY = useRef(new Animated.Value(expanded ? 0 : EXTRA_HEIGHT)).current;
  const currentOffset = useRef(expanded ? 0 : EXTRA_HEIGHT);
  const startOffset = useRef(expanded ? 0 : EXTRA_HEIGHT);
  const lastDetent = useRef<number>(expanded ? 0 : 2);

  useEffect(() => {
    const listener = translateY.addListener(({ value }) => {
      currentOffset.current = value;
    });
    return () => translateY.removeListener(listener);
  }, [translateY]);

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: expanded ? 0 : EXTRA_HEIGHT,
      useNativeDriver: true,
      damping: 24,
      stiffness: 240,
      mass: 0.85,
    }).start();
  }, [expanded, translateY]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        translateY.stopAnimation((val) => {
          startOffset.current = val;
        });
      },
      onPanResponderMove: (_, g) => {
        // 1:1 finger tracking — moves UP literally as far as your finger pulls!
        const raw = startOffset.current + g.dy;
        const clamped = Math.max(0, Math.min(EXTRA_HEIGHT, raw));
        translateY.setValue(clamped);
        // Subtle Apple-style detent haptic as you cross each row!
        const detent = clamped < ROW_HEIGHT * 0.5 ? 0 : clamped < ROW_HEIGHT * 1.4 ? 1 : 2;
        if (detent !== lastDetent.current) {
          lastDetent.current = detent;
          Haptics.selectionAsync().catch(() => {});
        }
      },
      onPanResponderRelease: (_, g) => {
        const pos = Math.max(0, Math.min(EXTRA_HEIGHT, startOffset.current + g.dy));
        // Gentle velocity-aware snap: Row 1 / Row 2 / Full Row 3
        let target: number;
        if (g.vy < -0.5) target = 0;
        else if (g.vy > 0.5) target = EXTRA_HEIGHT;
        else if (pos < ROW_HEIGHT * 0.45) target = 0;
        else if (pos < ROW_HEIGHT * 1.35) target = ROW_HEIGHT;
        else target = EXTRA_HEIGHT;

        Haptics.impactAsync(
          target < EXTRA_HEIGHT ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Soft
        ).catch(() => {});
        Animated.spring(translateY, {
          toValue: target,
          useNativeDriver: true,
          damping: 25,
          stiffness: 270,
          mass: 0.85,
        }).start();
        onSetExpanded(target < EXTRA_HEIGHT);
      },
    })
  ).current;

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, EXTRA_HEIGHT],
    outputRange: [0.35, 0],
    extrapolate: 'clamp',
  });
  // Strictly hide Rows 2 & 3 when collapsed so ONLY Row 1 is ever visible!
  const row2Opacity = translateY.interpolate({
    inputRange: [ROW_HEIGHT * 0.4, EXTRA_HEIGHT - 12, EXTRA_HEIGHT],
    outputRange: [1, 0.25, 0],
    extrapolate: 'clamp',
  });
  const row3Opacity = translateY.interpolate({
    inputRange: [0, ROW_HEIGHT * 0.65, ROW_HEIGHT],
    outputRange: [1, 0.2, 0],
    extrapolate: 'clamp',
  });

  const closeAnd = (fn: () => void) => {
    Haptics.selectionAsync().catch(() => {});
    onSetExpanded(false);
    fn();
  };

  // ROW 1 — Always visible at bottom (moves UP smoothly when dragged!)
  const row1: DockGridItem[] = [
    { key: 'today', label: 'Today', icon: 'sunny-outline', activeIcon: 'sunny', isActive: activeTab === 'today', onPress: () => closeAnd(() => onSelectTab('today')) },
    { key: 'subjects', label: 'Subjects', icon: 'book-outline', activeIcon: 'book', isActive: activeTab === 'subjects', onPress: () => closeAnd(() => onSelectTab('subjects')) },
    { key: 'calendar', label: 'Calendar', icon: 'calendar-outline', activeIcon: 'calendar', isActive: activeTab === 'calendar', onPress: () => closeAnd(() => onSelectTab('calendar')) },
    { key: 'focus', label: 'Timer', icon: 'timer-outline', activeIcon: 'timer', isActive: activeTab === 'focus', onPress: () => closeAnd(() => onSelectTab('focus')) },
    { key: 'vault', label: 'Vault', icon: 'folder-outline', activeIcon: 'folder', isActive: activeTab === 'vault', onPress: () => closeAnd(() => onSelectTab('vault')) },
  ];

  // ROW 2 — Same 5-column pattern revealed directly below Row 1!
  const row2: DockGridItem[] = [
    { key: 'reminders', label: 'Alerts', icon: 'alarm-outline', tint: theme.warning, onPress: () => closeAnd(() => onQuickAction('reminders')) },
    { key: 'notes', label: 'Notes', icon: 'document-text-outline', tint: theme.primary, onPress: () => closeAnd(() => onQuickAction('notes')) },
    { key: 'voice', label: 'Voice', icon: 'mic-outline', tint: theme.accent, onPress: () => closeAnd(() => onQuickAction('voice')) },
    { key: 'search', label: 'Search', icon: 'search-outline', tint: theme.textSecondary, onPress: () => closeAnd(onOpenSearch) },
    { key: 'add', label: 'Quick +', icon: 'add-circle-outline', tint: theme.primary, onPress: () => closeAnd(onOpenCapture) },
  ];

  // ROW 3 — Same 5-column pattern revealed below Row 2!
  const row3: DockGridItem[] = [
    { key: 'settings', label: 'Drive', icon: 'cloud-outline', activeIcon: 'cloud', isActive: activeTab === 'settings', tint: theme.primary, onPress: () => closeAnd(onOpenSettings) },
    { key: 'ids', label: 'ID Vault', icon: 'shield-checkmark-outline', tint: theme.success, onPress: () => closeAnd(() => onQuickAction('vault_ids')) },
    {
      key: 'theme',
      label: currentThemeMode === 'dark' ? 'Dark' : currentThemeMode === 'light' ? 'Light' : 'Auto',
      icon: currentThemeMode === 'dark' ? 'moon-outline' : currentThemeMode === 'light' ? 'sunny-outline' : 'contrast-outline',
      onPress: () => {
        Haptics.selectionAsync().catch(() => {});
        onToggleTheme();
      },
    },
    { key: 'backup', label: 'Backup', icon: 'copy-outline', onPress: () => closeAnd(onCopyBackup) },
    {
      key: 'logout',
      label: isGuest ? 'Exit Guest' : 'Log Out',
      icon: 'log-out-outline',
      danger: true,
      onPress: () => {
        Alert.alert(
          isGuest ? 'Log Out of Guest Mode?' : 'Log Out?',
          'Returns to the Sign-In screen. Your local data stays safe on this device.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Log Out',
              style: 'destructive',
              onPress: () => {
                onSetExpanded(false);
                onLogout();
              },
            },
          ]
        );
      },
    },
  ];

  const renderGridRow = (items: DockGridItem[], showDivider = false) => (
    <View
      style={[
        styles.gridRow,
        showDivider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderLight },
      ]}
    >
      {items.map((item) => {
        const color = item.danger
          ? theme.danger
          : item.isActive
            ? theme.primary
            : item.tint || theme.textMuted;
        return (
          <TouchableOpacity
            key={item.key}
            activeOpacity={0.68}
            onPress={item.onPress}
            style={styles.tabCell}
          >
            <View
              style={[
                styles.pill,
                item.isActive && { backgroundColor: theme.primarySoft },
                item.danger && { backgroundColor: theme.dangerSoft },
              ]}
            >
              <Ionicons
                name={item.isActive && item.activeIcon ? item.activeIcon : item.icon}
                size={24}
                color={color}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.lbl,
                {
                  color: item.danger ? theme.danger : item.isActive ? theme.primary : theme.textMuted,
                  fontWeight: item.isActive || item.danger ? '800' : '600',
                },
              ]}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Subtle backdrop — tap anywhere above to smoothly slide down */}
      {expanded ? (
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => onSetExpanded(false)} />
        </Animated.View>
      ) : null}

      {/* Pure GPU-translated docked panel — Row 1 slides UP, Rows 2 & 3 emerge right beneath it! */}
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.panel,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: safeBottom,
            transform: [{ translateY }],
          },
        ]}
      >
        {/* Drag Handle */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onSetExpanded(!expanded);
          }}
          style={styles.grabWrap}
        >
          <View style={[styles.grabBar, { backgroundColor: theme.border }]} />
        </TouchableOpacity>

        {/* Row 1: Primary 5 tabs (always visible, moves UP as you pull!) */}
        {renderGridRow(row1, false)}

        {/* Rows 2 & 3: Hidden at opacity 0 when collapsed, glide smoothly into view when dragged UP! */}
        <Animated.View style={{ opacity: row2Opacity }} pointerEvents={expanded ? 'auto' : 'none'}>
          {renderGridRow(row2, true)}
        </Animated.View>
        <Animated.View style={{ opacity: row3Opacity }} pointerEvents={expanded ? 'auto' : 'none'}>
          {renderGridRow(row3, true)}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0B192C',
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 14,
  },
  grabWrap: {
    alignItems: 'center',
    paddingTop: 9,
    paddingBottom: 5,
  },
  grabBar: {
    width: 40,
    height: 4.5,
    borderRadius: 2.25,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW_HEIGHT,
    paddingHorizontal: 4,
  },
  tabCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
  },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 5,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lbl: {
    fontSize: 10.8,
  },
});
