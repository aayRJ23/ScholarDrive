import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { GlobalSearchModal } from './src/components/GlobalSearchModal';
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

const TABS: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }[] = [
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);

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
    if (!toastMessage) return;
    const t = setTimeout(() => clearToast(), 2800);
    return () => clearTimeout(t);
  }, [toastMessage, clearToast]);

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
          <View style={[styles.rail, { backgroundColor: theme.tabBg, borderRightColor: theme.borderLight }]}>
            <View style={styles.railLogo}>
              <Ionicons name="school" size={24} color={theme.primary} />
            </View>
            {TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setActiveTab(t.key)}
                  style={[styles.railItem, active && { backgroundColor: theme.primarySoft }]}
                >
                  <Ionicons name={active ? t.activeIcon : t.icon} size={22} color={active ? theme.primary : theme.textMuted} />
                  <Text style={[styles.railTxt, { color: active ? theme.primary : theme.textMuted }]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
            <View style={{ flex: 1 }} />
            <TouchableOpacity onPress={() => setSearchOpen(true)} style={styles.railItem}>
              <Ionicons name="search-outline" size={21} color={theme.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCaptureOpen(true)} style={[styles.railFab, { backgroundColor: theme.primary }]}>
              <Ionicons name="add" size={24} color="#FFF" />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Main Content */}
        <View style={styles.content}>
          <View style={{ paddingHorizontal: isTablet ? 22 : 14, paddingTop: 6 }}>
            <StatusBanner theme={theme} sync={sync} onPress={() => setActiveTab('settings')} />
          </View>
          <View style={{ flex: 1 }}>{renderScreen()}</View>
        </View>
      </View>

      {/* iPhone Bottom Tab Bar */}
      {!isTablet ? (
        <View style={[styles.tabBar, { backgroundColor: theme.tabBg, borderTopColor: theme.borderLight }]}>
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                activeOpacity={0.75}
                onPress={() => setActiveTab(t.key)}
                style={styles.tabItem}
              >
                <Ionicons
                  name={active ? t.activeIcon : t.icon}
                  size={21}
                  color={active ? theme.primary : theme.textMuted}
                />
                <Text style={[styles.tabLbl, { color: active ? theme.primary : theme.textMuted, fontWeight: active ? '800' : '600' }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* Floating Toast */}
      {toastMessage ? (
        <View pointerEvents="none" style={[styles.toastWrap, { bottom: isTablet ? 24 : 78 }]}>
          <View style={[styles.toast, { backgroundColor: theme.navy }]}>
            <Text style={styles.toastTxt}>{toastMessage}</Text>
          </View>
        </View>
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
    borderTopWidth: 1,
    paddingTop: 7,
    paddingBottom: 18,
    paddingHorizontal: 4,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLbl: { fontSize: 10 },
  rail: {
    width: 82,
    borderRightWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  railLogo: { marginBottom: 10 },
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
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    maxWidth: 420,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  toastTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
