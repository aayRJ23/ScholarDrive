import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { runGlobalSearch, SearchResult } from '../utils/search';
import { Badge } from './UI';

export function GlobalSearchModal({
  visible,
  theme,
  onClose,
}: {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
}) {
  const data = useAppStore((s) => s.data);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const [query, setQuery] = useState('');

  const results = useMemo(() => runGlobalSearch(data, query), [data, query]);

  const iconFor = (k: SearchResult['kind']): keyof typeof Ionicons.glyphMap => {
    switch (k) {
      case 'subject': return 'book-outline';
      case 'homework': return 'checkbox-outline';
      case 'note': return 'document-text-outline';
      case 'reminder': return 'alarm-outline';
      case 'calendar': return 'calendar-outline';
      case 'voice': return 'mic-outline';
      case 'vault': return 'lock-closed-outline';
      case 'class_log': return 'time-outline';
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.wrap, { backgroundColor: theme.bg }]}>
        <View style={styles.header}>
          <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="search" size={18} color={theme.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search subjects, HW, notes, holidays, voice, vault..."
              placeholderTextColor={theme.textMuted}
              autoFocus
              style={[styles.input, { color: theme.text }]}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={18} color={theme.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity onPress={onClose} style={styles.cancelBtn}>
            <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Done</Text>
          </TouchableOpacity>
        </View>

        {query.trim().length === 0 ? (
          <View style={styles.hintWrap}>
            <Ionicons name="sparkles-outline" size={32} color={theme.primary} />
            <Text style={[styles.hintTitle, { color: theme.text }]}>Instant Offline Global Search</Text>
            <Text style={[styles.hintSub, { color: theme.textMuted }]}>
              Try searching: "CS501", "biometric", "holiday", "FastCool", or any note / Aadhaar label.
            </Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => `${item.kind}_${item.id}`}
            contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
            ListEmptyComponent={
              <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
                No matches for "{query}".
              </Text>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  setActiveTab(item.targetTab);
                  onClose();
                }}
                style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.borderLight }]}
              >
                <View style={[styles.iconWrap, { backgroundColor: theme.primarySoft }]}>
                  <Ionicons name={iconFor(item.kind)} size={18} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.text }]}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={[styles.rowSub, { color: theme.textMuted }]}>
                    {item.subtitle}
                  </Text>
                </View>
                <Badge label={item.badge} bg={theme.surfaceAlt} fg={theme.textSecondary} />
              </TouchableOpacity>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  input: { flex: 1, fontSize: 14 },
  cancelBtn: { paddingHorizontal: 4 },
  hintWrap: { alignItems: 'center', marginTop: 64, paddingHorizontal: 32 },
  hintTitle: { fontSize: 17, fontWeight: '800', marginTop: 10 },
  hintSub: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
    marginBottom: 8,
  },
  iconWrap: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 2 },
});
