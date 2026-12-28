import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeSlideIn, KeyboardSafe } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Card, Chip, LabeledInput, PrimaryButton } from '../components/UI';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, useLayout } from '../theme/theme';
import { CalendarEventType } from '../types/models';
import {
  DAY_SHORT,
  daysBetween,
  formatPrettyDate,
  formatTime12h,
  getDayOfWeek,
  getMonthGrid,
  isValidDateKey,
  MONTH_FULL,
  toDateKey,
} from '../utils/date';

const EVENT_TYPES: CalendarEventType[] = [
  'academic',
  'holiday',
  'exam',
  'quiz',
  'deadline',
  'ta_duty',
  'personal',
  'other',
];

export function CalendarScreen({ theme, onOpenDrawer }: { theme: AppTheme; onOpenDrawer?: () => void }) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const addCalendarEvent = useAppStore((s) => s.addCalendarEvent);
  const deleteCalendarEvent = useAppStore((s) => s.deleteCalendarEvent);
  const importAcademicBundle = useAppStore((s) => s.importAcademicBundle);
  const syncNow = useAppStore((s) => s.syncNow);
  const showToast = useAppStore((s) => s.showToast);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    const res = await syncNow('manual');
    setRefreshing(false);
    if (!res.ok) showToast(res.message);
  };

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(toDateKey());

  const [addOpen, setAddOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(toDateKey());
  const [evEndDate, setEvEndDate] = useState('');
  const [evTime, setEvTime] = useState('');
  const [evType, setEvType] = useState<CalendarEventType>('academic');
  const [evDesc, setEvDesc] = useState('');
  const [evLoc, setEvLoc] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const todayKey = toDateKey();
  const cells = useMemo(() => getMonthGrid(year, month), [year, month]);

  const eventColor = (type: CalendarEventType) => {
    switch (type) {
      case 'holiday': return theme.success;
      case 'exam': return theme.danger;
      case 'quiz': return theme.warning;
      case 'deadline': return theme.warning;
      case 'ta_duty': return '#EA580C';
      case 'personal': return '#7C3AED';
      default: return theme.primary;
    }
  };

  const eventsOnDate = (key: string) =>
    data.calendarEvents.filter((e) => e.date <= key && (e.endDate || e.date) >= key);

  const hwOnDate = (key: string) => data.homework.filter((h) => h.dueDate === key);

  const classesOnDate = (key: string) => {
    const dow = getDayOfWeek(key);
    return data.subjects
      .flatMap((s) => s.schedule.filter((sl) => sl.day === dow).map((sl) => ({ s, sl })))
      .sort((a, b) => a.sl.startTime.localeCompare(b.sl.startTime));
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const saveEvent = () => {
    if (!evTitle.trim()) {
      showToast('Enter an event/holiday title.');
      return;
    }
    if (!isValidDateKey(evDate.trim())) {
      showToast('Date must be YYYY-MM-DD (e.g. 2027-01-26).');
      return;
    }
    if (evEndDate.trim() && !isValidDateKey(evEndDate.trim())) {
      showToast('End date must be YYYY-MM-DD.');
      return;
    }
    addCalendarEvent({
      title: evTitle.trim(),
      date: evDate.trim(),
      endDate: evEndDate.trim() || undefined,
      startTime: evTime.trim() || undefined,
      type: evType,
      location: evLoc.trim() || undefined,
      description: evDesc.trim() || undefined,
    });
    setEvTitle('');
    setEvEndDate('');
    setEvTime('');
    setEvDesc('');
    setEvLoc('');
    setAddOpen(false);
    showToast('Added to live calendar!');
  };

  const runImport = () => {
    const res = importAcademicBundle(importText);
    if (res.ok) {
      setImportText('');
      setImportOpen(false);
      showToast(res.summary);
    } else {
      Alert.alert('Import Failed', res.summary);
    }
  };

  const selectedEvents = eventsOnDate(selectedDate);
  const selectedHw = hwOnDate(selectedDate);
  const selectedClasses = classesOnDate(selectedDate);
  const monthHolidays = data.calendarEvents.filter((e) => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    return (e.date.startsWith(prefix) || (e.endDate && e.endDate.startsWith(prefix))) && e.type === 'holiday';
  });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        }
        contentContainerStyle={[styles.scroll, isTablet && { paddingHorizontal: 22 }]}
      >
        <ScreenHeader
          theme={theme}
          title="Calendar"
          subtitle="Classes, exams, holidays & academic events"
          secondaryAction={{ icon: 'cloud-download-outline', onPress: () => setImportOpen(true), variant: 'surface' }}
          action={{
            label: 'Event',
            icon: 'add',
            onPress: () => {
              setEvDate(selectedDate);
              setAddOpen(true);
            },
          }}
          onOpenProfile={onOpenDrawer}
          avatarLetter={data.settings.userName}
        />

        <FadeSlideIn delayMs={30} offsetY={10}>
        <View style={isTablet ? styles.tabletRow : undefined}>
          {/* Month Grid */}
          <Card theme={theme} style={[isTablet && { flex: 1.15 }]}>
            <View style={styles.monthBar}>
              <TouchableOpacity onPress={() => shiftMonth(-1)} style={styles.navBtn}>
                <Ionicons name="chevron-back" size={20} color={theme.text} />
              </TouchableOpacity>
              <Text style={[styles.monthTxt, { color: theme.text }]}>
                {MONTH_FULL[month]} {year}
              </Text>
              <TouchableOpacity onPress={() => shiftMonth(1)} style={styles.navBtn}>
                <Ionicons name="chevron-forward" size={20} color={theme.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekRow}>
              {DAY_SHORT.map((d) => (
                <Text key={d} style={[styles.weekLbl, { color: theme.textMuted }]}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.grid}>
              {cells.map((key, idx) => {
                if (!key) return <View key={`empty_${idx}`} style={styles.cell} />;
                const dayNum = parseInt(key.slice(-2), 10);
                const isToday = key === todayKey;
                const isSel = key === selectedDate;
                const dayEvs = eventsOnDate(key);
                const dayHw = hwOnDate(key);
                const hasHoliday = dayEvs.some((e) => e.type === 'holiday');

                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setSelectedDate(key)}
                    style={[
                      styles.cell,
                      isSel && { backgroundColor: theme.primary, borderRadius: 10 },
                      !isSel && hasHoliday && { backgroundColor: theme.successSoft, borderRadius: 10 },
                      !isSel && isToday && { borderWidth: 1.5, borderColor: theme.primary, borderRadius: 10 },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: isToday || isSel ? '900' : '600',
                        color: isSel ? '#FFF' : hasHoliday ? theme.success : theme.text,
                      }}
                    >
                      {dayNum}
                    </Text>
                    <View style={styles.dotStrip}>
                      {dayEvs.slice(0, 3).map((e) => (
                        <View
                          key={e.id}
                          style={[
                            styles.dot,
                            { backgroundColor: isSel ? '#FFFFFF' : eventColor(e.type) },
                          ]}
                        />
                      ))}
                      {dayHw.length > 0 ? (
                        <View style={[styles.dot, { backgroundColor: isSel ? '#FDE68A' : theme.warning }]} />
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.legend, { borderTopColor: theme.borderLight }]}>
              <Text style={[styles.legItem, { color: theme.textMuted }]}><Text style={{ color: theme.success }}>●</Text> Holiday</Text>
              <Text style={[styles.legItem, { color: theme.textMuted }]}><Text style={{ color: theme.danger }}>●</Text> Exam</Text>
              <Text style={[styles.legItem, { color: theme.textMuted }]}><Text style={{ color: theme.warning }}>●</Text> Quiz/HW</Text>
              <Text style={[styles.legItem, { color: theme.textMuted }]}><Text style={{ color: theme.primary }}>●</Text> Academic</Text>
            </View>
          </Card>

          {/* Selected Date Detail */}
          <View style={isTablet ? { flex: 1 } : { marginTop: 12 }}>
            <Text style={[styles.dayHead, { color: theme.text }]}>
              {formatPrettyDate(selectedDate)} — {selectedDate}
            </Text>

            {selectedEvents.length === 0 && selectedHw.length === 0 && selectedClasses.length === 0 ? (
              <Card theme={theme}>
                <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                  Nothing scheduled on {selectedDate}. Tap "+ Event" to add an exam, holiday, or custom note.
                </Text>
              </Card>
            ) : null}

            {selectedEvents.map((e) => {
              const diff = daysBetween(todayKey, e.date);
              const badgeTxt = diff === 0 ? 'TODAY' : diff > 0 ? `${diff}d left` : 'Past';
              return (
              <Card
                key={e.id}
                theme={theme}
                style={{ marginBottom: 8, borderLeftWidth: 4, borderLeftColor: eventColor(e.type) }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge label={e.type.toUpperCase()} bg={theme.surfaceAlt} fg={eventColor(e.type)} />
                      <Badge
                        label={badgeTxt}
                        bg={diff === 0 ? theme.dangerSoft : diff > 0 ? theme.primarySoft : theme.surfaceAlt}
                        fg={diff === 0 ? theme.danger : diff > 0 ? theme.primary : theme.textMuted}
                      />
                    </View>
                    <Text style={{ fontSize: 14.5, fontWeight: '800', color: theme.text, marginTop: 4 }}>
                      {e.title}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 2 }}>
                      {e.endDate && e.endDate !== e.date ? `${e.date} → ${e.endDate}` : e.date}
                      {e.startTime ? ` • ${formatTime12h(e.startTime)}` : ''}
                      {e.location ? ` • ${e.location}` : ''}
                    </Text>
                    {e.description ? (
                      <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 3 }}>{e.description}</Text>
                    ) : null}
                  </View>
                  <TouchableOpacity onPress={() => deleteCalendarEvent(e.id)}>
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
              );
            })}

            {selectedHw.map((h) => (
              <Card key={h.id} theme={theme} style={{ marginBottom: 8, borderLeftWidth: 4, borderLeftColor: theme.warning }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.warning }}>HOMEWORK / TASK DUE</Text>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginTop: 2 }}>{h.title}</Text>
              </Card>
            ))}

            {selectedClasses.length > 0 ? (
              <Card theme={theme} style={{ marginBottom: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary, marginBottom: 6 }}>
                  REGULAR TIMETABLE ({DAY_SHORT[getDayOfWeek(selectedDate)]})
                </Text>
                {selectedClasses.map(({ s, sl }) => (
                  <View key={sl.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.color }} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, width: 72 }}>
                      {sl.startTime}–{sl.endTime}
                    </Text>
                    <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '700', color: theme.text }}>
                      {s.code} {s.name}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : null}

            {monthHolidays.length > 0 ? (
              <Card theme={theme} style={{ backgroundColor: theme.successSoft, borderColor: theme.success }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.success, marginBottom: 4 }}>
                  Holidays in {MONTH_FULL[month]}
                </Text>
                {monthHolidays.map((h) => (
                  <Text key={h.id} style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 2 }}>
                    • {h.date}: {h.title}
                  </Text>
                ))}
              </Card>
            ) : null}
          </View>
        </View>
        </FadeSlideIn>
        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Add Event / Holiday Modal */}
      <Modal visible={addOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAddOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>Add Calendar Event / Holiday</Text>
            <TouchableOpacity onPress={() => setAddOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <LabeledInput theme={theme} label="Title" value={evTitle} onChangeText={setEvTitle} placeholder="e.g. Midsem Exams / Republic Day" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Category</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {EVENT_TYPES.map((t) => (
                <Chip key={t} theme={theme} label={t.replace('_', ' ').toUpperCase()} selected={evType === t} color={eventColor(t)} onPress={() => setEvType(t)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Start Date" value={evDate} onChangeText={setEvDate} placeholder="YYYY-MM-DD" />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="End Date (opt.)" value={evEndDate} onChangeText={setEvEndDate} placeholder="YYYY-MM-DD" />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Time (opt.)" value={evTime} onChangeText={setEvTime} placeholder="10:00" />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Location (opt.)" value={evLoc} onChangeText={setEvLoc} placeholder="LH-101" />
              </View>
            </View>
            <LabeledInput theme={theme} label="Notes / Details" value={evDesc} onChangeText={setEvDesc} multiline placeholder="Any extra context..." />
            <PrimaryButton theme={theme} label="Save Event" icon="calendar" onPress={saveEvent} />
          </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>

      {/* Bulk JSON Import Modal */}
      <Modal visible={importOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setImportOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>Bulk Feed Academic JSON</Text>
            <TouchableOpacity onPress={() => setImportOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <Text style={{ fontSize: 12.5, color: theme.textSecondary, marginBottom: 10, lineHeight: 18 }}>
              Paste any Academic Calendar, Holiday List, Timetable, or Reminders JSON (see `data/seed_academic.json` in the repo). Everything merges cleanly without deleting your notes!
            </Text>
            <PrimaryButton
              theme={theme}
              label="Paste from Clipboard"
              icon="clipboard-outline"
              variant="secondary"
              style={{ marginBottom: 10 }}
              onPress={async () => {
                const txt = await Clipboard.getStringAsync();
                if (txt) setImportText(txt);
                else showToast('Clipboard is empty.');
              }}
            />
            <LabeledInput
              theme={theme}
              label="JSON Payload"
              value={importText}
              onChangeText={setImportText}
              multiline
              placeholder='{"calendarEvents":[{"title":"Republic Day","date":"2027-01-26","type":"holiday"}]}'
            />
            <PrimaryButton theme={theme} label="Import into Live Calendar" icon="cloud-download" onPress={runImport} />
          </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  sub: { fontSize: 12, marginTop: 1 },
  iconBtn: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  tabletRow: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  navBtn: { padding: 6 },
  monthTxt: { fontSize: 16, fontWeight: '800' },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekLbl: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285%', height: 46, alignItems: 'center', justifyContent: 'center' },
  dotStrip: { flexDirection: 'row', gap: 2, marginTop: 2, height: 6 },
  dot: { width: 4.5, height: 4.5, borderRadius: 2.25 },
  legend: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  legItem: { fontSize: 10.5, fontWeight: '600', color: '#64748B' },
  dayHead: { fontSize: 15, fontWeight: '800', marginBottom: 8 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
});
