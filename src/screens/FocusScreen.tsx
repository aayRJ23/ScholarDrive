import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedProgressBar, FadeSlideIn, KeyboardSafe, PulseDot } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Card, Chip, EmptyState, LabeledInput, PrimaryButton, SegmentedBar } from '../components/UI';
import { cancelNotification, scheduleTimerNotification } from '../services/notifications';
import { ALARM_SOUND_META, playAlarmSound, stopAlarmSound } from '../services/sounds';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, useLayout } from '../theme/theme';
import { AlarmSoundId, DayOfWeek, Reminder, ReminderRepeat } from '../types/models';
import { DAY_SHORT, formatDuration, formatTime12h, isValidTime, toDateKey } from '../utils/date';

const PRESETS = [
  { label: '15m Sprint', mins: 15, mode: 'focus' as const },
  { label: '25m Pomodoro', mins: 25, mode: 'pomodoro' as const },
  { label: '45m Deep', mins: 45, mode: 'focus' as const },
  { label: '60m Lecture', mins: 60, mode: 'focus' as const },
  { label: '5m Break', mins: 5, mode: 'break' as const },
];

export function FocusScreen({
  theme,
  onOpenDrawer,
  initialSubTab,
}: {
  theme: AppTheme;
  onOpenDrawer?: () => void;
  initialSubTab?: 'timer' | 'reminders';
}) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const logTimerSession = useAppStore((s) => s.logTimerSession);
  const addReminder = useAppStore((s) => s.addReminder);
  const toggleReminderEnabled = useAppStore((s) => s.toggleReminderEnabled);
  const deleteReminder = useAppStore((s) => s.deleteReminder);
  const syncNow = useAppStore((s) => s.syncNow);
  const showToast = useAppStore((s) => s.showToast);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    const res = await syncNow('manual');
    setRefreshing(false);
    if (!res.ok) showToast(res.message);
  };

  const [tab, setTab] = useState<'timer' | 'reminders'>(initialSubTab || 'timer');

  useEffect(() => {
    if (initialSubTab) setTab(initialSubTab);
  }, [initialSubTab]);

  // Background-safe timestamp-based timer state
  const [selectedMins, setSelectedMins] = useState(data.settings.defaultFocusMins || 25);
  const [mode, setMode] = useState<'focus' | 'pomodoro' | 'break' | 'countdown'>('pomodoro');
  const [subjectId, setSubjectId] = useState<string | undefined>(data.subjects[0]?.id);
  const [soundId, setSoundId] = useState<AlarmSoundId>(data.settings.defaultAlarmSound || 'calm_chime');
  const [running, setRunning] = useState(false);
  const [remainingSec, setRemainingSec] = useState((data.settings.defaultFocusMins || 25) * 60);
  const [endTimestamp, setEndTimestamp] = useState<number | null>(null);
  const [ringing, setRinging] = useState(false);
  const timerNotifRef = useRef<string | undefined>(undefined);

  // Reminder modal state
  const [remOpen, setRemOpen] = useState(false);
  const [rTitle, setRTitle] = useState('');
  const [rNote, setRNote] = useState('');
  const [rCat, setRCat] = useState<Reminder['category']>('biometric');
  const [rTime, setRTime] = useState('09:30');
  const [rDate, setRDate] = useState(toDateKey());
  const [rRepeat, setRRepeat] = useState<ReminderRepeat>('weekdays');
  const [rWeekday, setRWeekday] = useState<DayOfWeek>(1);
  const [rSound, setRSound] = useState<AlarmSoundId>('urgent_alarm');

  useEffect(() => {
    if (!running || !endTimestamp) return;
    const id = setInterval(() => {
      const left = Math.max(0, Math.round((endTimestamp - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        clearInterval(id);
        setRunning(false);
        setEndTimestamp(null);
        setRinging(true);
        playAlarmSound(soundId, true);
        const sub = data.subjects.find((s) => s.id === subjectId);
        logTimerSession({
          subjectId,
          label: sub ? `${sub.code} (${selectedMins}m)` : `${selectedMins}m ${mode}`,
          mode,
          durationSec: selectedMins * 60,
        });
        showToast('Timer complete! Session logged.');
      }
    }, 500);
    return () => clearInterval(id);
  }, [running, endTimestamp, soundId, subjectId, selectedMins, mode, data.subjects, logTimerSession, showToast]);

  const startTimer = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const secs = remainingSec > 0 ? remainingSec : selectedMins * 60;
    const target = Date.now() + secs * 1000;
    setEndTimestamp(target);
    setRunning(true);
    setRinging(false);
    await cancelNotification(timerNotifRef.current);
    const sub = data.subjects.find((s) => s.id === subjectId);
    timerNotifRef.current = await scheduleTimerNotification(
      `Timer Done! (${sub?.code || 'Focus'})`,
      `Your ${selectedMins}-minute ${mode} session is complete.`,
      secs
    );
  };

  const pauseTimer = async () => {
    setRunning(false);
    setEndTimestamp(null);
    await cancelNotification(timerNotifRef.current);
    timerNotifRef.current = undefined;
  };

  const resetTimer = async (mins = selectedMins) => {
    await pauseTimer();
    stopAlarmSound();
    setRinging(false);
    setSelectedMins(mins);
    setRemainingSec(mins * 60);
  };

  const progress = Math.max(0, Math.min(1, 1 - remainingSec / Math.max(1, selectedMins * 60)));

  const saveReminder = async () => {
    if (!rTitle.trim()) {
      showToast('Enter a reminder title.');
      return;
    }
    if (!isValidTime(rTime.trim())) {
      showToast('Use 24h HH:MM format (e.g. 09:30 or 17:45).');
      return;
    }
    await addReminder({
      title: rTitle.trim(),
      note: rNote.trim() || undefined,
      category: rCat,
      time: rTime.trim(),
      date: rRepeat === 'none' ? rDate : undefined,
      repeat: rRepeat,
      weekday: rRepeat === 'weekly' ? rWeekday : undefined,
      sound: rSound,
      enabled: true,
    });
    setRTitle('');
    setRNote('');
    setRemOpen(false);
    showToast('Reminder saved & notification scheduled!');
  };

  const recentSessions = data.timerSessions.slice(0, 6);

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
          title="Timer & Alerts"
          subtitle="Study timer, alarms & biometric reminders"
          action={tab === 'reminders' ? { label: 'Alert', icon: 'add', onPress: () => setRemOpen(true) } : undefined}
          onOpenProfile={onOpenDrawer}
          avatarLetter={data.settings.userName}
        />

        <SegmentedBar
          theme={theme}
          value={tab}
          onChange={setTab}
          options={[
            { key: 'timer', label: 'Focus Timer' },
            { key: 'reminders', label: `Reminders (${data.reminders.length})` },
          ]}
        />

        {tab === 'timer' ? (
          <FadeSlideIn duration={210}>
            <Card theme={theme} style={styles.timerCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {running ? <PulseDot color={theme.success} size={8} /> : null}
                {ringing ? <PulseDot color={theme.danger} size={8} /> : null}
                <Badge
                  label={running ? 'RUNNING (BACKGROUND-SAFE)' : ringing ? 'TIME UP!' : mode.toUpperCase()}
                  bg={ringing ? theme.dangerSoft : running ? theme.successSoft : theme.primarySoft}
                  fg={ringing ? theme.danger : running ? theme.success : theme.primary}
                />
              </View>
              <Text style={[styles.clock, { color: ringing ? theme.danger : theme.text }]}>
                {formatDuration(remainingSec)}
              </Text>
              <View style={{ width: '100%', marginBottom: 14 }}>
                <AnimatedProgressBar
                  progress={progress}
                  trackColor={theme.surfaceAlt}
                  fillColor={ringing ? theme.danger : mode === 'break' ? theme.success : theme.primary}
                  height={9}
                />
              </View>

              <View style={styles.btnRow}>
                {ringing ? (
                  <PrimaryButton
                    theme={theme}
                    label="Stop Alarm"
                    icon="volume-mute"
                    variant="danger"
                    onPress={() => {
                      stopAlarmSound();
                      setRinging(false);
                      resetTimer(selectedMins);
                    }}
                    style={{ flex: 1 }}
                  />
                ) : running ? (
                  <PrimaryButton theme={theme} label="Pause" icon="pause" variant="secondary" onPress={pauseTimer} style={{ flex: 1 }} />
                ) : (
                  <PrimaryButton theme={theme} label="Start Focus" icon="play" onPress={startTimer} style={{ flex: 1 }} />
                )}
                <PrimaryButton
                  theme={theme}
                  label="Reset"
                  icon="refresh"
                  variant="secondary"
                  onPress={() => resetTimer(selectedMins)}
                />
              </View>

              {/* Presets */}
              <Text style={[styles.secMini, { color: theme.textSecondary }]}>Quick Presets</Text>
              <View style={styles.wrap}>
                {PRESETS.map((p) => (
                  <Chip
                    key={p.label}
                    theme={theme}
                    label={p.label}
                    selected={selectedMins === p.mins && mode === p.mode}
                    onPress={() => {
                      setMode(p.mode);
                      resetTimer(p.mins);
                    }}
                  />
                ))}
              </View>

              {/* Subject link */}
              <Text style={[styles.secMini, { color: theme.textSecondary }]}>Tag Subject (logs daily study goal!)</Text>
              <View style={styles.wrap}>
                <Chip theme={theme} label="General" selected={!subjectId} onPress={() => setSubjectId(undefined)} />
                {data.subjects.map((s) => (
                  <Chip
                    key={s.id}
                    theme={theme}
                    label={s.code}
                    selected={subjectId === s.id}
                    color={s.color}
                    onPress={() => setSubjectId(s.id)}
                  />
                ))}
              </View>
            </Card>

            {/* Sound Selector */}
            <Card theme={theme} style={{ marginTop: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                Alarm Sound (Tap ▶ to Preview!)
              </Text>
              {ALARM_SOUND_META.map((snd) => {
                const active = soundId === snd.id;
                return (
                  <TouchableOpacity
                    key={snd.id}
                    onPress={() => setSoundId(snd.id)}
                    style={[
                      styles.soundRow,
                      {
                        backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                        borderColor: active ? theme.primary : 'transparent',
                      },
                    ]}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={active ? theme.primary : theme.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.text }}>{snd.label}</Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>{snd.desc}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => playAlarmSound(snd.id, true)}
                      style={[styles.playPill, { backgroundColor: theme.surface }]}
                    >
                      <Ionicons name="play" size={14} color={theme.primary} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </Card>

            {/* Recent Focus Log */}
            <Card theme={theme} style={{ marginTop: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: theme.text, marginBottom: 6 }}>
                Recent Completed Sessions
              </Text>
              {recentSessions.length === 0 ? (
                <Text style={{ fontSize: 12.5, color: theme.textMuted }}>
                  Finish a session to track your per-subject daily grind!
                </Text>
              ) : (
                recentSessions.map((t) => (
                  <View key={t.id} style={styles.logRow}>
                    <Ionicons name="checkmark-circle" size={16} color={theme.success} />
                    <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '700', color: theme.text }}>{t.label}</Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>{Math.round(t.durationSec / 60)} min</Text>
                  </View>
                ))
              )}
            </Card>
          </FadeSlideIn>
        ) : (
          // Reminders Tab
          data.reminders.length === 0 ? (
            <EmptyState
              theme={theme}
              icon="alarm-outline"
              title="No reminders set"
              subtitle="Add TA biometric check-ins, exam alerts, spaced revision, or daily routines."
              actionLabel="Create Reminder"
              onAction={() => setRemOpen(true)}
            />
          ) : (
            data.reminders.map((r) => (
              <Card key={r.id} theme={theme} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge
                        label={r.category.replace('_', ' ').toUpperCase()}
                        bg={r.category === 'biometric' || r.category === 'urgent' ? theme.warningSoft : theme.primarySoft}
                        fg={r.category === 'biometric' || r.category === 'urgent' ? theme.warning : theme.primary}
                      />
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.textMuted }}>
                        {formatTime12h(r.time)} • {r.repeat === 'none' ? r.date : r.repeat}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text, marginTop: 4 }}>{r.title}</Text>
                    {r.note ? <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>{r.note}</Text> : null}
                  </View>
                  <Switch value={r.enabled} onValueChange={() => toggleReminderEnabled(r.id)} />
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert('Delete Reminder?', r.title, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => deleteReminder(r.id) },
                      ])
                    }
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            ))
          )
        )}
        <View style={{ height: 30 }} />
      </ScrollView>

      {/* New Reminder Modal */}
      <Modal visible={remOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setRemOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>New Reminder / Routine</Text>
            <TouchableOpacity onPress={() => setRemOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <LabeledInput theme={theme} label="Title" value={rTitle} onChangeText={setRTitle} placeholder="e.g. TA Biometric Check-in / Exam Prep" />
            <LabeledInput theme={theme} label="Note (optional)" value={rNote} onChangeText={setRNote} placeholder="Extra instructions..." />

            <Text style={[styles.secMini, { color: theme.textSecondary }]}>Category</Text>
            <View style={styles.wrap}>
              {(['biometric', 'ta_duty', 'exam', 'homework', 'routine', 'revision', 'urgent', 'custom'] as Reminder['category'][]).map((c) => (
                <Chip key={c} theme={theme} label={c.replace('_', ' ')} selected={rCat === c} onPress={() => setRCat(c)} />
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Time (24h HH:MM)" value={rTime} onChangeText={setRTime} placeholder="09:30" />
              </View>
              {rRepeat === 'none' ? (
                <View style={{ flex: 1 }}>
                  <LabeledInput theme={theme} label="Date (YYYY-MM-DD)" value={rDate} onChangeText={setRDate} />
                </View>
              ) : null}
            </View>

            <Text style={[styles.secMini, { color: theme.textSecondary }]}>Repeat Schedule</Text>
            <View style={styles.wrap}>
              {(['none', 'daily', 'weekdays', 'weekly'] as ReminderRepeat[]).map((rep) => (
                <Chip key={rep} theme={theme} label={rep.toUpperCase()} selected={rRepeat === rep} onPress={() => setRRepeat(rep)} />
              ))}
            </View>

            {rRepeat === 'weekly' ? (
              <View style={styles.wrap}>
                {([1, 2, 3, 4, 5, 6, 0] as DayOfWeek[]).map((d) => (
                  <Chip key={d} theme={theme} label={DAY_SHORT[d]} selected={rWeekday === d} onPress={() => setRWeekday(d)} />
                ))}
              </View>
            ) : null}

            <Text style={[styles.secMini, { color: theme.textSecondary }]}>Alarm Tone</Text>
            <View style={styles.wrap}>
              {ALARM_SOUND_META.map((s) => (
                <Chip
                  key={s.id}
                  theme={theme}
                  label={s.label}
                  selected={rSound === s.id}
                  onPress={() => {
                    setRSound(s.id);
                    playAlarmSound(s.id, false);
                  }}
                />
              ))}
            </View>

            <PrimaryButton theme={theme} label="Schedule Reminder" icon="alarm" onPress={saveReminder} style={{ marginTop: 10 }} />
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
  timerCard: { alignItems: 'center', paddingVertical: 20 },
  clock: { fontSize: 56, fontWeight: '900', letterSpacing: 1, marginVertical: 10, fontVariant: ['tabular-nums'] },
  progressTrack: { width: '100%', height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 14 },
  progressFill: { height: '100%', borderRadius: 4 },
  btnRow: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 12 },
  secMini: { fontSize: 12, fontWeight: '700', alignSelf: 'flex-start', marginTop: 8, marginBottom: 5 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start' },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    marginBottom: 6,
  },
  playPill: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
});
