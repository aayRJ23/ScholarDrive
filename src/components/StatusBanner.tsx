import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { AppTheme } from '../theme/theme';
import { SyncState } from '../types/models';
import { formatRelativeTime } from '../utils/date';

interface Props {
  theme: AppTheme;
  sync: SyncState;
  onPress: () => void;
}

export function StatusBanner({ theme, sync, onPress }: Props) {
  let bg = theme.surfaceAlt;
  let fg = theme.textSecondary;
  let icon: keyof typeof Ionicons.glyphMap = 'cloud-done-outline';
  let text = '';

  if (!sync.isOnline || sync.status === 'offline') {
    bg = theme.warningSoft;
    fg = theme.warning;
    icon = 'cloud-offline-outline';
    text = `Offline mode • Showing saved data${sync.pendingChanges > 0 ? ` (${sync.pendingChanges} pending sync)` : ''}`;
  } else if (sync.status === 'syncing') {
    bg = theme.primarySoft;
    fg = theme.primary;
    icon = 'sync-outline';
    text = 'Fetching / syncing with Google Drive...';
  } else if (sync.status === 'error') {
    bg = theme.dangerSoft;
    fg = theme.danger;
    icon = 'alert-circle-outline';
    text = sync.lastError?.toLowerCase().includes('expired')
      ? 'Drive session expired — tap to reconnect & fetch'
      : `Sync issue — tap to fix (${sync.pendingChanges} queued locally)`;
  } else if (sync.status === 'synced' && sync.account?.driveConnected && sync.account.hasDriveScope === false) {
    bg = theme.primarySoft;
    fg = theme.primary;
    icon = 'cloud-outline';
    text = 'Drive linked • Tap to resume automatic sync';
  } else if (sync.status === 'synced' && sync.account?.driveConnected) {
    bg = theme.successSoft;
    fg = theme.success;
    icon = 'cloud-done-outline';
    text = `Drive synced • ${formatRelativeTime(sync.lastSyncedAt)}`;
  } else if (sync.account && !sync.account.driveConnected) {
    bg = theme.primarySoft;
    fg = theme.primary;
    icon = 'logo-google';
    text = `${sync.account.email} • Tap to link Google Drive`;
  } else {
    bg = theme.primarySoft;
    fg = theme.primary;
    icon = 'phone-portrait-outline';
    text = 'Saved locally • Sign in / Connect Drive';
  }

  return (
    <TouchableOpacity activeOpacity={0.75} onPress={onPress} style={[styles.bar, { backgroundColor: bg }]}>
      {sync.status === 'syncing' ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Ionicons name={icon} size={15} color={fg} />
      )}
      <Text numberOfLines={1} style={[styles.text, { color: fg }]}>
        {text}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={fg} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginBottom: 8,
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
});
