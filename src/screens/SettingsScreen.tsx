import { Ionicons } from '@expo/vector-icons';
import * as AuthSession from 'expo-auth-session';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Badge, Card, Chip, LabeledInput, PrimaryButton } from '../components/UI';
import { fetchGoogleUserProfile, GOOGLE_DRIVE_SCOPES } from '../services/googleDrive';
import { sendInstantTestNotification } from '../services/notifications';
import { ALARM_SOUND_META, playAlarmSound } from '../services/sounds';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, useLayout } from '../theme/theme';
import { AlarmSoundId } from '../types/models';
import { formatRelativeTime } from '../utils/date';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

export function SettingsScreen({ theme }: { theme: AppTheme }) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setGoogleClientIds = useAppStore((s) => s.setGoogleClientIds);
  const connectGoogleAccount = useAppStore((s) => s.connectGoogleAccount);
  const disconnectGoogleAccount = useAppStore((s) => s.disconnectGoogleAccount);
  const syncNow = useAppStore((s) => s.syncNow);
  const exportFullJson = useAppStore((s) => s.exportFullJson);
  const resetAllData = useAppStore((s) => s.resetAllData);
  const showToast = useAppStore((s) => s.showToast);

  const [name, setName] = useState(data.settings.userName);
  const [inst, setInst] = useState(data.settings.institutionLabel);
  const [iosClientId, setIosClientId] = useState(sync.googleClientIdIos || '');
  const [webClientId, setWebClientId] = useState(sync.googleClientIdWeb || '');
  const [syncingBtn, setSyncingBtn] = useState(false);

  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'scholardrive' });
  const activeClientId = Platform.OS === 'ios' ? iosClientId.trim() || webClientId.trim() : webClientId.trim() || iosClientId.trim();

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: activeClientId || 'PLACEHOLDER_CLIENT_ID',
      scopes: GOOGLE_DRIVE_SCOPES,
      responseType: AuthSession.ResponseType.Token,
      redirectUri,
      usePKCE: false,
    },
    GOOGLE_DISCOVERY
  );

  useEffect(() => {
    if (response?.type === 'success' && response.authentication?.accessToken) {
      const token = response.authentication.accessToken;
      fetchGoogleUserProfile(token)
        .then((profile) =>
          connectGoogleAccount({
            email: profile.email,
            name: profile.name,
            picture: profile.picture,
            accessToken: token,
            expiresAt: Date.now() + (response.authentication?.expiresIn || 3600) * 1000,
          })
        )
        .then(() => showToast('Google Drive connected & synced!'))
        .catch((err) => showToast(err instanceof Error ? err.message : 'Google sign-in failed.'));
    }
  }, [response, connectGoogleAccount, showToast]);

  const handleConnect = async () => {
    if (!activeClientId) {
      Alert.alert(
        'Paste Google OAuth Client ID',
        'To connect your personal Google Drive (₹0 forever!), paste your free Google Cloud OAuth Client ID below first. Step-by-step instructions are in GOOGLE_DRIVE_SETUP.md inside the repo.'
      );
      return;
    }
    setGoogleClientIds({ ios: iosClientId.trim(), web: webClientId.trim() });
    await promptAsync();
  };

  const handleManualSync = async () => {
    setSyncingBtn(true);
    const res = await syncNow('manual');
    setSyncingBtn(false);
    showToast(res.message);
  };

  return (
    <ScrollView contentContainerStyle={[styles.scroll, isTablet && { paddingHorizontal: 22 }]}>
      <Text style={[styles.title, { color: theme.text }]}>Settings &amp; Google Drive</Text>
      <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 12 }]}>
        BYOD Google Drive sync, profile, alerts &amp; backup tools
      </Text>

      {/* Google Drive BYOD Card */}
      <Card theme={theme} style={{ marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="logo-google" size={20} color={theme.primary} />
            <Text style={{ fontSize: 15.5, fontWeight: '800', color: theme.text }}>Google Drive Sync</Text>
          </View>
          <Badge
            label={sync.status.replace('_', ' ').toUpperCase()}
            bg={
              sync.status === 'synced'
                ? theme.successSoft
                : sync.status === 'offline' || sync.status === 'error'
                  ? theme.warningSoft
                  : theme.primarySoft
            }
            fg={
              sync.status === 'synced'
                ? theme.success
                : sync.status === 'offline' || sync.status === 'error'
                  ? theme.warning
                  : theme.primary
            }
          />
        </View>

        {sync.account ? (
          <>
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>{sync.account.name}</Text>
            <Text style={{ fontSize: 12, color: theme.textMuted }}>{sync.account.email}</Text>
            <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 4 }}>
              Last synced: {formatRelativeTime(sync.lastSyncedAt)} • Pending changes: {sync.pendingChanges}
            </Text>
            {sync.lastError ? (
              <Text style={{ fontSize: 11.5, color: theme.danger, marginTop: 4 }}>{sync.lastError}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <PrimaryButton
                theme={theme}
                label={syncingBtn ? 'Syncing...' : 'Sync Now'}
                icon="sync"
                onPress={handleManualSync}
                disabled={syncingBtn}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                theme={theme}
                label="Disconnect"
                variant="secondary"
                onPress={disconnectGoogleAccount}
              />
            </View>
          </>
        ) : (
          <>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 8, lineHeight: 17 }}>
              Zero server cost! Uses least-privilege <Text style={{ fontWeight: '800' }}>drive.file</Text> scope so ScholarDrive only sees its own folder (<Text style={{ fontWeight: '800' }}>MyDrive/ScholarDrive/</Text>).
            </Text>
            <LabeledInput
              theme={theme}
              label="Google iOS Client ID (optional for Expo Go)"
              value={iosClientId}
              onChangeText={setIosClientId}
              autoCapitalize="none"
              placeholder="xxxx.apps.googleusercontent.com"
            />
            <LabeledInput
              theme={theme}
              label="Google Web Client ID (recommended for Expo Go)"
              value={webClientId}
              onChangeText={setWebClientId}
              autoCapitalize="none"
              placeholder="xxxx.apps.googleusercontent.com"
            />
            <View style={{ backgroundColor: theme.surfaceAlt, padding: 9, borderRadius: 10, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text selectable style={{ flex: 1, fontSize: 10.5, color: theme.textSecondary }}>
                Redirect URI: {redirectUri}
              </Text>
              <PrimaryButton
                theme={theme}
                label="Copy"
                variant="secondary"
                style={{ paddingVertical: 6, paddingHorizontal: 10 }}
                onPress={async () => {
                  await Clipboard.setStringAsync(redirectUri);
                  showToast('Redirect URI copied!');
                }}
              />
            </View>
            <PrimaryButton
              theme={theme}
              label="Connect Google Drive"
              icon="cloud-upload-outline"
              onPress={handleConnect}
              disabled={!request && !!activeClientId}
            />
          </>
        )}
      </Card>

      {/* Profile & Preferences */}
      <Card theme={theme} style={{ marginBottom: 10 }}>
        <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text, marginBottom: 8 }}>Profile &amp; Theme</Text>
        <LabeledInput theme={theme} label="Your Name" value={name} onChangeText={setName} />
        <LabeledInput theme={theme} label="Institution / Goal Label" value={inst} onChangeText={setInst} placeholder="e.g. IIT Guwahati • MTech CSE" />
        <PrimaryButton
          theme={theme}
          label="Save Profile"
          variant="secondary"
          onPress={() => {
            updateSettings({ userName: name.trim() || 'Scholar', institutionLabel: inst.trim() || 'Academic OS' });
            showToast('Profile saved!');
          }}
          style={{ marginBottom: 10 }}
        />

        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Appearance</Text>
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          {(['system', 'light', 'dark'] as const).map((th) => (
            <Chip
              key={th}
              theme={theme}
              label={th.toUpperCase()}
              selected={data.settings.theme === th}
              onPress={() => updateSettings({ theme: th })}
            />
          ))}
        </View>

        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Default Alarm Sound</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
          {ALARM_SOUND_META.map((s) => (
            <Chip
              key={s.id}
              theme={theme}
              label={s.label}
              selected={data.settings.defaultAlarmSound === s.id}
              onPress={() => {
                updateSettings({ defaultAlarmSound: s.id as AlarmSoundId });
                playAlarmSound(s.id as AlarmSoundId, false);
              }}
            />
          ))}
        </View>

        <View style={styles.switchRow}>
          <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.text }}>Show Daily Mentor Guide Card</Text>
          <Switch
            value={data.settings.mentorEnabled}
            onValueChange={(v) => updateSettings({ mentorEnabled: v })}
          />
        </View>
      </Card>

      {/* Diagnostics & Backup */}
      <Card theme={theme} style={{ marginBottom: 10 }}>
        <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text, marginBottom: 8 }}>Reliability &amp; Backups</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <PrimaryButton
            theme={theme}
            label="Test Notification"
            icon="notifications-outline"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              const ok = await sendInstantTestNotification();
              showToast(ok ? 'Notification fires in 2 seconds!' : 'Allow notification permissions in iOS Settings.');
            }}
          />
          <PrimaryButton
            theme={theme}
            label="Copy Backup JSON"
            icon="copy-outline"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              await Clipboard.setStringAsync(exportFullJson());
              showToast('Full local backup JSON copied!');
            }}
          />
        </View>
        <PrimaryButton
          theme={theme}
          label="Reset to Clean Starter Template"
          icon="trash-outline"
          variant="danger"
          onPress={() =>
            Alert.alert('Reset All Local Data?', 'This clears all local notes, subjects, reminders & vault docs on this device.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: () => resetAllData() },
            ])
          }
        />
      </Card>

      <Text style={{ textAlign: 'center', fontSize: 11, color: theme.textMuted, marginTop: 4 }}>
        ScholarDrive v1.0.0 • Offline-First BYOD Academic OS • Built with Expo SDK 58
      </Text>
      <View style={{ height: 30 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 30 },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  sub: { fontSize: 12, marginTop: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
});
