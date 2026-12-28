import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sendInstantTestNotification } from '../services/notifications';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { TabKey } from '../types/models';
import { Badge } from './UI';

export const DOCK_TABS: {
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'today', label: 'Today', icon: 'sunny-outline', activeIcon: 'sunny' },
  { key: 'subjects', label: 'Subjects', icon: 'book-outline', activeIcon: 'book' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar-outline', activeIcon: 'calendar' },
  { key: 'focus', label: 'Timer', icon: 'timer-outline', activeIcon: 'timer' },
  { key: 'vault', label: 'Vault', icon: 'folder-outline', activeIcon: 'folder' },
];

const EXPANDED_HEIGHT = 430;

/**
 * Google-Maps-inspired flush bottom navbar with seamless upward-sliding sheet.
 *
 * - Collapsed: crisp full-width bottom bar attached right to the screen bottom
 *   with pill-highlighted active tab (just like Google Maps' Explore / You bar).
 * - Drag UP (or tap the handle): a rounded-top sheet rises right ABOVE the navbar
 *   while the EXACT SAME bottom tabs remain pinned right at the bottom!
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
}: {
  theme: AppTheme;
  activeTab: TabKey;
  expanded: boolean;
  onSetExpanded: (open: boolean) => void;
  onSelectTab: (tab: TabKey) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenCapture: () => void;
}) {
  const insets = useSafeAreaInsets();
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const logout = useAppStore((s) => s.logout);
  const showToast = useAppStore((s) => s.showToast);

  // 0 = collapsed (dock only), 1 = expanded (sheet rises above dock)
  const expandAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const startValRef = useRef(expanded ? 1 : 0);

  useEffect(() => {
    Animated.spring(expandAnim, {
      toValue: expanded ? 1 : 0,
      speed: 20,
      bounciness: expanded ? 5 : 2,
      useNativeDriver: false,
    }).start();
  }, [expanded, expandAnim]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        expandAnim.stopAnimation((val) => {
          startValRef.current = val;
        });
      },
      onPanResponderMove: (_, g) => {
        const next = Math.max(0, Math.min(1, startValRef.current - g.dy / EXPANDED_HEIGHT));
        expandAnim.setValue(next);
      },
      onPanResponderRelease: (_, g) => {
        const current = Math.max(0, Math.min(1, startValRef.current - g.dy / EXPANDED_HEIGHT));
        const shouldOpen = g.vy < -0.45 ? true : g.vy > 0.45 ? false : current > 0.35;
        Haptics.selectionAsync().catch(() => {});
        onSetExpanded(shouldOpen);
        Animated.timing(expandAnim, {
          toValue: shouldOpen ? 1 : 0,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start();
      },
    })
  ).current;

  const sheetHeight = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, EXPANDED_HEIGHT],
  });
  const backdropOpacity = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.38],
  });

  const isGuest = !sync.account;
  const pendingHw = data.homework.filter((h) => !h.completed).length;
  const activeRems = data.reminders.filter((r) => r.enabled).length;

  const handleLogout = () => {
    Alert.alert(
      isGuest ? 'Log Out of Guest Mode?' : 'Log Out?',
      isGuest
        ? 'You will return to the Sign-In screen. Your local data stays safe!'
        : `Sign out of ${sync.account?.email}? Your local data stays safe on this device.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            onSetExpanded(false);
            await logout();
          },
        },
      ]
    );
  };

  const rows: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    iconBg: string;
    iconColor: string;
    title: string;
    subtitle: string;
    badge?: { label: string; bg: string; fg: string };
    danger?: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'account',
      icon: isGuest ? 'person-outline' : 'logo-google',
      iconBg: isGuest ? theme.warningSoft : theme.primarySoft,
      iconColor: isGuest ? theme.warning : theme.primary,
      title: sync.account ? sync.account.name : `Guest • ${data.settings.userName}`,
      subtitle: sync.account
        ? `${sync.account.email}${sync.account.driveConnected ? ' • 5TB Drive Linked' : ' • Drive not linked yet'}`
        : 'Local-only mode — tap to sign in with Google',
      badge: {
        label: sync.account?.driveConnected ? 'DRIVE ✓' : sync.account ? 'GOOGLE' : 'GUEST',
        bg: sync.account?.driveConnected ? theme.successSoft : sync.account ? theme.primarySoft : theme.warningSoft,
        fg: sync.account?.driveConnected ? theme.success : sync.account ? theme.primary : theme.warning,
      },
      onPress: () => {
        onSetExpanded(false);
        onOpenSettings();
      },
    },
    {
      key: 'settings',
      icon: 'cloud-outline',
      iconBg: theme.primarySoft,
      iconColor: theme.primary,
      title: 'Full Settings & Google Drive Sync',
      subtitle: 'Connect 5TB Drive, sync now, backups & alarm sounds',
      onPress: () => {
        onSetExpanded(false);
        onOpenSettings();
      },
    },
    {
      key: 'reminders',
      icon: 'alarm-outline',
      iconBg: theme.warningSoft,
      iconColor: theme.warning,
      title: 'TA Biometric & Daily Reminders',
      subtitle: `${activeRems} active alert${activeRems === 1 ? '' : 's'} • ${pendingHw} pending homework`,
      onPress: () => {
        onSetExpanded(false);
        onSelectTab('focus');
      },
    },
    {
      key: 'subjects',
      icon: 'school-outline',
      iconBg: theme.accentSoft,
      iconColor: theme.accent,
      title: 'Subjects & Attendance Overview',
      subtitle: `${data.subjects.length} courses/duties • ${data.notes.length} notes saved`,
      onPress: () => {
        onSetExpanded(false);
        onSelectTab('subjects');
      },
    },
    {
      key: 'vault',
      icon: 'shield-checkmark-outline',
      iconBg: theme.successSoft,
      iconColor: theme.success,
      title: 'Encrypted Personal Vault',
      subtitle: `${data.vaultDocs.length} AES-256 doc${data.vaultDocs.length === 1 ? '' : 's'} • Face ID / PIN`,
      onPress: () => {
        onSetExpanded(false);
        onSelectTab('vault');
      },
    },
    {
      key: 'logout',
      icon: 'log-out-outline',
      iconBg: theme.dangerSoft,
      iconColor: theme.danger,
      title: isGuest ? 'Log Out of Guest Mode' : 'Log Out / Switch Google Account',
      subtitle: 'Returns to Sign-In screen (local data stays safe)',
      danger: true,
      onPress: handleLogout,
    },
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Dimmed backdrop when expanded */}
      {expanded ? (
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => onSetExpanded(false)} />
        </Animated.View>
      ) : null}

      {/* Docked Bottom Container (Sheet + Pinned Bottom Navbar) */}
      <View
        style={[
          styles.anchor,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        ]}
      >
        {/* Expandable Google-Maps-style Drawer ABOVE the Navbar */}
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              height: sheetHeight,
              backgroundColor: theme.surface,
            },
          ]}
        >
          {/* Sheet Header */}
          <View {...pan.panHandlers} style={styles.sheetHead}>
            <View>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>You &amp; Quick Menu</Text>
              <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
                Swipe down or tap a tab to collapse
              </Text>
            </View>
            <TouchableOpacity
              onPress={async () => {
                const ok = await sendInstantTestNotification();
                showToast(ok ? 'Test alert firing in 2s!' : 'Enable notifications in iOS Settings.');
              }}
              style={[styles.bellBtn, { backgroundColor: theme.surfaceAlt }]}
            >
              <Ionicons name="notifications-outline" size={19} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Horizontal Quick Pills (just like Google Maps Saved / Reviewed / Area) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillStrip}
            style={{ maxHeight: 42, marginBottom: 6 }}
          >
            <TouchableOpacity
              onPress={() => {
                onSetExpanded(false);
                onOpenSearch();
              }}
              style={[styles.qPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.borderLight }]}
            >
              <Ionicons name="search" size={14} color={theme.text} />
              <Text style={[styles.qPillTxt, { color: theme.text }]}>Search</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                onSetExpanded(false);
                onOpenCapture();
              }}
              style={[styles.qPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.borderLight }]}
            >
              <Ionicons name="add-circle-outline" size={14} color={theme.primary} />
              <Text style={[styles.qPillTxt, { color: theme.primary }]}>Quick Add</Text>
            </TouchableOpacity>
            {(['system', 'light', 'dark'] as const).map((mode) => {
              const active = data.settings.theme === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    updateSettings({ theme: mode });
                  }}
                  style={[
                    styles.qPill,
                    {
                      backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.borderLight,
                    },
                  ]}
                >
                  <Ionicons
                    name={mode === 'dark' ? 'moon-outline' : mode === 'light' ? 'sunny-outline' : 'contrast-outline'}
                    size={13}
                    color={active ? theme.primary : theme.textSecondary}
                  />
                  <Text style={[styles.qPillTxt, { color: active ? theme.primary : theme.textSecondary }]}>
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* List Rows (Google Maps "You" layout) */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10 }}>
            {rows.map((r, idx) => (
              <TouchableOpacity
                key={r.key}
                activeOpacity={0.7}
                onPress={r.onPress}
                style={[
                  styles.listRow,
                  idx < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.borderLight },
                ]}
              >
                <View style={[styles.rowIcon, { backgroundColor: r.iconBg }]}>
                  <Ionicons name={r.icon} size={19} color={r.iconColor} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowTitle, { color: r.danger ? theme.danger : theme.text }]}
                  >
                    {r.title}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 1 }}>
                    {r.subtitle}
                  </Text>
                </View>
                {r.badge ? (
                  <Badge label={r.badge.label} bg={r.badge.bg} fg={r.badge.fg} />
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Animated.View>

        {/* Grab Handle Strip RIGHT above the flush bottom navbar */}
        <View {...pan.panHandlers}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onSetExpanded(!expanded);
            }}
            style={styles.grabArea}
          >
            <View style={[styles.grabPill, { backgroundColor: theme.border }]} />
          </TouchableOpacity>

          {/* Pinned Flush Bottom Navbar (EXACTLY like Google Maps!) */}
          <View
            style={[
              styles.navbar,
              { paddingBottom: Math.max(10, insets.bottom) },
            ]}
          >
            {DOCK_TABS.map((t) => {
              const active = !expanded && activeTab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  activeOpacity={0.72}
                  onPress={() => {
                    if (expanded) onSetExpanded(false);
                    onSelectTab(t.key);
                  }}
                  style={styles.tabBtn}
                >
                  <View
                    style={[
                      styles.tabPill,
                      active && { backgroundColor: theme.primarySoft },
                    ]}
                  >
                    <Ionicons
                      name={active ? t.activeIcon : t.icon}
                      size={20}
                      color={active ? theme.primary : theme.textMuted}
                    />
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tabLbl,
                      {
                        color: active ? theme.primary : theme.textMuted,
                        fontWeight: active ? '800' : '600',
                      },
                    ]}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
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
  anchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  sheetContainer: {
    overflow: 'hidden',
    paddingHorizontal: 16,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 10,
  },
  sheetTitle: { fontSize: 19, fontWeight: '900', letterSpacing: -0.3 },
  sheetSub: { fontSize: 11.5, marginTop: 1 },
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 2,
  },
  qPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
  },
  qPillTxt: { fontSize: 12, fontWeight: '700' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 10,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontSize: 13.8, fontWeight: '700' },
  grabArea: {
    alignItems: 'center',
    paddingTop: 7,
    paddingBottom: 4,
  },
  grabPill: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
    paddingHorizontal: 4,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 3.5,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLbl: { fontSize: 10 },
});
