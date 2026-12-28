import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GOOGLE_OAUTH_CONFIG } from '../config/oauth';
import { launchGoogleOAuth } from '../services/googleAuth';
import { fetchGoogleUserProfile } from '../services/googleDrive';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { FadeSlideIn, PressableScale } from './Motion';

// Login-only scopes first — Drive sync is enabled cleanly INSIDE the app!
const LOGIN_SCOPES = ['openid', 'profile', 'email'];

/**
 * Clean, consumer-grade Sign-In Screen:
 * ONLY "Continue with Google" and "Continue as Guest" — ZERO input boxes!
 */
export function AuthGateScreen({ theme }: { theme: AppTheme }) {
  const signInWithGoogleAccount = useAppStore((s) => s.signInWithGoogleAccount);
  const completeOfflineOnboarding = useAppStore((s) => s.completeOfflineOnboarding);
  const showToast = useAppStore((s) => s.showToast);

  const [busy, setBusy] = useState(false);

  const handleContinueWithGoogle = async () => {
    const cid = GOOGLE_OAUTH_CONFIG.webClientId;
    if (!cid) {
      Alert.alert(
        'Google Sign-In Not Configured',
        'Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in E:\\ScholarDrive\\.env and restart Expo. No input is needed inside the app!'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await launchGoogleOAuth({
        clientId: cid,
        scopes: LOGIN_SCOPES,
        proxyRedirectUri: GOOGLE_OAUTH_CONFIG.redirectUri,
      });
      if (res.cancelled) return;
      if (!res.ok || !res.accessToken) {
        Alert.alert('Google Sign-In Issue', res.error || 'Please try again.');
        return;
      }
      const profile = await fetchGoogleUserProfile(res.accessToken);
      await signInWithGoogleAccount({
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
        accessToken: res.accessToken,
        expiresAt: Date.now() + (res.expiresIn || 3600) * 1000,
        driveConnected: false,
      });
      showToast(`Welcome, ${profile.name.split(' ')[0]}!`);
    } catch (err) {
      Alert.alert('Sign-in failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.navy }]}>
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
            Your Offline-First Academic OS{'\n'}Courses • Timetable • Timer • Notes • Vault
          </Text>
        </FadeSlideIn>

        <FadeSlideIn delayMs={120} offsetY={16} style={styles.featureList}>
          {[
            { icon: 'lock-closed-outline' as const, text: 'AES-256 encrypted Vault (Aadhaar, PAN, IDs)' },
            { icon: 'cloud-offline-outline' as const, text: '100% offline-first — syncs when internet returns' },
            { icon: 'logo-google' as const, text: 'Sign in once, link your own Google Drive inside' },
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
          <PressableScale
            haptic
            scaleTo={0.97}
            onPress={handleContinueWithGoogle}
            disabled={busy}
            style={styles.googleBtn}
          >
            <Ionicons name="logo-google" size={20} color="#0F172A" />
            <Text style={styles.googleBtnTxt}>{busy ? 'Opening Google...' : 'Continue with Google'}</Text>
          </PressableScale>

          <TouchableOpacity
            activeOpacity={0.72}
            onPress={async () => {
              await completeOfflineOnboarding();
              showToast('Continuing as Guest (Local-Only Mode).');
            }}
            style={styles.guestBtn}
          >
            <Text style={styles.guestTxt}>Continue as Guest</Text>
          </TouchableOpacity>
        </FadeSlideIn>

        <Text style={styles.footNote}>
          Zero fees • Log out or switch accounts anytime inside the app
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 26,
    paddingVertical: 32,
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
  logoImg: { width: '100%', height: '100%' },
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
    marginVertical: 28,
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
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 5,
  },
  googleBtnTxt: { color: '#0F172A', fontSize: 15.5, fontWeight: '800' },
  guestBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  guestTxt: { color: '#E2E8F0', fontSize: 14.5, fontWeight: '700' },
  footNote: { color: '#64748B', fontSize: 11, textAlign: 'center', marginTop: 24 },
});
