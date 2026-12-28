import { Ionicons } from '@expo/vector-icons';
import * as AuthSession from 'expo-auth-session';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchGoogleUserProfile } from '../services/googleDrive';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { FadeSlideIn, KeyboardSafe, PressableScale } from './Motion';
import { LabeledInput, PrimaryButton } from './UI';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

// Login-only scopes first — Drive permission is requested cleanly inside Settings!
const LOGIN_SCOPES = ['openid', 'profile', 'email'];
const DEFAULT_REDIRECT_URI = 'https://auth.expo.io/@aayushraj23/scholardrive';

export function AuthGateScreen({ theme }: { theme: AppTheme }) {
  const sync = useAppStore((s) => s.sync);
  const setGoogleClientIds = useAppStore((s) => s.setGoogleClientIds);
  const setRedirectUriOverride = useAppStore((s) => s.setRedirectUriOverride);
  const signInWithGoogleAccount = useAppStore((s) => s.signInWithGoogleAccount);
  const completeOfflineOnboarding = useAppStore((s) => s.completeOfflineOnboarding);
  const showToast = useAppStore((s) => s.showToast);

  const [clientId, setClientId] = useState(sync.googleClientIdWeb || '');
  const [redirectUri, setRedirectUri] = useState(sync.redirectUriOverride || DEFAULT_REDIRECT_URI);
  const [showSetup, setShowSetup] = useState(false);

  const effectiveRedirect = redirectUri.trim() || DEFAULT_REDIRECT_URI;
  const activeClientId = clientId.trim();

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: activeClientId || 'PLACEHOLDER_CLIENT_ID',
      scopes: LOGIN_SCOPES,
      responseType: AuthSession.ResponseType.Token,
      redirectUri: effectiveRedirect,
      usePKCE: false,
    },
    GOOGLE_DISCOVERY
  );

  useEffect(() => {
    if (response?.type === 'success' && response.authentication?.accessToken) {
      const token = response.authentication.accessToken;
      fetchGoogleUserProfile(token)
        .then((profile) =>
          signInWithGoogleAccount({
            email: profile.email,
            name: profile.name,
            picture: profile.picture,
            accessToken: token,
            expiresAt: Date.now() + (response.authentication?.expiresIn || 3600) * 1000,
            driveConnected: false,
          })
        )
        .then(() => showToast('Signed in! Connect Drive anytime in Drive tab.'))
        .catch((err) => Alert.alert('Sign-in failed', err instanceof Error ? err.message : 'Try again.'));
    } else if (response?.type === 'error') {
      Alert.alert(
        'Google Sign-In Error',
        response.error?.description || response.error?.message || 'Check your Client ID & Redirect URI.'
      );
    }
  }, [response, signInWithGoogleAccount, showToast]);

  const handleContinueWithGoogle = async () => {
    if (!activeClientId) {
      setShowSetup(true);
      return;
    }
    setGoogleClientIds({ web: activeClientId });
    setRedirectUriOverride(effectiveRedirect);
    await promptAsync();
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.navy }]}>
      <KeyboardSafe>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <FadeSlideIn delayMs={40} offsetY={16}>
            <View style={styles.logoWrap}>
              <Image
                source={require('../../assets/icon.png')}
                style={styles.logoImg}
                resizeMode="cover"
              />
            </View>
            <Text style={styles.brand}>ScholarDrive</Text>
            <Text style={styles.tagline}>
              Your Offline-First Academic OS{'\n'}Courses • Timetable • Timer • Vault • Own Drive
            </Text>
          </FadeSlideIn>

          <FadeSlideIn delayMs={120} offsetY={16} style={styles.featureList}>
            {[
              { icon: 'lock-closed-outline' as const, text: 'AES-256 encrypted Vault (Aadhaar, PAN, IDs)' },
              { icon: 'cloud-offline-outline' as const, text: '100% offline-first — syncs when internet returns' },
              { icon: 'logo-google' as const, text: 'Sign in with Google first, connect Drive inside' },
            ].map((f) => (
              <View key={f.text} style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name={f.icon} size={16} color="#7DD3FC" />
                </View>
                <Text style={styles.featureTxt}>{f.text}</Text>
              </View>
            ))}
          </FadeSlideIn>

          <FadeSlideIn delayMs={200} offsetY={16} style={{ width: '100%' }}>
            {/* Primary Continue with Google Button */}
            <PressableScale
              haptic
              scaleTo={0.97}
              onPress={handleContinueWithGoogle}
              disabled={!request && !!activeClientId}
              style={styles.googleBtn}
            >
              <Ionicons name="logo-google" size={20} color="#0F172A" />
              <Text style={styles.googleBtnTxt}>Continue with Google</Text>
            </PressableScale>

            {/* Guest Mode Option */}
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={async () => {
                await completeOfflineOnboarding();
                showToast('Signed in as Guest (Local-Only). Log out or link Google anytime!');
              }}
              style={styles.skipBtn}
            >
              <Text style={styles.skipTxt}>Continue as Guest (Offline Local Mode) →</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowSetup(true)}
              style={styles.setupToggle}
            >
              <Ionicons name="key-outline" size={14} color="#94A3B8" />
              <Text style={styles.setupToggleTxt}>
                {activeClientId ? 'Edit Google OAuth Client ID' : 'Set Google OAuth Client ID (One-time)'}
              </Text>
            </TouchableOpacity>
          </FadeSlideIn>

          <Text style={styles.footNote}>
            Zero monthly fees • Log out or switch accounts anytime inside the app
          </Text>
        </ScrollView>
      </KeyboardSafe>

      {/* Clean One-Time OAuth Setup Modal */}
      <Modal
        visible={showSetup}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowSetup(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0B192C' }}>
          <KeyboardSafe>
            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <Text style={{ fontSize: 19, fontWeight: '900', color: '#FFFFFF' }}>Google Sign-In Setup</Text>
                <TouchableOpacity onPress={() => setShowSetup(false)}>
                  <Text style={{ color: '#38BDF8', fontWeight: '700', fontSize: 15 }}>Done</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.setupHint}>
                Because ScholarDrive uses ₹0 Bring-Your-Own Google Cloud (no middleman server!), Google requires your free OAuth Web Client ID once. It stays saved permanently on this device!
              </Text>
              <LabeledInput
                theme={{
                  ...theme,
                  text: '#F8FAFC',
                  textSecondary: '#CBD5E1',
                  textMuted: '#64748B',
                  surfaceAlt: '#1E293B',
                  border: '#334155',
                }}
                label="Google Web Client ID"
                value={clientId}
                onChangeText={setClientId}
                autoCapitalize="none"
                placeholder="xxxx.apps.googleusercontent.com"
              />
              <LabeledInput
                theme={{
                  ...theme,
                  text: '#F8FAFC',
                  textSecondary: '#CBD5E1',
                  textMuted: '#64748B',
                  surfaceAlt: '#1E293B',
                  border: '#334155',
                }}
                label="Authorized Redirect URI"
                value={redirectUri}
                onChangeText={setRedirectUri}
                autoCapitalize="none"
                placeholder={DEFAULT_REDIRECT_URI}
              />
              <PrimaryButton
                theme={theme}
                label="Copy Redirect URI"
                icon="copy-outline"
                variant="secondary"
                style={{ backgroundColor: '#1E293B', borderColor: '#334155', marginBottom: 10 }}
                onPress={async () => {
                  await Clipboard.setStringAsync(effectiveRedirect);
                  showToast('Redirect URI copied!');
                }}
              />
              <PrimaryButton
                theme={theme}
                label="Save & Continue with Google"
                icon="logo-google"
                onPress={() => {
                  if (!clientId.trim()) {
                    showToast('Paste your Web Client ID first.');
                    return;
                  }
                  setGoogleClientIds({ web: clientId.trim() });
                  setRedirectUriOverride(effectiveRedirect);
                  setShowSetup(false);
                  setTimeout(() => {
                    promptAsync().catch(() => {});
                  }, 300);
                }}
              />
            </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  logoWrap: {
    width: 92,
    height: 92,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(125, 211, 252, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
    shadowColor: '#38BDF8',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  brand: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.6,
  },
  tagline: {
    fontSize: 13.5,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 6,
  },
  featureList: {
    width: '100%',
    marginVertical: 26,
    gap: 11,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  featureIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTxt: { flex: 1, color: '#E2E8F0', fontSize: 13, fontWeight: '600' },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingVertical: 15,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  googleBtnTxt: { color: '#0F172A', fontSize: 15.5, fontWeight: '800' },
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 13,
  },
  skipTxt: { color: '#7DD3FC', fontSize: 13, fontWeight: '700' },
  setupToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    marginTop: 2,
  },
  setupToggleTxt: { color: '#94A3B8', fontSize: 12, fontWeight: '600' },
  setupCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
    padding: 13,
    marginTop: 8,
  },
  setupHint: { color: '#CBD5E1', fontSize: 11.5, lineHeight: 16, marginBottom: 10 },
  footNote: { color: '#64748B', fontSize: 11, textAlign: 'center', marginTop: 22 },
});
