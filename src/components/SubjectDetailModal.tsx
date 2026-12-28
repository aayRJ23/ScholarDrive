import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { downloadBinaryFileFromDrive, uploadBinaryFileToDrive } from '../services/googleDrive';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { AttendanceRecord, AttendanceStatus, AttachmentMeta, Subject } from '../types/models';
import { computeAttendanceStats } from '../utils/attendance';
import {
  DAY_SHORT,
  daysBetween,
  formatDuration,
  formatPrettyDate,
  formatRelativeTime,
  formatTime12h,
  getDayOfWeek,
  isValidDateKey,
  isValidTime,
  toDateKey,
} from '../utils/date';
import { createId, formatBytes } from '../utils/id';
import { AnimatedProgressBar, KeyboardSafe } from './Motion';
import { Badge, Card, Chip, EmptyState, LabeledInput, PrimaryButton, SegmentedBar } from './UI';

export function SubjectDetailModal({
  subject,
  theme,
  initialTab = 'history',
  onClose,
}: {
  subject: Subject | null;
  theme: AppTheme;
  initialTab?: 'history' | 'notes' | 'tasks';
  onClose: () => void;
}) {
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const logClassSession = useAppStore((s) => s.logClassSession);
  const updateAttendance = useAppStore((s) => s.updateAttendance);
  const deleteAttendance = useAppStore((s) => s.deleteAttendance);
  const addNote = useAppStore((s) => s.addNote);
  const updateNote = useAppStore((s) => s.updateNote);
  const deleteNote = useAppStore((s) => s.deleteNote);
  const toggleHomework = useAppStore((s) => s.toggleHomework);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'history' | 'notes' | 'tasks'>(initialTab);
  const [transferBusy, setTransferBusy] = useState<string | null>(null);

  // Class log / Extra class form state
  const [logOpen, setLogOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<AttendanceRecord | null>(null);
  const [logDate, setLogDate] = useState(toDateKey());
  const [logTime, setLogTime] = useState('');
  const [logStatus, setLogStatus] = useState<AttendanceStatus>('present');
  const [logIsExtra, setLogIsExtra] = useState(false);
  const [logNote, setLogNote] = useState('');

  // Quick subject note form state
  const [noteOpen, setNoteOpen] = useState(false);
  const [nTitle, setNTitle] = useState('');
  const [nBody, setNBody] = useState('');
  const [nTags, setNTags] = useState('');
  const [nAtts, setNAtts] = useState<AttachmentMeta[]>([]);

  React.useEffect(() => {
    if (subject) setTab(initialTab);
  }, [subject?.id, initialTab]);

  const canUploadToDrive = Boolean(sync.account?.driveConnected && sync.isOnline);
  const todayKey = toDateKey();

  const stats = useMemo(() => {
    if (!subject) return null;
    return computeAttendanceStats(data.attendance, subject.id, subject.targetAttendance || 75);
  }, [data.attendance, subject]);

  const history = useMemo(() => {
    if (!subject) return [];
    return data.attendance
      .filter((a) => a.subjectId === subject.id)
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [data.attendance, subject]);

  const extraCount = useMemo(() => history.filter((h) => h.isExtra).length, [history]);

  const subjectNotes = useMemo(() => {
    if (!subject) return [];
    return data.notes
      .filter((n) => n.subjectId === subject.id)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [data.notes, subject]);

  const subjectVoices = useMemo(() => {
    if (!subject) return [];
    return data.voiceMemos.filter((v) => v.subjectId === subject.id);
  }, [data.voiceMemos, subject]);

  const subjectHomework = useMemo(() => {
    if (!subject) return [];
    return data.homework
      .filter((h) => h.subjectId === subject.id)
      .sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate));
  }, [data.homework, subject]);

  const subjectEvents = useMemo(() => {
    if (!subject) return [];
    return data.calendarEvents
      .filter(
        (e) =>
          e.subjectId === subject.id ||
          (e.title && e.title.toLowerCase().includes(subject.code.toLowerCase()))
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.calendarEvents, subject]);

  if (!subject || !stats) return null;

  const statusColor =
    stats.status === 'danger' ? theme.danger : stats.status === 'borderline' ? theme.warning : theme.success;

  const openNewClassLog = (asExtra = false) => {
    setEditingLog(null);
    setLogDate(toDateKey());
    setLogTime(asExtra ? '17:00' : '');
    setLogStatus('present');
    setLogIsExtra(asExtra);
    setLogNote('');
    setLogOpen(true);
  };

  const openEditClassLog = (rec: AttendanceRecord) => {
    setEditingLog(rec);
    setLogDate(rec.date);
    setLogTime(rec.startTime || '');
    setLogStatus(rec.status);
    setLogIsExtra(Boolean(rec.isExtra));
    setLogNote(rec.note || '');
    setLogOpen(true);
  };

  const saveClassLog = () => {
    if (!isValidDateKey(logDate.trim())) {
      showToast('Use a valid date (YYYY-MM-DD, e.g. 2026-12-28).');
      return;
    }
    if (logTime.trim() && !isValidTime(logTime.trim())) {
      showToast('Use 24h HH:MM time (e.g. 17:00) or leave blank.');
      return;
    }
    if (editingLog) {
      updateAttendance(editingLog.id, {
        date: logDate.trim(),
        startTime: logTime.trim() || undefined,
        status: logStatus,
        isExtra: logIsExtra,
        note: logNote.trim() || undefined,
      });
      showToast('Class log updated!');
    } else {
      logClassSession({
        subjectId: subject.id,
        date: logDate.trim(),
        startTime: logTime.trim() || undefined,
        status: logStatus,
        isExtra: logIsExtra,
        note: logNote.trim() || undefined,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(logIsExtra ? `Extra class logged for ${subject.code}!` : `Class logged for ${subject.code}!`);
    }
    setLogOpen(false);
  };

  const pickNoteDoc = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      setNAtts((prev) => [
        ...prev,
        {
          id: createId('att'),
          name: a.name,
          mimeType: a.mimeType || 'application/octet-stream',
          size: a.size || 0,
          localUri: a.uri,
          createdAt: new Date().toISOString(),
        },
      ]);
      showToast(`Attached: ${a.name}`);
    } catch {
      showToast('Could not open file picker.');
    }
  };

  const pickNotePhoto = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission required.');
          return;
        }
      }
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (res.canceled || !res.assets?.[0]) return;
      const img = res.assets[0];
      setNAtts((prev) => [
        ...prev,
        {
          id: createId('att'),
          name: img.fileName || `${fromCamera ? 'scan' : 'photo'}_${Date.now()}.jpg`,
          mimeType: img.mimeType || 'image/jpeg',
          size: img.fileSize || 0,
          localUri: img.uri,
          createdAt: new Date().toISOString(),
        },
      ]);
      showToast(fromCamera ? 'Scan attached!' : 'Photo attached!');
    } catch {
      showToast('Could not open image source.');
    }
  };

  const saveSubjectNote = async () => {
    if (!nTitle.trim()) {
      showToast('Enter a note title.');
      return;
    }
    let finalAtts = nAtts;
    if (canUploadToDrive && sync.account && nAtts.length > 0) {
      setTransferBusy('saving_note');
      const uploaded: AttachmentMeta[] = [];
      for (const att of nAtts) {
        if (att.localUri && !att.driveFileId) {
          try {
            const up = await uploadBinaryFileToDrive(sync.account, {
              localUri: att.localUri,
              fileName: `${subject.code}_${att.name}`,
              mimeType: att.mimeType,
              subfolder: 'Courses',
            });
            uploaded.push({ ...att, driveFileId: up.driveFileId });
          } catch {
            uploaded.push(att);
          }
        } else {
          uploaded.push(att);
        }
      }
      finalAtts = uploaded;
      setTransferBusy(null);
    }
    addNote({
      subjectId: subject.id,
      title: nTitle.trim(),
      content: nBody.trim(),
      tags: nTags
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      pinned: false,
      attachments: finalAtts,
    });
    setNTitle('');
    setNBody('');
    setNTags('');
    setNAtts([]);
    setNoteOpen(false);
    showToast(`Saved note under ${subject.code}!`);
  };

  const openOrDownloadAttachment = async (noteId: string, att: AttachmentMeta) => {
    try {
      if (att.localUri) {
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(att.localUri);
        return;
      }
      if (!att.driveFileId || !canUploadToDrive || !sync.account) {
        showToast('Connect Google Drive online to download.');
        return;
      }
      setTransferBusy(att.id);
      const uri = await downloadBinaryFileFromDrive(sync.account, att.driveFileId, att.name);
      const target = data.notes.find((x) => x.id === noteId);
      if (target) {
        updateNote(noteId, {
          attachments: target.attachments.map((a) => (a.id === att.id ? { ...a, localUri: uri } : a)),
        });
      }
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open attachment.');
    } finally {
      setTransferBusy(null);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.wrap, { backgroundColor: theme.bg }]}>
        {/* Header Banner */}
        <View style={[styles.header, { borderBottomColor: theme.borderLight }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Badge label={subject.code} bg={subject.color} fg="#FFFFFF" />
              {subject.room ? (
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.textMuted }}>{subject.room}</Text>
              ) : null}
            </View>
            <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>
              {subject.name}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: theme.textMuted }}>
              {subject.instructor} • {subject.credits} Credits
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: theme.surfaceAlt }]}>
            <Ionicons name="close" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Subject Summary Card */}
          <Card theme={theme} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: statusColor }}>
                Attendance: {stats.totalHeld > 0 ? `${stats.percentage.toFixed(1)}%` : '—'} ({stats.present}/{stats.totalHeld})
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textMuted }}>
                Target {subject.targetAttendance}%
              </Text>
            </View>
            <AnimatedProgressBar
              progress={stats.totalHeld > 0 ? stats.percentage / 100 : 1}
              trackColor={theme.surfaceAlt}
              fillColor={statusColor}
              height={6}
            />
            <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 5 }}>{stats.message}</Text>

            <View style={styles.miniStatsRow}>
              <View style={[styles.miniStat, { backgroundColor: theme.successSoft }]}>
                <Text style={[styles.miniVal, { color: theme.success }]}>{stats.present}</Text>
                <Text style={[styles.miniLbl, { color: theme.success }]}>Present</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: theme.dangerSoft }]}>
                <Text style={[styles.miniVal, { color: theme.danger }]}>{stats.absent}</Text>
                <Text style={[styles.miniLbl, { color: theme.danger }]}>Absent</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: theme.primarySoft }]}>
                <Text style={[styles.miniVal, { color: theme.primary }]}>{extraCount}</Text>
                <Text style={[styles.miniLbl, { color: theme.primary }]}>Extra</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: theme.warningSoft }]}>
                <Text style={[styles.miniVal, { color: theme.warning }]}>{stats.cancelled}</Text>
                <Text style={[styles.miniLbl, { color: theme.warning }]}>Cancel</Text>
              </View>
            </View>
          </Card>

          <SegmentedBar
            theme={theme}
            value={tab}
            onChange={setTab}
            options={[
              { key: 'history', label: `History (${history.length})` },
              { key: 'notes', label: `Notes (${subjectNotes.length})` },
              { key: 'tasks', label: `Tasks (${subjectHomework.filter((h) => !h.completed).length})` },
            ]}
          />

          {/* TAB 1: DAY-WISE CLASS HISTORY & EXTRA CLASSES */}
          {tab === 'history' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <PrimaryButton
                  theme={theme}
                  label="Log Class"
                  icon="add-circle-outline"
                  onPress={() => openNewClassLog(false)}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  theme={theme}
                  label="+ Extra Class"
                  icon="calendar-outline"
                  variant="secondary"
                  onPress={() => openNewClassLog(true)}
                  style={{ flex: 1 }}
                />
              </View>

              {history.length === 0 ? (
                <EmptyState
                  theme={theme}
                  icon="time-outline"
                  title="No classes logged yet"
                  subtitle="Log regular or extra classes with a short note of what sir taught that day."
                  actionLabel="Log First Class"
                  onAction={() => openNewClassLog(false)}
                />
              ) : (
                history.map((rec) => {
                  const badgeBg =
                    rec.status === 'present'
                      ? theme.successSoft
                      : rec.status === 'absent'
                        ? theme.dangerSoft
                        : theme.warningSoft;
                  const badgeFg =
                    rec.status === 'present'
                      ? theme.success
                      : rec.status === 'absent'
                        ? theme.danger
                        : theme.warning;
                  return (
                    <Card
                      key={rec.id}
                      theme={theme}
                      style={[styles.logCard, { borderLeftColor: badgeFg, borderLeftWidth: 4 }]}
                      onPress={() => openEditClassLog(rec)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.text }}>
                          {formatPrettyDate(rec.date)} ({DAY_SHORT[getDayOfWeek(rec.date)]})
                        </Text>
                        <Badge label={rec.status.toUpperCase()} bg={badgeBg} fg={badgeFg} />
                        {rec.isExtra ? (
                          <Badge label="EXTRA CLASS" bg={theme.primarySoft} fg={theme.primary} />
                        ) : null}
                        <View style={{ flex: 1 }} />
                        <TouchableOpacity
                          onPress={() =>
                            Alert.alert('Delete Class Log?', `${rec.date} (${rec.status})`, [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Delete', style: 'destructive', onPress: () => deleteAttendance(rec.id) },
                            ])
                          }
                        >
                          <Ionicons name="trash-outline" size={16} color={theme.danger} />
                        </TouchableOpacity>
                      </View>
                      <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                        {rec.date}
                        {rec.startTime ? ` • ${formatTime12h(rec.startTime)}` : ''}
                      </Text>
                      {rec.note ? (
                        <Text style={{ fontSize: 12.6, color: theme.textSecondary, marginTop: 6, lineHeight: 18 }}>
                          {rec.note}
                        </Text>
                      ) : (
                        <Text style={{ fontSize: 11.5, color: theme.textMuted, fontStyle: 'italic', marginTop: 4 }}>
                          Tap to add what was taught in this class…
                        </Text>
                      )}
                    </Card>
                  );
                })
              )}
            </>
          ) : tab === 'notes' ? (
            /* TAB 2: SUBJECT-WISE NOTES, SIR'S PDFs & VOICE MEMOS */
            <>
              <PrimaryButton
                theme={theme}
                label={`Add Note / Sir's PDF for ${subject.code}`}
                icon="document-text-outline"
                onPress={() => setNoteOpen(true)}
                style={{ marginBottom: 10 }}
              />

              {subjectNotes.length === 0 ? (
                <EmptyState
                  theme={theme}
                  icon="folder-open-outline"
                  title={`No notes for ${subject.code}`}
                  subtitle="Save class summaries, sir's shared PDFs, slides, or whiteboard scans directly inside this subject."
                  actionLabel="Add Class Note"
                  onAction={() => setNoteOpen(true)}
                />
              ) : (
                subjectNotes.map((n) => (
                  <Card key={n.id} theme={theme} style={{ marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                      {n.pinned ? <Ionicons name="pin" size={13} color={theme.warning} /> : null}
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>{formatRelativeTime(n.updatedAt)}</Text>
                      <View style={{ flex: 1 }} />
                      <TouchableOpacity onPress={() => updateNote(n.id, { pinned: !n.pinned })}>
                        <Ionicons name={n.pinned ? 'pin' : 'pin-outline'} size={16} color={theme.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => deleteNote(n.id)}>
                        <Ionicons name="trash-outline" size={16} color={theme.danger} />
                      </TouchableOpacity>
                    </View>
                    <Text style={{ fontSize: 14.5, fontWeight: '800', color: theme.text }}>{n.title}</Text>
                    {n.content ? (
                      <Text style={{ fontSize: 12.5, color: theme.textSecondary, marginTop: 4, lineHeight: 18 }}>
                        {n.content}
                      </Text>
                    ) : null}
                    {n.attachments.length > 0 ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                        {n.attachments.map((att) => (
                          <TouchableOpacity
                            key={att.id}
                            onPress={() => openOrDownloadAttachment(n.id, att)}
                            style={[styles.attChip, { backgroundColor: theme.primarySoft }]}
                          >
                            <Ionicons
                              name={att.driveFileId ? 'cloud-done' : 'attach'}
                              size={13}
                              color={att.driveFileId ? theme.success : theme.primary}
                            />
                            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: theme.primary, maxWidth: 165 }}>
                              {transferBusy === att.id ? 'Downloading…' : `${att.name} (${formatBytes(att.size)})`}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </Card>
                ))
              )}

              {subjectVoices.length > 0 ? (
                <>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginTop: 10, marginBottom: 6 }}>
                    Linked Lecture Voice Memos ({subjectVoices.length})
                  </Text>
                  {subjectVoices.map((v) => (
                    <Card key={v.id} theme={theme} style={{ marginBottom: 7 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons name="mic" size={18} color={theme.primary} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.text }}>{v.title}</Text>
                          <Text style={{ fontSize: 11, color: theme.textMuted }}>
                            {formatDuration(v.durationSec)} • {formatRelativeTime(v.createdAt)}
                            {v.driveFileId ? ' • Drive ✓' : ''}
                          </Text>
                        </View>
                      </View>
                    </Card>
                  ))}
                </>
              ) : null}
            </>
          ) : (
            /* TAB 3: HOMEWORK, EXAMS & SYLLABUS */
            <>
              {subject.syllabusNote ? (
                <Card theme={theme} style={{ marginBottom: 10 }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary, marginBottom: 4 }}>
                    SYLLABUS / COURSE INFO
                  </Text>
                  <Text style={{ fontSize: 12.6, color: theme.textSecondary, lineHeight: 18 }}>
                    {subject.syllabusNote}
                  </Text>
                </Card>
              ) : null}

              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 6 }}>
                Weekly Schedule
              </Text>
              <Card theme={theme} style={{ marginBottom: 10 }}>
                {subject.schedule.length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>No regular slots configured.</Text>
                ) : (
                  subject.schedule.map((sl) => (
                    <Text key={sl.id} style={{ fontSize: 12.5, color: theme.textSecondary, marginBottom: 3 }}>
                      • {DAY_SHORT[sl.day]} {sl.startTime}–{sl.endTime} ({sl.kind.replace('_', ' ')})
                      {sl.room ? ` • ${sl.room}` : ''}
                    </Text>
                  ))
                )}
              </Card>

              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 6 }}>
                Homework &amp; Assignments ({subjectHomework.length})
              </Text>
              {subjectHomework.length === 0 ? (
                <Card theme={theme} style={{ marginBottom: 10 }}>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>No homework linked to {subject.code}.</Text>
                </Card>
              ) : (
                subjectHomework.map((hw) => {
                  const diff = daysBetween(todayKey, hw.dueDate);
                  return (
                    <Card
                      key={hw.id}
                      theme={theme}
                      style={{ marginBottom: 7, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                      onPress={() => toggleHomework(hw.id)}
                    >
                      <Ionicons
                        name={hw.completed ? 'checkmark-circle' : 'square-outline'}
                        size={20}
                        color={hw.completed ? theme.success : diff < 0 ? theme.danger : theme.primary}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 13.5,
                            fontWeight: '700',
                            color: hw.completed ? theme.textMuted : theme.text,
                            textDecorationLine: hw.completed ? 'line-through' : 'none',
                          }}
                        >
                          {hw.title}
                        </Text>
                        <Text style={{ fontSize: 11, color: diff < 0 && !hw.completed ? theme.danger : theme.textMuted }}>
                          {hw.completed ? 'Done' : diff < 0 ? 'OVERDUE' : diff === 0 ? 'TODAY' : `${diff}d left`} • {hw.dueDate}
                        </Text>
                      </View>
                    </Card>
                  );
                })
              )}

              {subjectEvents.length > 0 ? (
                <>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginTop: 6, marginBottom: 6 }}>
                    Exams &amp; Events ({subjectEvents.length})
                  </Text>
                  {subjectEvents.map((e) => (
                    <Card key={e.id} theme={theme} style={{ marginBottom: 7 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.text }}>{e.title}</Text>
                      <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                        {e.date} • {e.type.toUpperCase()}
                        {e.location ? ` • ${e.location}` : ''}
                      </Text>
                    </Card>
                  ))}
                </>
              ) : null}
            </>
          )}
          <View style={{ height: 32 }} />
        </ScrollView>

        {/* Log Class / Extra Class Sub-Modal */}
        <Modal visible={logOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setLogOpen(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
            <KeyboardSafe>
              <View style={styles.modalHead}>
                <Text style={[styles.title, { color: theme.text }]}>
                  {editingLog ? 'Edit Class Entry' : logIsExtra ? 'Log Extra Class' : 'Log Class Session'}
                </Text>
                <TouchableOpacity onPress={() => setLogOpen(false)}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={{ padding: 16 }}>
                <View style={styles.switchRow}>
                  <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.text }}>
                    Mark as Extra / Make-Up Class
                  </Text>
                  <Switch value={logIsExtra} onValueChange={setLogIsExtra} />
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <LabeledInput theme={theme} label="Date (YYYY-MM-DD)" value={logDate} onChangeText={setLogDate} placeholder="2026-12-28" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <LabeledInput theme={theme} label="Time (opt. HH:MM)" value={logTime} onChangeText={setLogTime} placeholder="17:00" />
                  </View>
                </View>

                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>
                  Status
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                  <Chip theme={theme} label="PRESENT" selected={logStatus === 'present'} color={theme.success} onPress={() => setLogStatus('present')} />
                  <Chip theme={theme} label="ABSENT" selected={logStatus === 'absent'} color={theme.danger} onPress={() => setLogStatus('absent')} />
                  <Chip theme={theme} label="CANCELLED" selected={logStatus === 'cancelled'} color={theme.warning} onPress={() => setLogStatus('cancelled')} />
                </View>

                <LabeledInput
                  theme={theme}
                  label="What was taught / Sir ne kya samjhaya?"
                  value={logNote}
                  onChangeText={setLogNote}
                  multiline
                  placeholder="e.g. Max-Flow Min-Cut proof, Ford-Fulkerson example, quiz hint for Friday..."
                />
                <PrimaryButton theme={theme} label={editingLog ? 'Save Changes' : 'Save Class Log'} icon="checkmark-circle" onPress={saveClassLog} />
              </ScrollView>
            </KeyboardSafe>
          </SafeAreaView>
        </Modal>

        {/* Add Subject Note Sub-Modal */}
        <Modal visible={noteOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setNoteOpen(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
            <KeyboardSafe>
              <View style={styles.modalHead}>
                <Text style={[styles.title, { color: theme.text }]}>New {subject.code} Note</Text>
                <TouchableOpacity onPress={() => setNoteOpen(false)}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={{ padding: 16 }}>
                <LabeledInput theme={theme} label="Title" value={nTitle} onChangeText={setNTitle} placeholder="e.g. Lecture 14 PDF / Sir's Slides" />
                <LabeledInput theme={theme} label="Summary / Key Takeaways" value={nBody} onChangeText={setNBody} multiline placeholder="Write what sir explained, formulas, hints..." />
                <LabeledInput theme={theme} label="Tags (comma-separated)" value={nTags} onChangeText={setNTags} placeholder="slides, important, midsem" />
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                  <PrimaryButton theme={theme} label="PDF / File" icon="document-attach-outline" variant="secondary" onPress={pickNoteDoc} style={{ flex: 1 }} />
                  <PrimaryButton theme={theme} label="Photo" icon="image-outline" variant="secondary" onPress={() => pickNotePhoto(false)} style={{ flex: 1 }} />
                  <PrimaryButton theme={theme} label="Scan" icon="camera-outline" variant="secondary" onPress={() => pickNotePhoto(true)} style={{ flex: 1 }} />
                </View>
                {nAtts.map((a) => (
                  <Text key={a.id} style={{ fontSize: 12, color: theme.primary, marginBottom: 4 }}>
                    📎 {a.name} ({formatBytes(a.size)}) {canUploadToDrive ? '• auto-uploads to Drive' : ''}
                  </Text>
                ))}
                <PrimaryButton
                  theme={theme}
                  label={transferBusy === 'saving_note' ? 'Uploading to Drive...' : `Save to ${subject.code}`}
                  icon="checkmark-circle"
                  disabled={transferBusy === 'saving_note'}
                  onPress={saveSubjectNote}
                  style={{ marginTop: 8 }}
                />
              </ScrollView>
            </KeyboardSafe>
          </SafeAreaView>
        </Modal>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 19, fontWeight: '900', letterSpacing: -0.3, marginTop: 2 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 14, paddingBottom: 32 },
  miniStatsRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  miniStat: { flex: 1, borderRadius: 10, paddingVertical: 6, alignItems: 'center' },
  miniVal: { fontSize: 15, fontWeight: '900' },
  miniLbl: { fontSize: 9.8, fontWeight: '700' },
  logCard: { marginBottom: 8, paddingVertical: 10 },
  attChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
});
