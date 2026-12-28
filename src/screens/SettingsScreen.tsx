import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FadeSlideIn } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Card, Chip, LabeledInput, PrimaryButton } from '../components/UI';
import { GOOGLE_OAUTH_CONFIG } from '../config/oauth';
import { launchGoogleOAuth } from '../services/googleAuth';
import { fetchGoogleUserProfile, GOOGLE_DRIVE_SCOPES } from '../services/googleDrive';
import { sendInstantTestNotification } from '../services/notifications';
import { ALARM_SOUND_META, playAlarmSound } from '../services/sounds';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, THEME_OPTIONS, useLayout } from '../theme/theme';
import { AlarmSoundId } from '../types/models';
import { formatRelativeTime } from '../utils/date';

export function SettingsScreen({ theme, onBack }: { theme: AppTheme; onBack?: () => void }) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const signInWithGoogleAccount = useAppStore((s) => s.signInWithGoogleAccount);
  const connectGoogleAccount = useAppStore((s) => s.connectGoogleAccount);
  const logout = useAppStore((s) => s.logout);
  const disconnectGoogleAccount = useAppStore((s) => s.disconnectGoogleAccount);
  const wipeDriveAndDisconnect = useAppStore((s) => s.wipeDriveAndDisconnect);
  const syncNow = useAppStore((s) => s.syncNow);
  const cleanConflictFiles = useAppStore((s) => s.cleanConflictFiles);
  const exportFullJson = useAppStore((s) => s.exportFullJson);
  const resetAllData = useAppStore((s) => s.resetAllData);
  const showToast = useAppStore((s) => s.showToast);

  const [name, setName] = useState(data.settings.userName);
  const [inst, setInst] = useState(data.settings.institutionLabel);
  const currentEmailKey = sync.account?.email?.trim().toLowerCase() || '';
  const rememberedClientId = currentEmailKey ? sync.savedDriveLinks?.[currentEmailKey]?.clientId || '' : '';
  const [driveClientIdInput, setDriveClientIdInput] = useState(rememberedClientId);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [syncingBtn, setSyncingBtn] = useState(false);
  const [cleaningBtn, setCleaningBtn] = useState(false);
  const [wipingBtn, setWipingBtn] = useState(false);

  // Sync profile inputs whenever fresh data is fetched from Google Drive or wiped on logout.
  React.useEffect(() => {
    setName(data.settings.userName);
    setInst(data.settings.institutionLabel);
  }, [data.settings.userName, data.settings.institutionLabel]);

  // Sync the input cleanly whenever the signed-in Google account changes:
  // A NEW Google account ALWAYS starts with an EMPTY Client ID box!
  React.useEffect(() => {
    setDriveClientIdInput(rememberedClientId);
  }, [currentEmailKey, rememberedClientId]);

  // Basic login uses app's OAuth client; personal Drive sync ALWAYS uses THIS user's OWN Client ID!
  const loginClientId = GOOGLE_OAUTH_CONFIG.webClientId || '';
  const activeDriveClientId = (driveClientIdInput || rememberedClientId).trim();
  const maskedClientId = rememberedClientId
    ? `${rememberedClientId.slice(0, 12)}…${rememberedClientId.slice(-26)}`
    : '';
  const needsDriveResume = Boolean(
    sync.account?.driveConnected &&
      (sync.account.hasDriveScope === false ||
        !sync.account.accessToken ||
        Boolean(sync.account.expiresAt && sync.account.expiresAt <= Date.now() + 30_000))
  );
  const redirectUri = GOOGLE_OAUTH_CONFIG.redirectUri;

  const startOAuth = async (purpose: 'login' | 'drive') => {
    const cid = purpose === 'drive' ? activeDriveClientId : loginClientId;
    if (!cid) {
      Alert.alert(
        purpose === 'drive' ? 'Enter Your Own Client ID' : 'Google Sign-In Not Configured',
        purpose === 'drive'
          ? 'Paste YOUR OWN Google Cloud OAuth Web Client ID for this Google account to connect your personal Drive.'
          : 'Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in E:\\ScholarDrive\\.env and restart Expo.'
      );
      return;
    }
    setOauthBusy(true);
    try {
      const res = await launchGoogleOAuth({
        clientId: cid,
        scopes: purpose === 'login' ? ['openid', 'profile', 'email'] : GOOGLE_DRIVE_SCOPES,
        proxyRedirectUri: redirectUri,
        // Skip redundant account chooser list when already signed in & connecting Drive!
        loginHint: purpose === 'drive' ? sync.account?.email : undefined,
      });
      if (res.cancelled) return;
      if (!res.ok || !res.accessToken) {
        Alert.alert('Google OAuth Issue', res.error || 'Please try again.');
        return;
      }
      const profile = await fetchGoogleUserProfile(res.accessToken);
      const acc = {
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
        accessToken: res.accessToken,
        expiresAt: Date.now() + (res.expiresIn || 3600) * 1000,
      };
      if (purpose === 'login') {
        await signInWithGoogleAccount({ ...acc, driveConnected: false, hasDriveScope: false });
        showToast('Signed in with Google!');
      } else {
        await connectGoogleAccount({ ...acc, driveConnected: true, hasDriveScope: true }, cid);
        showToast('Google Drive connected & synced!');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const handleManualSync = async () => {
    setSyncingBtn(true);
    try {
      const res = await syncNow('manual');
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed — please retry.');
    } finally {
      setSyncingBtn(false);
    }
  };

  const handleCleanConflicts = async () => {
    setCleaningBtn(true);
    try {
      const res = await cleanConflictFiles();
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cleanup failed — please retry.');
    } finally {
      setCleaningBtn(false);
    }
  };

  const handleWipeDrive = () => {
    Alert.alert(
      'Delete All Drive Files & Disconnect?',
      'This PERMANENTLY deletes the ScholarDrive folder & all db_sync files from your Google Drive (other Drive files are untouched), clears all local cache, and logs you out.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Drive & Reset',
          style: 'destructive',
          onPress: async () => {
            setWipingBtn(true);
            try {
              const res = await wipeDriveAndDisconnect();
              if (!res.ok) showToast(res.message);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not wipe Drive files.');
            } finally {
              setWipingBtn(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      scrollEventThrottle={16}
      contentContainerStyle={[styles.scroll, isTablet && { paddingHorizontal: 22 }]}
    >
      <ScreenHeader
        theme={theme}
        title="Settings & Drive"
        subtitle="Account, Google Drive sync & backups"
        action={onBack ? { label: 'Done', icon: 'checkmark', onPress: onBack, variant: 'surface' } : undefined}
      />

      {/* Google Drive BYOD Card */}
      <FadeSlideIn delayMs={30} offsetY={10}>
      <Card theme={theme} style={{ marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="logo-google" size={20} color={theme.primary} />
            <Text style={{ fontSize: 15.5, fontWeight: '800', color: theme.text }}>Google Drive Sync</Text>
          </View>
          <Badge
            label={
              needsDriveResume
                ? 'LINKED'
                : sync.status.replace('_', ' ').toUpperCase()
            }
            bg={
              needsDriveResume || sync.status === 'synced'
                ? theme.successSoft
                : sync.status === 'offline' || sync.status === 'error'
                  ? theme.warningSoft
                  : theme.primarySoft
            }
            fg={
              needsDriveResume || sync.status === 'synced'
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
                <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginBottom: 4 }}>
                  Last synced: {formatRelativeTime(sync.lastSyncedAt)} • Pending changes: {sync.pendingChanges}
                </Text>
                <Text style={{ fontSize: 11, color: theme.textMuted, marginBottom: maskedClientId ? 3 : 8 }}>
                  Folder: My Drive / ScholarDrive / db_sync.json (updated in place)
                </Text>
                {maskedClientId ? (
                  <Text style={{ fontSize: 10.5, color: theme.textMuted, marginBottom: 8 }}>
                    Saved Client ID: {maskedClientId}
                  </Text>
                ) : null}
                {needsDriveResume ? (
                  <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginBottom: 6 }}>
                    Drive link is saved for this account — tap Resume Drive Sync once (no re-typing needed).
                  </Text>
                ) : sync.lastError ? (
                  <Text style={{ fontSize: 11.5, color: theme.danger, marginBottom: 6 }}>{sync.lastError}</Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  {needsDriveResume ? (
                    <PrimaryButton
                      theme={theme}
                      label={oauthBusy ? 'Resuming...' : 'Resume Drive Sync'}
                      icon="refresh-circle-outline"
                      onPress={() => startOAuth('drive')}
                      disabled={oauthBusy}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <PrimaryButton
                      theme={theme}
                      label={syncingBtn ? 'Fetching...' : 'Fetch / Sync Drive'}
                      icon="cloud-download-outline"
                      onPress={handleManualSync}
                      disabled={syncingBtn}
                      style={{ flex: 1 }}
                    />
                  )}
                  <PrimaryButton
                    theme={theme}
                    label="Unlink"
                    variant="secondary"
                    onPress={() =>
                      Alert.alert(
                        'Unlink Google Drive?',
                        `Removes the saved Drive link & Client ID for ${sync.account?.email}. Your files inside Google Drive stay untouched.`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Unlink Drive', style: 'destructive', onPress: () => disconnectGoogleAccount() },
                        ]
                      )
                    }
                  />
                </View>
                <PrimaryButton
                  theme={theme}
                  label={cleaningBtn ? 'Cleaning...' : 'Clean Old Conflict Files'}
                  icon="sparkles-outline"
                  variant="secondary"
                  onPress={handleCleanConflicts}
                  disabled={cleaningBtn}
                  style={{ marginBottom: 8 }}
                />
                <PrimaryButton
                  theme={theme}
                  label={wipingBtn ? 'Deleting from Drive...' : 'Delete Drive Files & Disconnect'}
                  icon="trash-bin-outline"
                  variant="danger"
                  onPress={handleWipeDrive}
                  disabled={wipingBtn}
                  style={{ marginBottom: 8 }}
                />
              </>
            ) : (
              <>
                <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 8, lineHeight: 17 }}>
                  Link <Text style={{ fontWeight: '800' }}>your own Google Drive</Text> using your own OAuth Client ID (least-privilege <Text style={{ fontWeight: '800' }}>drive.file</Text> scope — only sees <Text style={{ fontWeight: '800' }}>MyDrive/ScholarDrive/</Text>).
                </Text>
                <LabeledInput
                  theme={theme}
                  label="Your Google Drive OAuth Client ID"
                  value={driveClientIdInput}
                  onChangeText={setDriveClientIdInput}
                  autoCapitalize="none"
                  placeholder="xxxx.apps.googleusercontent.com"
                />
                <View style={{ backgroundColor: theme.surfaceAlt, padding: 8, borderRadius: 10, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 10.5, color: theme.textSecondary }}>
                    Redirect: {redirectUri}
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
                <PrimaryButton
                  theme={theme}
                  label={oauthBusy ? 'Connecting...' : 'Connect Google Drive'}
                  icon="cloud-upload-outline"
                  onPress={() => startOAuth('drive')}
                  disabled={oauthBusy}
                  style={{ marginBottom: 8 }}
                />
              </>
            )}

            <PrimaryButton
              theme={theme}
              label="Log Out & Clear Local Cache"
              icon="log-out-outline"
              variant="danger"
              onPress={() =>
                Alert.alert(
                  'Log Out & Clear Cache?',
                  sync.pendingChanges > 0
                    ? `You have ${sync.pendingChanges} unsynced local change(s). Logging out clears all local data & session tokens. Your saved Drive link for ${sync.account?.email} stays remembered for next time (unless you tap Unlink).`
                    : `Logging out clears all local data & session tokens on this device. Your saved Drive link for ${sync.account?.email} stays remembered (other accounts will see blank), and Drive files stay safe.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Log Out & Wipe Cache', style: 'destructive', onPress: () => logout() },
                  ]
                )
              }
            />
          </>
        ) : (
          <>
            <View style={{ backgroundColor: theme.warningSoft, padding: 11, borderRadius: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="person-outline" size={18} color={theme.warning} />
              <Text style={{ flex: 1, fontSize: 12.2, fontWeight: '700', color: theme.warning }}>
                Guest Mode (Local-Only) — Sign in with Google to unlock Drive sync.
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 10, lineHeight: 17 }}>
              Google Drive linking is only available after signing in with your Google account. Once linked, it stays connected permanently!
            </Text>
            <PrimaryButton
              theme={theme}
              label={oauthBusy ? 'Opening Google...' : 'Sign in with Google'}
              icon="logo-google"
              onPress={() => startOAuth('login')}
              disabled={oauthBusy}
              style={{ marginBottom: 8 }}
            />
            <PrimaryButton
              theme={theme}
              label="Log Out & Clear Guest Cache"
              icon="log-out-outline"
              variant="secondary"
              onPress={() =>
                Alert.alert(
                  'Log Out of Guest Mode?',
                  'Logging out permanently deletes all local guest cache on this device and returns to the Sign-In screen.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Log Out & Wipe Cache', style: 'destructive', onPress: () => logout() },
                  ]
                )
              }
            />
          </>
        )}
      </Card>
      </FadeSlideIn>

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

        <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
          Theme Gallery (Tap to Transform Entire App!)
        </Text>
        <View style={styles.themeGrid}>
          {THEME_OPTIONS.map((opt) => {
            const active = data.settings.theme === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                activeOpacity={0.78}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  updateSettings({ theme: opt.id });
                  showToast(`${opt.label} theme applied!`);
                }}
                style={[
                  styles.themeCard,
                  {
                    backgroundColor: opt.swatches[0],
                    borderColor: active ? opt.swatches[2] : theme.border,
                    borderWidth: active ? 2.5 : 1,
                  },
                ]}
              >
                <View style={styles.swatchRow}>
                  <View style={[styles.swatchDot, { backgroundColor: opt.swatches[1], borderColor: 'rgba(128,128,128,0.28)', borderWidth: 1 }]} />
                  <View style={[styles.swatchDot, { backgroundColor: opt.swatches[2], width: 22 }]} />
                  <View style={{ flex: 1 }} />
                  {active ? (
                    <Ionicons name="checkmark-circle" size={16} color={opt.swatches[2]} />
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 12.8,
                    fontWeight: '800',
                    color: opt.id === 'light' || opt.id === 'skyscanner' || opt.id === 'system' || opt.id === 'vande_bharat_light' ? '#0F172A' : '#FFFFFF',
                    marginTop: 6,
                  }}
                >
                  {opt.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 10.2,
                    fontWeight: '600',
                    color: opt.id === 'light' || opt.id === 'skyscanner' || opt.id === 'system' || opt.id === 'vande_bharat_light' ? '#475569' : '#CBD5E1',
                  }}
                >
                  {opt.tagline}
                </Text>
              </TouchableOpacity>
            );
          })}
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
        <View style={{ backgroundColor: theme.surfaceAlt, borderRadius: 10, padding: 9, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.text }}>Share-to-ScholarDrive Link (iOS Shortcuts)</Text>
            <Text numberOfLines={1} style={{ fontSize: 10.5, color: theme.textMuted }}>
              scholardrive://share?title=...&amp;text=...
            </Text>
          </View>
          <PrimaryButton
            theme={theme}
            label="Copy"
            variant="secondary"
            style={{ paddingVertical: 5, paddingHorizontal: 10 }}
            onPress={async () => {
              await Clipboard.setStringAsync('scholardrive://share?title=Shared&text=');
              showToast('Deep-link URL copied for iOS Shortcuts!');
            }}
          />
        </View>
        <PrimaryButton
          theme={theme}
          label="Factory Reset (Clear Data & Accounts)"
          icon="trash-outline"
          variant="danger"
          onPress={() =>
            Alert.alert(
              'Factory Reset Everything?',
              'This removes ALL local subjects, notes, reminders, vault docs, AND cached Google accounts/Drive links on this device so you start 100% from scratch.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Reset Everything', style: 'destructive', onPress: () => resetAllData() },
              ]
            )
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
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  themeCard: {
    width: '48.6%',
    borderRadius: 13,
    padding: 10,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
});
