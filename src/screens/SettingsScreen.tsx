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
import { ScreenHeader } from '../components/ScreenHeader';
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

export function SettingsScreen({ theme, onBack }: { theme: AppTheme; onBack?: () => void }) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setGoogleClientIds = useAppStore((s) => s.setGoogleClientIds);
  const setRedirectUriOverride = useAppStore((s) => s.setRedirectUriOverride);
  const signInWithGoogleAccount = useAppStore((s) => s.signInWithGoogleAccount);
  const connectGoogleAccount = useAppStore((s) => s.connectGoogleAccount);
  const logout = useAppStore((s) => s.logout);
  const disconnectGoogleAccount = useAppStore((s) => s.disconnectGoogleAccount);
  const syncNow = useAppStore((s) => s.syncNow);
  const exportFullJson = useAppStore((s) => s.exportFullJson);
  const resetAllData = useAppStore((s) => s.resetAllData);
  const showToast = useAppStore((s) => s.showToast);

  const [name, setName] = useState(data.settings.userName);
  const [inst, setInst] = useState(data.settings.institutionLabel);
  const [iosClientId, setIosClientId] = useState(sync.googleClientIdIos || '');
  const [webClientId, setWebClientId] = useState(sync.googleClientIdWeb || '');
  const [redirectUriInput, setRedirectUriInput] = useState(
    sync.redirectUriOverride || 'https://auth.expo.io/@aayushraj23/scholardrive'
  );
  const [authPurpose, setAuthPurpose] = useState<'login' | 'drive'>('drive');
  const [syncingBtn, setSyncingBtn] = useState(false);

  const redirectUri = redirectUriInput.trim() || 'https://auth.expo.io/@aayushraj23/scholardrive';
  const activeClientId = Platform.OS === 'ios' ? webClientId.trim() || iosClientId.trim() : webClientId.trim() || iosClientId.trim();

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: activeClientId || 'PLACEHOLDER_CLIENT_ID',
      scopes: authPurpose === 'login' ? ['openid', 'profile', 'email'] : GOOGLE_DRIVE_SCOPES,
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
        .then((profile) => {
          const acc = {
            email: profile.email,
            name: profile.name,
            picture: profile.picture,
            accessToken: token,
            expiresAt: Date.now() + (response.authentication?.expiresIn || 3600) * 1000,
          };
          return authPurpose === 'login'
            ? signInWithGoogleAccount({ ...acc, driveConnected: false })
            : connectGoogleAccount({ ...acc, driveConnected: true });
        })
        .then(() =>
          showToast(
            authPurpose === 'login'
              ? 'Google account linked permanently!'
              : 'Google Drive connected & synced!'
          )
        )
        .catch((err) => showToast(err instanceof Error ? err.message : 'Google sign-in failed.'));
    } else if (response?.type === 'error') {
      showToast(response.error?.description || 'OAuth error — check Client ID & Redirect URI.');
    }
  }, [response, authPurpose, signInWithGoogleAccount, connectGoogleAccount, showToast]);

  const startOAuth = async (purpose: 'login' | 'drive') => {
    if (!activeClientId) {
      Alert.alert(
        'Paste Google OAuth Client ID',
        'Paste your free Google Cloud Web Client ID below first — ScholarDrive remembers it permanently!'
      );
      return;
    }
    setAuthPurpose(purpose);
    setGoogleClientIds({ ios: iosClientId.trim(), web: webClientId.trim() });
    setRedirectUriOverride(redirectUri);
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
      <ScreenHeader
        theme={theme}
        title="Settings & Drive"
        subtitle="Account, 5TB Google Drive sync & backups"
        action={onBack ? { label: 'Done', icon: 'checkmark', onPress: onBack, variant: 'surface' } : undefined}
      />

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
            <View style={{ backgroundColor: theme.surfaceAlt, padding: 10, borderRadius: 12, marginBottom: 8 }}>
              <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.text }}>{sync.account.name}</Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>{sync.account.email}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                <Badge
                  label={sync.account.driveConnected ? 'DRIVE LINKED ✓' : 'ACCOUNT ONLY — DRIVE NOT LINKED'}
                  bg={sync.account.driveConnected ? theme.successSoft : theme.warningSoft}
                  fg={sync.account.driveConnected ? theme.success : theme.warning}
                />
              </View>
            </View>

            {sync.account.driveConnected ? (
              <>
                <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginBottom: 6 }}>
                  Last synced: {formatRelativeTime(sync.lastSyncedAt)} • Pending changes: {sync.pendingChanges}
                </Text>
                {sync.lastError ? (
                  <Text style={{ fontSize: 11.5, color: theme.danger, marginBottom: 6 }}>{sync.lastError}</Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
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
                    label="Unlink Drive"
                    variant="secondary"
                    onPress={disconnectGoogleAccount}
                  />
                </View>
              </>
            ) : (
              <PrimaryButton
                theme={theme}
                label="Connect Google Drive (5TB Sync)"
                icon="cloud-upload-outline"
                onPress={() => startOAuth('drive')}
                disabled={!request && !!activeClientId}
                style={{ marginBottom: 8 }}
              />
            )}

            <PrimaryButton
              theme={theme}
              label="Log Out / Switch Google Account"
              icon="log-out-outline"
              variant="danger"
              onPress={() =>
                Alert.alert(
                  'Log Out?',
                  'Your local notes & timetable stay safe on this device. You can sign in with any Google account or Guest anytime.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Log Out', style: 'destructive', onPress: () => logout() },
                  ]
                )
              }
            />
          </>
        ) : (
          <>
            <View style={{ backgroundColor: theme.warningSoft, padding: 10, borderRadius: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="person-outline" size={18} color={theme.warning} />
              <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: theme.warning }}>
                Currently in Guest Mode (Local-Only)
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 8, lineHeight: 17 }}>
              First sign in with Google, then link your 5TB Drive (<Text style={{ fontWeight: '800' }}>drive.file</Text> scope — only sees <Text style={{ fontWeight: '800' }}>MyDrive/ScholarDrive/</Text>).
            </Text>
            <LabeledInput
              theme={theme}
              label="Google Web Client ID (Expo Go)"
              value={webClientId}
              onChangeText={setWebClientId}
              autoCapitalize="none"
              placeholder="xxxx.apps.googleusercontent.com"
            />
            <LabeledInput
              theme={theme}
              label="Redirect URI"
              value={redirectUriInput}
              onChangeText={setRedirectUriInput}
              autoCapitalize="none"
              placeholder="https://auth.expo.io/@aayushraj23/scholardrive"
            />
            <View style={{ backgroundColor: theme.surfaceAlt, padding: 8, borderRadius: 10, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 10.5, color: theme.textSecondary }}>
                {redirectUri}
              </Text>
              <PrimaryButton
                theme={theme}
                label="Copy"
                variant="secondary"
                style={{ paddingVertical: 5, paddingHorizontal: 10 }}
                onPress={async () => {
                  await Clipboard.setStringAsync(redirectUri);
                  showToast('Redirect URI copied!');
                }}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <PrimaryButton
                theme={theme}
                label="Sign in with Google"
                icon="logo-google"
                onPress={() => startOAuth('login')}
                disabled={!request && !!activeClientId}
                style={{ flex: 1 }}
              />
            </View>
            <PrimaryButton
              theme={theme}
              label="Log Out of Guest Mode"
              icon="log-out-outline"
              variant="secondary"
              onPress={() =>
                Alert.alert(
                  'Exit Guest Mode?',
                  'Return to the Sign-In screen? Your local data stays safe on this device.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Log Out', style: 'destructive', onPress: () => logout() },
                  ]
                )
              }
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
