import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardSafe } from './Motion';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { Priority } from '../types/models';
import { getDayOfWeek, nowMinutes, timeToMinutes, toDateKey } from '../utils/date';
import { Chip, LabeledInput, PrimaryButton } from './UI';

export function QuickCaptureModal({
  visible,
  theme,
  onClose,
}: {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
}) {
  const subjects = useAppStore((s) => s.data.subjects);
  const addHomework = useAppStore((s) => s.addHomework);
  const addNote = useAppStore((s) => s.addNote);
  const addReminder = useAppStore((s) => s.addReminder);
  const addCalendarEvent = useAppStore((s) => s.addCalendarEvent);
  const showToast = useAppStore((s) => s.showToast);

  // Auto-detect currently running class from timetable!
  const runningSubjectId = useMemo(() => {
    const day = getDayOfWeek();
    const now = nowMinutes();
    for (const sub of subjects) {
      for (const slot of sub.schedule) {
        if (slot.day === day && now >= timeToMinutes(slot.startTime) - 10 && now <= timeToMinutes(slot.endTime) + 10) {
          return sub.id;
        }
      }
    }
    return undefined;
  }, [subjects]);

  const [mode, setMode] = useState<'hw' | 'note' | 'reminder' | 'event'>('hw');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState(toDateKey());
  const [time, setTime] = useState('18:00');
  const [priority, setPriority] = useState<Priority>('medium');
  const [subjectId, setSubjectId] = useState<string | undefined>(runningSubjectId);

  const resetAndClose = () => {
    setTitle('');
    setBody('');
    onClose();
  };

  const handleSave = async () => {
    const t = title.trim();
    if (!t) {
      showToast('Please enter a title first.');
      return;
    }
    if (mode === 'hw') {
      addHomework({
        subjectId,
        title: t,
        description: body.trim() || undefined,
        dueDate: date || toDateKey(),
        dueTime: time,
        priority,
        category: 'homework',
      });
      showToast('Homework / task saved!');
    } else if (mode === 'note') {
      addNote({
        subjectId,
        title: t,
        content: body.trim(),
        tags: ['quick'],
        pinned: false,
        attachments: [],
      });
      showToast('Note saved!');
    } else if (mode === 'reminder') {
      await addReminder({
        title: t,
        note: body.trim() || undefined,
        category: 'custom',
        subjectId,
        date: date || toDateKey(),
        time: time || '09:00',
        repeat: 'none',
        sound: 'calm_chime',
        enabled: true,
      });
      showToast('Reminder scheduled!');
    } else {
      addCalendarEvent({
        title: t,
        date: date || toDateKey(),
        startTime: time,
        type: 'academic',
        subjectId,
        description: body.trim() || undefined,
      });
      showToast('Added to live calendar!');
    }
    resetAndClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.wrap, { backgroundColor: theme.bg }]}>
        <KeyboardSafe>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Quick Capture</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {runningSubjectId ? (
            <View style={[styles.ctxBanner, { backgroundColor: theme.accentSoft }]}>
              <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                Auto-detected active class: {subjects.find((s) => s.id === runningSubjectId)?.code}
              </Text>
            </View>
          ) : null}

          <View style={styles.rowWrap}>
            <Chip theme={theme} label="Homework / Task" selected={mode === 'hw'} onPress={() => setMode('hw')} />
            <Chip theme={theme} label="Quick Note" selected={mode === 'note'} onPress={() => setMode('note')} />
            <Chip theme={theme} label="Reminder" selected={mode === 'reminder'} onPress={() => setMode('reminder')} />
            <Chip theme={theme} label="Calendar Event" selected={mode === 'event'} onPress={() => setMode('event')} />
          </View>

          <LabeledInput
            theme={theme}
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder={
              mode === 'hw'
                ? 'e.g. Solve Graph Coloring Sheet 2'
                : mode === 'note'
                  ? 'e.g. Lecture insight on Max-Flow'
                  : mode === 'reminder'
                    ? 'e.g. Submit TA sheet / Biometric'
                    : 'e.g. Midsem Review Session'
            }
          />

          <LabeledInput
            theme={theme}
            label={mode === 'note' ? 'Note Content' : 'Details / Description (optional)'}
            value={body}
            onChangeText={setBody}
            multiline
            placeholder="Write freely — saved offline immediately & synced to Drive."
          />

          {mode !== 'note' ? (
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
              </View>
              <View style={{ flex: 1 }}>
                <LabeledInput theme={theme} label="Time (HH:MM)" value={time} onChangeText={setTime} />
              </View>
            </View>
          ) : null}

          {mode === 'hw' ? (
            <>
              <Text style={[styles.subLbl, { color: theme.textSecondary }]}>Priority</Text>
              <View style={styles.rowWrap}>
                {(['low', 'medium', 'high', 'urgent'] as Priority[]).map((p) => (
                  <Chip
                    key={p}
                    theme={theme}
                    label={p.toUpperCase()}
                    selected={priority === p}
                    color={p === 'urgent' ? theme.danger : p === 'high' ? theme.warning : theme.primary}
                    onPress={() => setPriority(p)}
                  />
                ))}
              </View>
            </>
          ) : null}

          <Text style={[styles.subLbl, { color: theme.textSecondary }]}>Link Subject (optional)</Text>
          <View style={styles.rowWrap}>
            <Chip theme={theme} label="General" selected={!subjectId} onPress={() => setSubjectId(undefined)} />
            {subjects.map((s) => (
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

          <PrimaryButton theme={theme} label="Save Instantly" icon="checkmark-circle" onPress={handleSave} style={{ marginTop: 12 }} />
        </ScrollView>
        </KeyboardSafe>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 19, fontWeight: '800' },
  ctxBanner: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, marginBottom: 10 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  subLbl: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 2 },
});
