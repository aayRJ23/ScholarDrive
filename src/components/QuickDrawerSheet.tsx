import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sendInstantTestNotification } from '../services/notifications';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { PressableScale } from './Motion';
import { Badge } from './UI';

const SHEET_HEIGHT = 440;

/**
 * Apple Maps-inspired draggable bottom sheet for Account, Drive, Quick Actions,
 * Theme toggle, Full Settings & Log Out (works for BOTH Guest & Google accounts!).
 */
export function QuickDrawerSheet({
  visible,
  theme,
  onClose,
  onOpenSettings,
  onOpenSearch,
  onOpenCapture,
}: {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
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

  const translateY = useRef(new Animated.Value(SHEET_HEIGHT + 60)).current;
  const backdrop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(translateY, {
          toValue: 0,
          speed: 20,
          bounciness: 5,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(translateY, {
          toValue: SHEET_HEIGHT + 60,
          duration: 210,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, backdrop, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.7) {
          onClose();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            speed: 24,
            bounciness: 6,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  if (!visible) return null;

  const isGuest = !sync.account;
  const handleLogout = () => {
    Alert.alert(
      isGuest ? 'Exit Guest Mode?' : 'Log Out?',
      isGuest
        ? 'You will return to the Sign-In screen. Your local data stays safe on this device!'
        : `Sign out of ${sync.account?.email}? Your local data stays safe — you can sign in again anytime.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isGuest ? 'Log Out (Guest)' : 'Log Out',
          style: 'destructive',
          onPress: async () => {
            onClose();
            await logout();
          },
        },
      ]
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.borderLight,
            paddingBottom: Math.max(20, insets.bottom + 8),
            transform: [{ translateY }],
          },
        ]}
      >
        {/* Drag Handle */}
        <View style={styles.handleWrap}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
        </View>

        {/* Account Summary Card */}
        <View style={[styles.accCard, { backgroundColor: theme.surfaceAlt, borderColor: theme.borderLight }]}>
          <View style={[styles.accAvatar, { backgroundColor: isGuest ? theme.warning : theme.primary }]}>
            <Ionicons name={isGuest ? 'person-outline' : 'logo-google'} size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.accName, { color: theme.text }]}>
              {sync.account ? sync.account.name : `Guest • ${data.settings.userName}`}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.textMuted }}>
              {sync.account ? sync.account.email : 'Local-only storage (no cloud account yet)'}
            </Text>
          </View>
          <Badge
            label={
              sync.account?.driveConnected
                ? 'DRIVE ✓'
                : sync.account
                  ? 'GOOGLE'
                  : 'GUEST'
            }
            bg={
              sync.account?.driveConnected
                ? theme.successSoft
                : sync.account
                  ? theme.primarySoft
                  : theme.warningSoft
            }
            fg={
              sync.account?.driveConnected
                ? theme.success
                : sync.account
                  ? theme.primary
                  : theme.warning
            }
          />
        </View>

        {/* Quick 3-Tile Action Row */}
        <View style={styles.quickGrid}>
          <PressableScale
            haptic
            onPress={() => {
              onClose();
              onOpenSearch();
            }}
            style={[styles.qTile, { backgroundColor: theme.primarySoft }]}
          >
            <Ionicons name="search" size={20} color={theme.primary} />
            <Text style={[styles.qLbl, { color: theme.primary }]}>Search</Text>
          </PressableScale>
          <PressableScale
            haptic
            onPress={() => {
              onClose();
              onOpenCapture();
            }}
            style={[styles.qTile, { backgroundColor: theme.accentSoft }]}
          >
            <Ionicons name="add-circle" size={20} color={theme.accent} />
            <Text style={[styles.qLbl, { color: theme.accent }]}>Quick Add</Text>
          </PressableScale>
          <PressableScale
            haptic
            onPress={async () => {
              const ok = await sendInstantTestNotification();
              showToast(ok ? 'Test alert firing in 2s!' : 'Enable notifications in iOS Settings.');
            }}
            style={[styles.qTile, { backgroundColor: theme.surfaceAlt }]}
          >
            <Ionicons name="notifications-outline" size={20} color={theme.text} />
            <Text style={[styles.qLbl, { color: theme.text }]}>Test Alert</Text>
          </PressableScale>
        </View>

        {/* Theme Switch Strip */}
        <View style={[styles.themeRow, { backgroundColor: theme.surfaceAlt }]}>
          <Ionicons name="contrast-outline" size={16} color={theme.textSecondary} />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.text, flex: 1 }}>Theme</Text>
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
                  styles.themePill,
                  active && { backgroundColor: theme.primary },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFF' : theme.textSecondary }}>
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Menu Actions */}
        <PressableScale
          haptic
          onPress={() => {
            onClose();
            onOpenSettings();
          }}
          style={[styles.menuRow, { borderColor: theme.borderLight }]}
        >
          <Ionicons name="cloud-outline" size={20} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.menuTitle, { color: theme.text }]}>
              Full Settings &amp; Google Drive
            </Text>
            <Text style={{ fontSize: 11, color: theme.textMuted }}>
              Connect Google Drive, backups, alarm tones &amp; profile
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </PressableScale>

        <PressableScale
          haptic
          onPress={handleLogout}
          style={[styles.logoutBtn, { backgroundColor: theme.dangerSoft }]}
        >
          <Ionicons name="log-out-outline" size={19} color={theme.danger} />
          <Text style={{ color: theme.danger, fontSize: 14, fontWeight: '800' }}>
            {isGuest ? 'Log Out of Guest Mode' : 'Log Out / Switch Google Account'}
          </Text>
        </PressableScale>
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
    backgroundColor: 'rgba(11, 25, 44, 0.45)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 18,
  },
  handleWrap: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 42, height: 5, borderRadius: 2.5 },
  accCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  accAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accName: { fontSize: 14.5, fontWeight: '800' },
  quickGrid: { flexDirection: 'row', gap: 9, marginBottom: 12 },
  qTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 4,
  },
  qLbl: { fontSize: 11.5, fontWeight: '800' },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 13,
    marginBottom: 10,
  },
  themePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  menuTitle: { fontSize: 14, fontWeight: '800' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
});
