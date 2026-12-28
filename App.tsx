import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedSplashLoader } from './src/components/AnimatedSplashLoader';
import { AuthGateScreen } from './src/components/AuthGateScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { GlobalSearchModal } from './src/components/GlobalSearchModal';
import { MapsDockAndSheet } from './src/components/MapsDockAndSheet';
import { MentorChatModal } from './src/components/MentorChatModal';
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
import { useAppTheme, useLayout, THEME_OPTIONS } from './src/theme/theme';
import { TabKey } from './src/types/models';

// 5 primary floating tabs on iPhone (Apple Maps / WhatsApp style — clean & spacious!)
const PRIMARY_TABS: {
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

const IPAD_TABS: typeof PRIMARY_TABS = [
  ...PRIMARY_TABS,
  { key: 'settings', label: 'Drive', icon: 'cloud-outline', activeIcon: 'cloud' },
];

function MainShell() {
  const hydrated = useAppStore((s) => s.hydrated);
  const isInitialSyncing = useAppStore((s) => s.isInitialSyncing);
  const hydrate = useAppStore((s) => s.hydrate);
  const setOnline = useAppStore((s) => s.setOnline);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const themePref = useAppStore((s) => s.data.settings.theme);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const clearToast = useAppStore((s) => s.clearToast);

  const theme = useAppTheme(themePref);
  const { isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const [showSplash, setShowSplash] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureSeed, setCaptureSeed] = useState<{ title?: string; body?: string } | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorSeedQ, setMentorSeedQ] = useState<string | undefined>(undefined);
  const [lastPrimaryTab, setLastPrimaryTab] = useState<TabKey>('today');
  const [focusSubTab, setFocusSubTab] = useState<'timer' | 'reminders'>('timer');
  const [vaultSubSection, setVaultSubSection] = useState<'notes' | 'voice' | 'vault'>('notes');
  // Keep visited tabs mounted (UITabBarController pattern) → 0ms instant tab switches!
  const [mountedTabs, setMountedTabs] = useState<Partial<Record<TabKey, boolean>>>({ today: true });

  // Smooth screen transition animation on tab switch
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenSlide = useRef(new Animated.Value(0)).current;

  // Smooth toast slide-up animation
  const toastY = useRef(new Animated.Value(30)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    hydrate();
    initNotifications().catch(() => {});

    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setOnline(online);
    });

    // Feature #2 + #5: Foreground Drive auto-fetch AND automatic Vault lock when backgrounded!
    let lastState = AppState.currentState;
    const subAppState = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        useAppStore.getState().setVaultUnlocked(false);
      } else if (nextState === 'active' && lastState !== 'active') {
        const st = useAppStore.getState();
        const tokenValid =
          Boolean(st.sync.account?.accessToken) &&
          st.sync.account?.hasDriveScope !== false &&
          (!st.sync.account?.expiresAt || st.sync.account.expiresAt > Date.now() + 30_000);
        if (st.sync.account?.driveConnected && st.sync.isOnline && tokenValid) {
          st.syncNow('background_fetch').catch(() => {});
        }
      }
      lastState = nextState;
    });

    // Periodic Drive auto-sync (every 60s while app is active, online & linked with valid Drive scope)
    const canSyncDriveNow = () => {
      const st = useAppStore.getState();
      const tokenValid =
        Boolean(st.sync.account?.accessToken) &&
        st.sync.account?.hasDriveScope !== false &&
        (!st.sync.account?.expiresAt || st.sync.account.expiresAt > Date.now() + 30_000);
      return Boolean(st.sync.account?.driveConnected && st.sync.isOnline && tokenValid);
    };

    const periodicSyncTimer = setInterval(() => {
      if (AppState.currentState === 'active' && canSyncDriveNow()) {
        useAppStore.getState().syncNow('periodic').catch(() => {});
      }
    }, 60_000);

    // Feature #6: Deep-link Share Receiver (`scholardrive://share?title=...&text=...&url=...`)
    const handleIncomingUrl = (rawUrl: string | null | undefined) => {
      if (!rawUrl || !rawUrl.toLowerCase().includes('share')) return;
      try {
        const parsed = new URL(rawUrl);
        const title = parsed.searchParams.get('title') || '';
        const text = parsed.searchParams.get('text') || '';
        const urlParam = parsed.searchParams.get('url') || '';
        const body = [text, urlParam].filter(Boolean).join('\n');
        if (title || body) {
          setCaptureSeed({ title: title || body.slice(0, 60), body });
          setCaptureOpen(true);
        }
      } catch {
        // ignore malformed deep links
      }
    };
    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const subLink = Linking.addEventListener('url', (ev) => handleIncomingUrl(ev.url));

    return () => {
      unsubNet();
      subAppState.remove();
      clearInterval(periodicSyncTimer);
      subLink.remove();
    };
  }, [hydrate, setOnline]);

  useEffect(() => {
    screenOpacity.setValue(0.6);
    screenSlide.setValue(6);
    Animated.parallel([
      Animated.timing(screenOpacity, {
        toValue: 1,
        duration: 165,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(screenSlide, {
        toValue: 0,
        duration: 175,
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
    if (key !== 'settings') setLastPrimaryTab(key);
    setMountedTabs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    setActiveTab(key);
  };

  const openMentor = (question?: string) => {
    setMentorSeedQ(question);
    setMentorOpen(true);
  };

  const renderCachedScreens = () => {
    const openDrawer = () => setDrawerOpen(true);
    const wrap = (key: TabKey, node: React.ReactNode) => {
      if (!mountedTabs[key] && activeTab !== key) return null;
      return (
        <View
          key={key}
          style={activeTab === key ? { flex: 1 } : { display: 'none' }}
        >
          {node}
        </View>
      );
    };
    return (
      <>
        {wrap('today', <TodayScreen theme={theme} onOpenSearch={() => setSearchOpen(true)} onOpenCapture={() => setCaptureOpen(true)} onOpenDrawer={openDrawer} onOpenMentor={openMentor} />)}
        {wrap('subjects', <SubjectsScreen theme={theme} onOpenDrawer={openDrawer} />)}
        {wrap('calendar', <CalendarScreen theme={theme} onOpenDrawer={openDrawer} onOpenMentor={openMentor} />)}
        {wrap('focus', <FocusScreen theme={theme} onOpenDrawer={openDrawer} initialSubTab={focusSubTab} />)}
        {wrap('vault', <VaultScreen theme={theme} onOpenDrawer={openDrawer} initialSection={vaultSubSection} />)}
        {wrap('settings', <SettingsScreen theme={theme} onBack={!isTablet ? () => switchTab(lastPrimaryTab) : undefined} />)}
      </>
    );
  };

  const handleToggleTheme = () => {
    const idx = THEME_OPTIONS.findIndex((t) => t.id === themePref);
    const next = THEME_OPTIONS[(idx + 1) % THEME_OPTIONS.length];
    updateSettings({ theme: next.id });
    showToast(`Theme: ${next.label} (${next.tagline})`);
  };

  const dockNode = (
    <MapsDockAndSheet
      theme={theme}
      activeTab={activeTab}
      expanded={drawerOpen}
      onSetExpanded={setDrawerOpen}
      onSelectTab={switchTab}
      onOpenSettings={() => switchTab('settings')}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenCapture={() => setCaptureOpen(true)}
      onOpenMentor={() => openMentor()}
      onToggleTheme={handleToggleTheme}
      currentThemeMode={themePref}
    />
  );

  if (!hydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: '#0B192C' }]}>
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={{ color: '#94A3B8', marginTop: 10, fontWeight: '600' }}>
          Loading ScholarDrive...
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {!sync.authCompleted ? (
        <AuthGateScreen theme={theme} />
      ) : (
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
                <View style={styles.railLogo}>
                  <Image
                    source={require('./assets/icon.png')}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                </View>
                {IPAD_TABS.map((t) => {
                  const active = activeTab === t.key;
                  return (
                    <PressableScale
                      key={t.key}
                      onPress={() => switchTab(t.key)}
                      scaleTo={0.93}
                      style={[styles.railItem, active && { backgroundColor: theme.primarySoft }]}
                    >
                      <Ionicons
                        name={active ? t.activeIcon : t.icon}
                        size={21}
                        color={active ? theme.primary : theme.textMuted}
                      />
                      <Text style={[styles.railTxt, { color: active ? theme.primary : theme.textMuted }]}>
                        {t.label}
                      </Text>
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
                <PressableScale onPress={() => setDrawerOpen(true)} style={styles.railItem}>
                  <Ionicons name="person-circle-outline" size={23} color={theme.textSecondary} />
                </PressableScale>
              </View>
            ) : null}

            {/* Main Content */}
            <View style={styles.content}>
              <View style={{ paddingHorizontal: isTablet ? 22 : 14, paddingTop: 6 }}>
                <StatusBanner theme={theme} sync={sync} onPress={() => setDrawerOpen(true)} />
              </View>
              <Animated.View
                style={{
                  flex: 1,
                  opacity: screenOpacity,
                  transform: [{ translateY: screenSlide }],
                  paddingBottom: !isTablet && activeTab !== 'settings' ? 86 + insets.bottom : 0,
                }}
              >
                {renderCachedScreens()}
              </Animated.View>
            </View>
          </View>

          {/* Google-Maps-Style Flush Bottom Navbar + Upward-Sliding 5-Col Grid Panel (iPhone) */}
          {!isTablet && activeTab !== 'settings' ? dockNode : null}

          {/* Animated Floating Toast */}
          {toastMessage ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.toastWrap,
                {
                  bottom: isTablet ? 28 : Math.max(92, 82 + insets.bottom),
                  opacity: toastOpacity,
                  transform: [{ translateY: toastY }],
                },
              ]}
            >
              <View style={[styles.toast, { backgroundColor: theme.navy, borderWidth: 1, borderColor: theme.heroBorder }]}>
                <Ionicons name="checkmark-circle" size={16} color={theme.heroAccent} />
                <Text style={styles.toastTxt}>{toastMessage}</Text>
              </View>
            </Animated.View>
          ) : null}

          {isTablet && drawerOpen ? dockNode : null}
          <MentorChatModal
            visible={mentorOpen}
            theme={theme}
            initialQuestion={mentorSeedQ}
            onClose={() => {
              setMentorOpen(false);
              setMentorSeedQ(undefined);
            }}
            onNavigateAction={(target) => {
              if (target === 'capture') setCaptureOpen(true);
              else switchTab(target);
            }}
          />
          <GlobalSearchModal visible={searchOpen} theme={theme} onClose={() => setSearchOpen(false)} />
          <QuickCaptureModal
            visible={captureOpen}
            theme={theme}
            initialTitle={captureSeed?.title}
            initialBody={captureSeed?.body}
            onClose={() => {
              setCaptureOpen(false);
              setCaptureSeed(undefined);
            }}
          />
        </SafeAreaView>
      )}

      {/* Branded Animated Splash Loader on Launch */}
      {showSplash ? <AnimatedSplashLoader onFinish={() => setShowSplash(false)} /> : null}

      {/* Smooth Google Drive Auto-Sync Overlay on initial login / app launch fetch */}
      {!showSplash && isInitialSyncing && sync.authCompleted ? (
        <View style={styles.driveSyncOverlay}>
          <View style={[styles.driveSyncCard, { backgroundColor: theme.navy, borderColor: theme.heroBorder }]}>
            <ActivityIndicator size="large" color={theme.heroAccent} />
            <Text style={styles.driveSyncTitle}>Syncing your Google Drive...</Text>
            <Text style={styles.driveSyncSub}>Fetching courses, timetable, notes &amp; tasks</Text>
          </View>
        </View>
      ) : null}
    </View>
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
  driveSyncOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 25, 44, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    zIndex: 50,
  },
  driveSyncCard: {
    width: '100%',
    maxWidth: 310,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 16,
  },
  driveSyncTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  driveSyncSub: { color: '#94A3B8', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  dockOuter: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  dockCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingBottom: 7,
    shadowColor: '#0B192C',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  grabWrap: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 3,
  },
  grabBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  dockTabs: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1.5 },
  tabPill: {
    paddingHorizontal: 14,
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
    gap: 5,
  },
  railLogo: {
    width: 44,
    height: 44,
    borderRadius: 13,
    overflow: 'hidden',
    marginBottom: 8,
  },
  railItem: {
    width: 64,
    paddingVertical: 7,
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
