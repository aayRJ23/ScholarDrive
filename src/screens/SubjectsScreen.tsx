import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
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
import { AnimatedProgressBar, FadeSlideIn, KeyboardSafe } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { SubjectDetailModal } from '../components/SubjectDetailModal';
import { Badge, Card, Chip, EmptyState, LabeledInput, PrimaryButton, SegmentedBar } from '../components/UI';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, SUBJECT_COLORS, useLayout } from '../theme/theme';
import { DayOfWeek, ScheduleSlot, Subject } from '../types/models';
import { computeAttendanceStats } from '../utils/attendance';
import { createId } from '../utils/id';
import { DAY_SHORT, formatTime12h, isValidTime, toDateKey } from '../utils/date';

export function SubjectsScreen({ theme, onOpenDrawer }: { theme: AppTheme; onOpenDrawer?: () => void }) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const addSubject = useAppStore((s) => s.addSubject);
  const updateSubject = useAppStore((s) => s.updateSubject);
  const deleteSubject = useAppStore((s) => s.deleteSubject);
  const markAttendance = useAppStore((s) => s.markAttendance);
  const syncNow = useAppStore((s) => s.syncNow);
  const showToast = useAppStore((s) => s.showToast);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    const res = await syncNow('manual');
    setRefreshing(false);
    if (!res.ok) showToast(res.message);
  };

  const [view, setView] = useState<'profiles' | 'timetable'>('profiles');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [detailSubjectId, setDetailSubjectId] = useState<string | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'history' | 'notes' | 'tasks'>('history');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [instructor, setInstructor] = useState('');
  const [room, setRoom] = useState('');
  const [credits, setCredits] = useState('4');
  const [targetAtt, setTargetAtt] = useState('75');
  const [dailyMins, setDailyMins] = useState('45');
  const [syllabusNote, setSyllabusNote] = useState('');
  const [color, setColor] = useState(SUBJECT_COLORS[0]);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);

  // New slot form
  const [slotDay, setSlotDay] = useState<DayOfWeek>(1);
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotKind, setSlotKind] = useState<ScheduleSlot['kind']>('lecture');

  const openAdd = () => {
    setEditing(null);
    setCode('');
    setName('');
    setInstructor('');
    setRoom('');
    setCredits('4');
    setTargetAtt(String(data.settings.defaultTargetAttendance || 75));
    setDailyMins('45');
    setSyllabusNote('');
    setColor(SUBJECT_COLORS[data.subjects.length % SUBJECT_COLORS.length]);
    setSlots([]);
    setModalOpen(true);
  };

  const openEdit = (s: Subject) => {
    setEditing(s);
    setCode(s.code);
    setName(s.name);
    setInstructor(s.instructor);
    setRoom(s.room || '');
    setCredits(String(s.credits));
    setTargetAtt(String(s.targetAttendance));
    setDailyMins(String(s.dailyStudyTargetMins));
    setSyllabusNote(s.syllabusNote || '');
    setColor(s.color);
    setSlots([...s.schedule]);
    setModalOpen(true);
  };

  const addSlot = () => {
    if (!isValidTime(slotStart) || !isValidTime(slotEnd)) {
      showToast('Use HH:MM 24h format (e.g. 09:00, 14:30).');
      return;
    }
    setSlots((prev) => [
      ...prev,
      { id: createId('slot'), day: slotDay, startTime: slotStart, endTime: slotEnd, room: room || undefined, kind: slotKind },
    ]);
  };

  const save = () => {
    if (!code.trim() || !name.trim()) {
      showToast('Subject code and name are required.');
      return;
    }
    const payload = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      instructor: instructor.trim() || 'Instructor',
      room: room.trim() || undefined,
      credits: Math.max(0, parseInt(credits, 10) || 0),
      targetAttendance: Math.max(0, Math.min(100, parseInt(targetAtt, 10) || 75)),
      dailyStudyTargetMins: Math.max(0, parseInt(dailyMins, 10) || 0),
      syllabusNote: syllabusNote.trim() || undefined,
      color,
      schedule: slots,
    };
    if (editing) {
      updateSubject(editing.id, payload);
      showToast(`Updated ${payload.code}`);
    } else {
      addSubject(payload);
      showToast(`Added ${payload.code}`);
    }
    setModalOpen(false);
  };

  const confirmDelete = (s: Subject) => {
    Alert.alert('Delete Subject?', `Remove ${s.code} (${s.name}) and its attendance records?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteSubject(s.id);
          showToast(`Deleted ${s.code}`);
        },
      },
    ]);
  };

  const todayKey = toDateKey();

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
          title="Subjects"
          subtitle="Course profiles, timetable & attendance"
          action={{ label: 'Add', icon: 'add', onPress: openAdd }}
          onOpenProfile={onOpenDrawer}
          avatarLetter={data.settings.userName}
        />

        <SegmentedBar
          theme={theme}
          value={view}
          onChange={setView}
          options={[
            { key: 'profiles', label: `Profiles (${data.subjects.length})` },
            { key: 'timetable', label: 'Weekly Timetable' },
          ]}
        />

        {view === 'profiles' ? (
          data.subjects.length === 0 ? (
            <EmptyState
              theme={theme}
              icon="book-outline"
              title="No subjects yet"
              subtitle="Add each course or TA duty profile with weekly timings and daily study target."
              actionLabel="Add First Subject"
              onAction={openAdd}
            />
          ) : (
            <View style={isTablet ? styles.gridTablet : undefined}>
              {data.subjects.map((s) => {
                const stats = computeAttendanceStats(data.attendance, s.id, s.targetAttendance || 75);
                const pendingHw = data.homework.filter((h) => h.subjectId === s.id && !h.completed).length;
                const studyMinsToday = Math.round(
                  data.timerSessions
                    .filter((t) => t.subjectId === s.id && t.completedAt.startsWith(todayKey) && t.mode !== 'break')
                    .reduce((acc, t) => acc + t.durationSec, 0) / 60
                );
                const statusColor =
                  stats.status === 'danger'
                    ? theme.danger
                    : stats.status === 'borderline'
                      ? theme.warning
                      : theme.success;

                return (
                  <FadeSlideIn key={s.id} delayMs={Math.min(200, data.subjects.indexOf(s) * 45)} style={isTablet ? { width: '48.8%' } : undefined}>
                  <Card
                    theme={theme}
                    style={[
                      styles.subCard,
                      { borderTopColor: s.color, borderTopWidth: 4 },
                    ]}
                    onPress={() => {
                      setDetailInitialTab('history');
                      setDetailSubjectId(s.id);
                    }}
                  >
                    <View style={styles.subTop}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[styles.code, { color: s.color }]}>{s.code}</Text>
                          {s.credits > 0 ? (
                            <Badge label={`${s.credits} CR`} bg={theme.surfaceAlt} fg={theme.textMuted} />
                          ) : (
                            <Badge label="DUTY / ROUTINE" bg={theme.warningSoft} fg={theme.warning} />
                          )}
                        </View>
                        <Text style={[styles.subName, { color: theme.text }]}>{s.name}</Text>
                        <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                          {s.instructor}
                          {s.room ? ` • ${s.room}` : ''}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <TouchableOpacity onPress={() => openEdit(s)}>
                          <Ionicons name="create-outline" size={20} color={theme.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => confirmDelete(s)}>
                          <Ionicons name="trash-outline" size={19} color={theme.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Weekly schedule chips */}
                    <View style={styles.slotRow}>
                      {s.schedule.length === 0 ? (
                        <Text style={{ fontSize: 11.5, color: theme.textMuted }}>No weekly slots set — tap edit</Text>
                      ) : (
                        s.schedule.map((sl) => (
                          <View key={sl.id} style={[styles.slotChip, { backgroundColor: theme.surfaceAlt }]}>
                            <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textSecondary }}>
                              {DAY_SHORT[sl.day]} {sl.startTime}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>

                    {/* Attendance progress */}
                    <View style={[styles.attBox, { backgroundColor: theme.surfaceAlt }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 5 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: statusColor, flexShrink: 1 }}>
                          Attendance: {stats.totalHeld > 0 ? `${stats.percentage.toFixed(1)}%` : '—'} ({stats.present}/{stats.totalHeld})
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 5 }}>
                          <TouchableOpacity
                            onPress={() => {
                              markAttendance(s.id, todayKey, 'present');
                              showToast(`${s.code}: +1 Present`);
                            }}
                            style={[styles.miniBtn, { backgroundColor: theme.success }]}
                          >
                            <Text style={styles.miniBtnTxt}>+P</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => {
                              markAttendance(s.id, todayKey, 'absent');
                              showToast(`${s.code}: +1 Absent`);
                            }}
                            style={[styles.miniBtn, { backgroundColor: theme.danger }]}
                          >
                            <Text style={styles.miniBtnTxt}>+A</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <AnimatedProgressBar
                        progress={stats.totalHeld > 0 ? stats.percentage / 100 : 1}
                        trackColor={theme.border}
                        fillColor={statusColor}
                        height={5.5}
                      />
                      <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 4 }}>{stats.message}</Text>
                    </View>

                    <View style={styles.metaStrip}>
                      <Text style={{ fontSize: 11.5, color: theme.textSecondary, fontWeight: '600' }}>
                        Pending HW: {pendingHw}
                      </Text>
                      {s.dailyStudyTargetMins > 0 ? (
                        <Text style={{ fontSize: 11.5, color: theme.primary, fontWeight: '700' }}>
                          Today Study: {studyMinsToday}/{s.dailyStudyTargetMins} min
                        </Text>
                      ) : null}
                    </View>
                    {s.dailyStudyTargetMins > 0 ? (
                      <View style={{ marginTop: 5 }}>
                        <AnimatedProgressBar
                          progress={Math.min(1, studyMinsToday / s.dailyStudyTargetMins)}
                          trackColor={theme.surfaceAlt}
                          fillColor={studyMinsToday >= s.dailyStudyTargetMins ? theme.success : s.color}
                          height={5}
                        />
                      </View>
                    ) : null}
                    {s.syllabusNote ? (
                      <Text numberOfLines={2} style={{ fontSize: 11, color: theme.textMuted, marginTop: 4 }}>
                        {s.syllabusNote}
                      </Text>
                    ) : null}
                    <View style={styles.hubLinkRow}>
                      <TouchableOpacity
                        style={[styles.hubBtn, { backgroundColor: theme.surfaceAlt }]}
                        onPress={() => {
                          setDetailInitialTab('history');
                          setDetailSubjectId(s.id);
                        }}
                      >
                        <Ionicons name="time-outline" size={13} color={theme.primary} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primary }}>
                          History ({data.attendance.filter((a) => a.subjectId === s.id).length})
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.hubBtn, { backgroundColor: theme.surfaceAlt }]}
                        onPress={() => {
                          setDetailInitialTab('notes');
                          setDetailSubjectId(s.id);
                        }}
                      >
                        <Ionicons name="document-text-outline" size={13} color={theme.accent} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent }}>
                          Notes ({data.notes.filter((n) => n.subjectId === s.id).length})
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </Card>
                  </FadeSlideIn>
                );
              })}
            </View>
          )
        ) : (
          // Weekly Timetable View
          ([1, 2, 3, 4, 5, 6, 0] as DayOfWeek[]).map((day) => {
            const entries = data.subjects
              .flatMap((s) => s.schedule.filter((sl) => sl.day === day).map((sl) => ({ s, sl })))
              .sort((a, b) => a.sl.startTime.localeCompare(b.sl.startTime));
            return (
              <Card key={day} theme={theme} style={{ marginBottom: 8 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary, marginBottom: 6 }}>
                  {DAY_SHORT[day]}
                </Text>
                {entries.length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>Free day / self-study</Text>
                ) : (
                  entries.map(({ s, sl }) => (
                    <View key={sl.id} style={styles.ttRow}>
                      <View style={[styles.dot, { backgroundColor: s.color }]} />
                      <Text style={{ width: 84, fontSize: 11.5, fontWeight: '700', color: theme.textSecondary }}>
                        {sl.startTime}–{sl.endTime}
                      </Text>
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 12.5, fontWeight: '700', color: theme.text }}>
                        {s.code} • {s.name}
                      </Text>
                      {sl.room ? <Text style={{ fontSize: 11, color: theme.textMuted }}>{sl.room}</Text> : null}
                    </View>
                  ))
                )}
              </Card>
            );
          })
        )}
        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Subject Hub Modal (Class History, Extra Classes, Subject Notes & Tasks) */}
      <SubjectDetailModal
        subject={data.subjects.find((x) => x.id === detailSubjectId) || null}
        theme={theme}
        initialTab={detailInitialTab}
        onClose={() => setDetailSubjectId(null)}
      />

      {/* Add/Edit Subject Modal */}
      <Modal visible={modalOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>{editing ? 'Edit Subject' : 'New Subject Profile'}</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Code" value={code} onChangeText={setCode} placeholder="CS501" />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Room" value={room} onChangeText={setRoom} placeholder="LH-101" />
              </View>
            </View>
            <LabeledInput theme={theme} label="Subject Name" value={name} onChangeText={setName} placeholder="Algorithm Design" />
            <LabeledInput theme={theme} label="Instructor / Office" value={instructor} onChangeText={setInstructor} placeholder="Prof. Name" />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Credits" value={credits} onChangeText={setCredits} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Target Att. %" value={targetAtt} onChangeText={setTargetAtt} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Daily Min" value={dailyMins} onChangeText={setDailyMins} keyboardType="numeric" />
              </View>
            </View>

            <LabeledInput theme={theme} label="Syllabus / Notes" value={syllabusNote} onChangeText={setSyllabusNote} multiline placeholder="Topics, weightage, textbook..." />

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Color Tag</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {SUBJECT_COLORS.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setColor(c)}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 0,
                    borderColor: theme.text,
                  }}
                />
              ))}
            </View>

            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 6 }}>
              Weekly Class / Duty Slots
            </Text>
            {slots.map((sl) => (
              <View key={sl.id} style={[styles.slotEditRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={{ flex: 1, color: theme.text, fontWeight: '700', fontSize: 12.5 }}>
                  {DAY_SHORT[sl.day]} • {sl.startTime}–{sl.endTime} ({sl.kind})
                </Text>
                <TouchableOpacity onPress={() => setSlots((p) => p.filter((x) => x.id !== sl.id))}>
                  <Ionicons name="close-circle" size={20} color={theme.danger} />
                </TouchableOpacity>
              </View>
            ))}

            <Card theme={theme} style={{ marginTop: 6, marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
                {([1, 2, 3, 4, 5, 6, 0] as DayOfWeek[]).map((d) => (
                  <Chip key={d} theme={theme} label={DAY_SHORT[d]} selected={slotDay === d} onPress={() => setSlotDay(d)} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <LabeledInput theme={theme} label="Start (HH:MM)" value={slotStart} onChangeText={setSlotStart} placeholder="09:00" />
                </View>
                <View style={{ flex: 1 }}>
                  <LabeledInput theme={theme} label="End (HH:MM)" value={slotEnd} onChangeText={setSlotEnd} placeholder="10:00" />
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
                {(['lecture', 'lab', 'tutorial', 'ta_duty', 'other'] as ScheduleSlot['kind'][]).map((k) => (
                  <Chip key={k} theme={theme} label={k.replace('_', ' ')} selected={slotKind === k} onPress={() => setSlotKind(k)} />
                ))}
              </View>
              <PrimaryButton theme={theme} label="Add Weekly Slot" icon="time-outline" variant="secondary" onPress={addSlot} />
            </Card>

            <PrimaryButton theme={theme} label={editing ? 'Save Changes' : 'Create Subject'} icon="checkmark-circle" onPress={save} />
            <View style={{ height: 30 }} />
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
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  gridTablet: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  subCard: { marginBottom: 10 },
  subTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  code: { fontSize: 12.5, fontWeight: '900' },
  subName: { fontSize: 15.5, fontWeight: '800', marginTop: 2 },
  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  slotChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  attBox: { borderRadius: 10, padding: 9, marginTop: 10 },
  miniBtn: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  miniBtnTxt: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  metaStrip: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  ttRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  slotEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  hubLinkRow: { flexDirection: 'row', gap: 8, marginTop: 9 },
  hubBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: 9,
  },
});
