import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthGateScreen } from './src/components/AuthGateScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { GlobalSearchModal } from './src/components/GlobalSearchModal';
import { PressableScale } from './src/components/Motion';
import { QuickCaptureModal } from './src/components/QuickCaptureModal';
import { StatusBanner } from './src/components/StatusBanner';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { FocusScreen } from './src/screens/FocusScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SubjectsScreen } from './src/screens/SubjectsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { initNotifications } from './src/services/notifications';
import { useAppStore } from './src/store/useAppStore';
import { useAppTheme, useLayout } from './src/theme/theme';
import { TabKey } from './src/types/models';

const TABS: {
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
  { key: 'settings', label: 'Drive', icon: 'cloud-outline', activeIcon: 'cloud' },
];

function MainShell() {
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const setOnline = useAppStore((s) => s.setOnline);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const themePref = useAppStore((s) => s.data.settings.theme);
  const sync = useAppStore((s) => s.sync);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const clearToast = useAppStore((s) => s.clearToast);

  const theme = useAppTheme(themePref);
  const { isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);

  // Smooth screen transition animation on tab switch
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenSlide = useRef(new Animated.Value(0)).current;

  // Smooth toast slide-up animation
  const toastY = useRef(new Animated.Value(30)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    hydrate();
    initNotifications().catch(() => {});

    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setOnline(online);
    });
    return () => unsub();
  }, [hydrate, setOnline]);

  useEffect(() => {
    screenOpacity.setValue(0.25);
    screenSlide.setValue(10);
    Animated.parallel([
      Animated.timing(screenOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(screenSlide, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeTab, screenOpacity, screenSlide]);

  useEffect(() => {
    if (!toastMessage) return;
    toastOpacity.setValue(0);
    toastY.setValue(24);
    Animated.parallel([
      Animated.timing(toastOpacity, { toValue: 1, duration: 190, useNativeDriver: true }),
      Animated.spring(toastY, { toValue: 0, speed: 22, bounciness: 6, useNativeDriver: true }),
    ]).start();

    const t = setTimeout(() => {
      Animated.parallel([
        Animated.timing(toastOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(toastY, { toValue: 16, duration: 180, useNativeDriver: true }),
      ]).start(() => clearToast());
    }, 2500);
    return () => clearTimeout(t);
  }, [toastMessage, clearToast, toastOpacity, toastY]);

  const switchTab = (key: TabKey) => {
    if (key === activeTab) return;
    Haptics.selectionAsync().catch(() => {});
    setActiveTab(key);
  };

  if (!hydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ color: theme.textMuted, marginTop: 10, fontWeight: '600' }}>
          Loading ScholarDrive offline database...
        </Text>
      </View>
    );
  }

  // First-time onboarding: Continue with Google (remembers permanently once linked!)
  if (!sync.authCompleted) {
    return <AuthGateScreen theme={theme} />;
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'today':
        return (
          <TodayScreen
            theme={theme}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCapture={() => setCaptureOpen(true)}
          />
        );
      case 'subjects':
        return <SubjectsScreen theme={theme} />;
      case 'calendar':
        return <CalendarScreen theme={theme} />;
      case 'focus':
        return <FocusScreen theme={theme} />;
      case 'vault':
        return <VaultScreen theme={theme} />;
      case 'settings':
        return <SettingsScreen theme={theme} />;
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <View style={[styles.layout, isTablet && { flexDirection: 'row' }]}>
        {/* iPad Left Navigation Rail */}
        {isTablet ? (
          <View
            style={[
              styles.rail,
              {
                backgroundColor: theme.tabBg,
                borderRightColor: theme.borderLight,
                paddingBottom: Math.max(14, insets.bottom),
              },
            ]}
          >
            <View style={[styles.railLogo, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="school" size={22} color={theme.primary} />
            </View>
            {TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <PressableScale
                  key={t.key}
                  onPress={() => switchTab(t.key)}
                  scaleTo={0.93}
                  style={[styles.railItem, active && { backgroundColor: theme.primarySoft }]}
                >
                  <Ionicons name={active ? t.activeIcon : t.icon} size={21} color={active ? theme.primary : theme.textMuted} />
                  <Text style={[styles.railTxt, { color: active ? theme.primary : theme.textMuted }]}>{t.label}</Text>
                </PressableScale>
              );
            })}
            <View style={{ flex: 1 }} />
            <PressableScale onPress={() => setSearchOpen(true)} style={styles.railItem}>
              <Ionicons name="search-outline" size={21} color={theme.textSecondary} />
            </PressableScale>
            <PressableScale onPress={() => setCaptureOpen(true)} haptic style={[styles.railFab, { backgroundColor: theme.primary }]}>
              <Ionicons name="add" size={24} color="#FFF" />
            </PressableScale>
          </View>
        ) : null}

        {/* Main Content with smooth screen transition */}
        <View style={styles.content}>
          <View style={{ paddingHorizontal: isTablet ? 22 : 14, paddingTop: 6 }}>
            <StatusBanner theme={theme} sync={sync} onPress={() => switchTab('settings')} />
          </View>
          <Animated.View
            style={{
              flex: 1,
              opacity: screenOpacity,
              transform: [{ translateY: screenSlide }],
            }}
          >
            {renderScreen()}
          </Animated.View>
        </View>
      </View>

      {/* iPhone Bottom Tab Bar — safe-area exact for iPhone 17 Home Indicator! */}
      {!isTablet ? (
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: theme.tabBg,
              borderTopColor: theme.borderLight,
              paddingBottom: Math.max(10, insets.bottom),
            },
          ]}
        >
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                activeOpacity={0.7}
                onPress={() => switchTab(t.key)}
                style={styles.tabItem}
              >
                <View style={[styles.tabPill, active && { backgroundColor: theme.primarySoft }]}>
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
                    { color: active ? theme.primary : theme.textMuted, fontWeight: active ? '800' : '600' },
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* Animated Floating Toast */}
      {toastMessage ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            {
              bottom: isTablet ? 28 : Math.max(76, 62 + insets.bottom),
              opacity: toastOpacity,
              transform: [{ translateY: toastY }],
            },
          ]}
        >
          <View style={[styles.toast, { backgroundColor: theme.navy }]}>
            <Ionicons name="checkmark-circle" size={16} color="#34D399" />
            <Text style={styles.toastTxt}>{toastMessage}</Text>
          </View>
        </Animated.View>
      ) : null}

      <GlobalSearchModal visible={searchOpen} theme={theme} onClose={() => setSearchOpen(false)} />
      <QuickCaptureModal visible={captureOpen} theme={theme} onClose={() => setCaptureOpen(false)} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <MainShell />
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  layout: { flex: 1 },
  content: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingHorizontal: 4,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 4,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 3.5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLbl: { fontSize: 10 },
  rail: {
    width: 82,
    borderRightWidth: 1,
    paddingTop: 14,
    alignItems: 'center',
    gap: 6,
  },
  railLogo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  railItem: {
    width: 64,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    gap: 2,
  },
  railTxt: { fontSize: 10, fontWeight: '700' },
  railFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 13,
    maxWidth: 420,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  toastTxt: { color: '#FFFFFF', fontSize: 12.8, fontWeight: '700', flexShrink: 1 },
});
