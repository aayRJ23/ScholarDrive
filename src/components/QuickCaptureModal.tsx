import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useMemo, useState } from 'react';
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
import { getDayOfWeek, isValidDateKey, isValidTime, nowMinutes, timeToMinutes, toDateKey } from '../utils/date';
import { parseQuickInput } from '../utils/smartParse';
import { Badge, Chip, LabeledInput, PrimaryButton } from './UI';

export function QuickCaptureModal({
  visible,
  theme,
  onClose,
  initialTitle,
  initialBody,
}: {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
  initialTitle?: string;
  initialBody?: string;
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

  const [smartLine, setSmartLine] = useState('');
  const [mode, setMode] = useState<'hw' | 'note' | 'reminder' | 'event'>('hw');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState(toDateKey());
  const [time, setTime] = useState('18:00');
  const [priority, setPriority] = useState<Priority>('medium');
  const [subjectId, setSubjectId] = useState<string | undefined>(runningSubjectId);

  // Pre-fill incoming shared text/URL (Feature #6)
  useEffect(() => {
    if (visible && (initialTitle || initialBody)) {
      setMode('note');
      setTitle(initialTitle || '');
      setBody(initialBody || '');
    }
  }, [visible, initialTitle, initialBody]);

  // Live 1-line smart NLP-lite parse (Feature #7)
  const parsed = useMemo(() => {
    if (!smartLine.trim()) return null;
    return parseQuickInput(smartLine, subjects);
  }, [smartLine, subjects]);

  const applyParsed = () => {
    if (!parsed) return;
    setMode(parsed.mode);
    setTitle(parsed.title);
    setDate(parsed.date);
    if (parsed.time) setTime(parsed.time);
    setPriority(parsed.priority);
    if (parsed.subjectId) setSubjectId(parsed.subjectId);
    setSmartLine('');
    showToast('Smart fields auto-filled!');
  };

  const resetAndClose = () => {
    setSmartLine('');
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
    const cleanDate = (date || toDateKey()).trim();
    const cleanTime = (time || '').trim();
    if (mode !== 'note' && !isValidDateKey(cleanDate)) {
      showToast('Use a valid date (YYYY-MM-DD).');
      return;
    }
    if (mode !== 'note' && cleanTime && !isValidTime(cleanTime)) {
      showToast('Use 24h time format (HH:MM, e.g. 09:30 or 18:00).');
      return;
    }
    if (mode === 'hw') {
      addHomework({
        subjectId,
        title: t,
        description: body.trim() || undefined,
        dueDate: cleanDate,
        dueTime: cleanTime || undefined,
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
        date: cleanDate,
        time: cleanTime || '09:00',
        repeat: 'none',
        sound: 'calm_chime',
        enabled: true,
      });
      showToast('Reminder scheduled!');
    } else {
      addCalendarEvent({
        title: t,
        date: cleanDate,
        startTime: cleanTime || undefined,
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

          {/* Feature #7: 1-Line Smart Quick-Add Parser */}
          <View style={[styles.smartBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Ionicons name="sparkles" size={14} color={theme.primary} />
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.primary }}>
                SMART 1-LINE QUICK-ADD
              </Text>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                onPress={async () => {
                  const clip = await Clipboard.getStringAsync();
                  if (clip) {
                    setSmartLine(clip.trim().slice(0, 200));
                    showToast('Pasted from clipboard!');
                  } else {
                    showToast('Clipboard is empty.');
                  }
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent }}>Paste</Text>
              </TouchableOpacity>
            </View>
            <LabeledInput
              theme={theme}
              label=""
              value={smartLine}
              onChangeText={setSmartLine}
              placeholder='Try: "Algo exam friday 9:30am urgent"'
            />
            {parsed ? (
              <View style={{ marginTop: 2 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                  <Badge label={parsed.mode.toUpperCase()} bg={theme.primarySoft} fg={theme.primary} />
                  <Badge label={parsed.date} bg={theme.surface} fg={theme.text} />
                  {parsed.time ? <Badge label={parsed.time} bg={theme.surface} fg={theme.text} /> : null}
                  {parsed.priority !== 'medium' ? (
                    <Badge
                      label={parsed.priority.toUpperCase()}
                      bg={parsed.priority === 'urgent' ? theme.dangerSoft : theme.warningSoft}
                      fg={parsed.priority === 'urgent' ? theme.danger : theme.warning}
                    />
                  ) : null}
                  {parsed.subjectId ? (
                    <Badge
                      label={subjects.find((s) => s.id === parsed.subjectId)?.code || 'SUB'}
                      bg={theme.successSoft}
                      fg={theme.success}
                    />
                  ) : null}
                </View>
                <PrimaryButton
                  theme={theme}
                  label={`Fill "${parsed.title.slice(0, 24)}${parsed.title.length > 24 ? '…' : ''}"`}
                  icon="flash"
                  variant="secondary"
                  onPress={applyParsed}
                />
              </View>
            ) : null}
          </View>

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
              {/* Feature #7: 1-Line Smart Quick-Add Parser */}
          <View style={[styles.smartBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Ionicons name="sparkles" size={14} color={theme.primary} />
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.primary }}>
                SMART 1-LINE QUICK-ADD
              </Text>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                onPress={async () => {
                  const clip = await Clipboard.getStringAsync();
                  if (clip) {
                    setSmartLine(clip.trim().slice(0, 200));
                    showToast('Pasted from clipboard!');
                  } else {
                    showToast('Clipboard is empty.');
                  }
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent }}>Paste</Text>
              </TouchableOpacity>
            </View>
            <LabeledInput
              theme={theme}
              label=""
              value={smartLine}
              onChangeText={setSmartLine}
              placeholder='Try: "Algo exam friday 9:30am urgent"'
            />
            {parsed ? (
              <View style={{ marginTop: 2 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                  <Badge label={parsed.mode.toUpperCase()} bg={theme.primarySoft} fg={theme.primary} />
                  <Badge label={parsed.date} bg={theme.surface} fg={theme.text} />
                  {parsed.time ? <Badge label={parsed.time} bg={theme.surface} fg={theme.text} /> : null}
                  {parsed.priority !== 'medium' ? (
                    <Badge
                      label={parsed.priority.toUpperCase()}
                      bg={parsed.priority === 'urgent' ? theme.dangerSoft : theme.warningSoft}
                      fg={parsed.priority === 'urgent' ? theme.danger : theme.warning}
                    />
                  ) : null}
                  {parsed.subjectId ? (
                    <Badge
                      label={subjects.find((s) => s.id === parsed.subjectId)?.code || 'SUB'}
                      bg={theme.successSoft}
                      fg={theme.success}
                    />
                  ) : null}
                </View>
                <PrimaryButton
                  theme={theme}
                  label={`Fill "${parsed.title.slice(0, 24)}${parsed.title.length > 24 ? '…' : ''}"`}
                  icon="flash"
                  variant="secondary"
                  onPress={applyParsed}
                />
              </View>
            ) : null}
          </View>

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
          {/* Feature #7: 1-Line Smart Quick-Add Parser */}
          <View style={[styles.smartBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Ionicons name="sparkles" size={14} color={theme.primary} />
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.primary }}>
                SMART 1-LINE QUICK-ADD
              </Text>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                onPress={async () => {
                  const clip = await Clipboard.getStringAsync();
                  if (clip) {
                    setSmartLine(clip.trim().slice(0, 200));
                    showToast('Pasted from clipboard!');
                  } else {
                    showToast('Clipboard is empty.');
                  }
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent }}>Paste</Text>
              </TouchableOpacity>
            </View>
            <LabeledInput
              theme={theme}
              label=""
              value={smartLine}
              onChangeText={setSmartLine}
              placeholder='Try: "Algo exam friday 9:30am urgent"'
            />
            {parsed ? (
              <View style={{ marginTop: 2 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                  <Badge label={parsed.mode.toUpperCase()} bg={theme.primarySoft} fg={theme.primary} />
                  <Badge label={parsed.date} bg={theme.surface} fg={theme.text} />
                  {parsed.time ? <Badge label={parsed.time} bg={theme.surface} fg={theme.text} /> : null}
                  {parsed.priority !== 'medium' ? (
                    <Badge
                      label={parsed.priority.toUpperCase()}
                      bg={parsed.priority === 'urgent' ? theme.dangerSoft : theme.warningSoft}
                      fg={parsed.priority === 'urgent' ? theme.danger : theme.warning}
                    />
                  ) : null}
                  {parsed.subjectId ? (
                    <Badge
                      label={subjects.find((s) => s.id === parsed.subjectId)?.code || 'SUB'}
                      bg={theme.successSoft}
                      fg={theme.success}
                    />
                  ) : null}
                </View>
                <PrimaryButton
                  theme={theme}
                  label={`Fill "${parsed.title.slice(0, 24)}${parsed.title.length > 24 ? '…' : ''}"`}
                  icon="flash"
                  variant="secondary"
                  onPress={applyParsed}
                />
              </View>
            ) : null}
          </View>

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
  smartBox: { borderRadius: 13, borderWidth: 1, padding: 10, marginBottom: 10 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  subLbl: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 2 },
});
