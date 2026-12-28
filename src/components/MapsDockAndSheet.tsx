import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, THEME_OPTIONS } from '../theme/theme';
import { TabKey, ThemeId } from '../types/models';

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
const EXTRA_ROWS_COUNT = 1; // Clean zero-redundancy 2-row dock (Row 1 core tabs + Row 2 unique tools!)
const EXTRA_HEIGHT = ROW_HEIGHT * EXTRA_ROWS_COUNT; // 72px hidden below when collapsed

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
  onOpenMentor,
  onToggleTheme,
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
  onOpenMentor: () => void;
  onToggleTheme: () => void;
  currentThemeMode: ThemeId;
}) {
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(10, insets.bottom);

  // GPU-only translateY: EXTRA_HEIGHT = collapsed (only Row 1 visible), 0 = fully expanded (all 3 rows visible)
  const translateY = useRef(new Animated.Value(expanded ? 0 : EXTRA_HEIGHT)).current;
  const startOffset = useRef(expanded ? 0 : EXTRA_HEIGHT);
  const lastDetent = useRef<number>(expanded ? 0 : 1);

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: expanded ? 0 : EXTRA_HEIGHT,
      useNativeDriver: true,
      damping: 26,
      stiffness: 290,
      mass: 0.78,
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
        // 1:1 finger tracking with real iOS rubber-band resistance at both edges!
        const raw = startOffset.current + g.dy;
        let next = raw;
        if (raw < 0) next = raw * 0.16;
        else if (raw > EXTRA_HEIGHT) next = EXTRA_HEIGHT + (raw - EXTRA_HEIGHT) * 0.16;
        translateY.setValue(next);
        // Subtle Apple-style detent haptic as you cross halfway!
        const clamped = Math.max(0, Math.min(EXTRA_HEIGHT, raw));
        const detent = clamped < EXTRA_HEIGHT * 0.5 ? 0 : 1;
        if (detent !== lastDetent.current) {
          lastDetent.current = detent;
          Haptics.selectionAsync().catch(() => {});
        }
      },
      onPanResponderRelease: (_, g) => {
        const pos = Math.max(0, Math.min(EXTRA_HEIGHT, startOffset.current + g.dy));
        // Clean velocity-aware snap: Collapsed (Row 1) or Expanded (Row 1 + Row 2)
        let target: number;
        if (g.vy < -0.45) target = 0;
        else if (g.vy > 0.45) target = EXTRA_HEIGHT;
        else target = pos < EXTRA_HEIGHT * 0.5 ? 0 : EXTRA_HEIGHT;

        Haptics.impactAsync(
          target < EXTRA_HEIGHT ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Soft
        ).catch(() => {});
        Animated.spring(translateY, {
          toValue: target,
          velocity: g.vy,
          useNativeDriver: true,
          damping: 26,
          stiffness: 300,
          mass: 0.78,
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
  // Strictly hide Row 2 when collapsed so ONLY Row 1 is ever visible!
  const row2Opacity = translateY.interpolate({
    inputRange: [0, EXTRA_HEIGHT * 0.75, EXTRA_HEIGHT],
    outputRange: [1, 0.25, 0],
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

  // ROW 2 — 5 UNIQUE Power Actions (ZERO overlap with Row 1 screens!)
  const row2: DockGridItem[] = [
    { key: 'mentor', label: 'Mentor', icon: 'sparkles-outline', tint: theme.accent, onPress: () => closeAnd(onOpenMentor) },
    { key: 'search', label: 'Search', icon: 'search-outline', tint: theme.textSecondary, onPress: () => closeAnd(onOpenSearch) },
    { key: 'add', label: 'Quick +', icon: 'add-circle-outline', tint: theme.primary, onPress: () => closeAnd(onOpenCapture) },
    {
      key: 'theme',
      label: (THEME_OPTIONS.find((x) => x.id === currentThemeMode)?.label || 'Theme').split(' ')[0],
      icon: theme.isDark ? 'moon-outline' : 'sunny-outline',
      tint: theme.primary,
      onPress: () => {
        Haptics.selectionAsync().catch(() => {});
        onToggleTheme();
      },
    },
    { key: 'settings', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings', isActive: activeTab === 'settings', tint: theme.textSecondary, onPress: () => closeAnd(onOpenSettings) },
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

        {/* Row 2: Hidden at opacity 0 when collapsed, glides smoothly into view when dragged UP! */}
        <Animated.View style={{ opacity: row2Opacity }} pointerEvents={expanded ? 'auto' : 'none'}>
          {renderGridRow(row2, true)}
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
