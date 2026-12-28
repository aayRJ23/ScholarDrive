import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedSplashLoader } from './src/components/AnimatedSplashLoader';
import { AuthGateScreen } from './src/components/AuthGateScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { GlobalSearchModal } from './src/components/GlobalSearchModal';
import { PressableScale } from './src/components/Motion';
import { QuickCaptureModal } from './src/components/QuickCaptureModal';
import { QuickDrawerSheet } from './src/components/QuickDrawerSheet';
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
  const [showSplash, setShowSplash] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastPrimaryTab, setLastPrimaryTab] = useState<TabKey>('today');

  // Smooth screen transition animation on tab switch
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenSlide = useRef(new Animated.Value(0)).current;

  // Smooth toast slide-up animation
  const toastY = useRef(new Animated.Value(30)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;

  // Swipe-UP gesture on bottom floating dock opens Apple-Maps-style Settings/Account drawer!
  const dockPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -12 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -24 || g.vy < -0.45) {
          setDrawerOpen(true);
        }
      },
    })
  ).current;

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
    if (key !== 'settings') setLastPrimaryTab(key);
    setActiveTab(key);
  };

  const renderScreen = () => {
    const openDrawer = () => setDrawerOpen(true);
    switch (activeTab) {
      case 'today':
        return (
          <TodayScreen
            theme={theme}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCapture={() => setCaptureOpen(true)}
            onOpenDrawer={openDrawer}
          />
        );
      case 'subjects':
        return <SubjectsScreen theme={theme} onOpenDrawer={openDrawer} />;
      case 'calendar':
        return <CalendarScreen theme={theme} onOpenDrawer={openDrawer} />;
      case 'focus':
        return <FocusScreen theme={theme} onOpenDrawer={openDrawer} />;
      case 'vault':
        return <VaultScreen theme={theme} onOpenDrawer={openDrawer} />;
      case 'settings':
        return (
          <SettingsScreen
            theme={theme}
            onBack={!isTablet ? () => switchTab(lastPrimaryTab) : undefined}
          />
        );
    }
  };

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
                  paddingBottom: !isTablet && activeTab !== 'settings' ? 76 : 0,
                }}
              >
                {renderScreen()}
              </Animated.View>
            </View>
          </View>

          {/* Apple-Maps-Inspired Floating Pill Dock + Swipe-Up Handle (iPhone) */}
          {!isTablet && activeTab !== 'settings' ? (
            <View
              {...dockPan.panHandlers}
              style={[
                styles.dockOuter,
                { bottom: Math.max(10, insets.bottom + 2) },
              ]}
            >
              <View
                style={[
                  styles.dockCard,
                  {
                    backgroundColor: theme.isDark ? 'rgba(17, 26, 43, 0.96)' : 'rgba(255, 255, 255, 0.96)',
                    borderColor: theme.border,
                  },
                ]}
              >
                {/* Swipe-Up Grab Bar → Opens Account / Drive / Full Settings Sheet */}
                <TouchableOpacity
                  onPress={() => setDrawerOpen(true)}
                  hitSlop={{ top: 10, bottom: 4, left: 40, right: 40 }}
                  style={styles.grabWrap}
                >
                  <View style={[styles.grabBar, { backgroundColor: theme.border }]} />
                </TouchableOpacity>

                <View style={styles.dockTabs}>
                  {PRIMARY_TABS.map((t) => {
                    const active = activeTab === t.key;
                    return (
                      <TouchableOpacity
                        key={t.key}
                        activeOpacity={0.72}
                        onPress={() => switchTab(t.key)}
                        style={styles.tabItem}
                      >
                        <View style={[styles.tabPill, active && { backgroundColor: theme.primarySoft }]}>
                          <Ionicons
                            name={active ? t.activeIcon : t.icon}
                            size={19}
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
          ) : null}

          {/* Animated Floating Toast */}
          {toastMessage ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.toastWrap,
                {
                  bottom: isTablet ? 28 : Math.max(98, 86 + insets.bottom),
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

          <QuickDrawerSheet
            visible={drawerOpen}
            theme={theme}
            onClose={() => setDrawerOpen(false)}
            onOpenSettings={() => switchTab('settings')}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCapture={() => setCaptureOpen(true)}
          />
          <GlobalSearchModal visible={searchOpen} theme={theme} onClose={() => setSearchOpen(false)} />
          <QuickCaptureModal visible={captureOpen} theme={theme} onClose={() => setCaptureOpen(false)} />
        </SafeAreaView>
      )}

      {/* Branded Animated Splash Loader on Launch */}
      {showSplash ? <AnimatedSplashLoader onFinish={() => setShowSplash(false)} /> : null}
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
