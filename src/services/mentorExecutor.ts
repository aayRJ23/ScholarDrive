import {
  AlarmSoundId,
  AttendanceStatus,
  CalendarEventType,
  DayOfWeek,
  PersistedData,
  Priority,
  ReminderRepeat,
  ScheduleSlot,
  Subject,
  ThemeId,
} from '../types/models';
import { addDays, isValidDateKey, isValidTime, toDateKey } from '../utils/date';
import { createId } from '../utils/id';
import { useAppStore } from '../store/useAppStore';

export interface ExecutedMentorAction {
  name: string;
  ok: boolean;
  summary: string;
}

export interface MentorToolCall {
  name: string;
  args: Record<string, unknown>;
}

const VALID_THEMES: ThemeId[] = [
  'system',
  'light',
  'dark',
  'skyscanner',
  'netflix',
  'vande_bharat',
  'vande_bharat_light',
  'emerald',
  'royal',
];

const VALID_SOUNDS: AlarmSoundId[] = ['calm_chime', 'bell_zen', 'urgent_alarm', 'soft_ping'];
const SUBJECT_PALETTE = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0891B2', '#DB2777'];
const DAY_NAME_MAP: Record<string, DayOfWeek> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

function findSubject(subjects: Subject[], query?: string): Subject | undefined {
  const q = (query || '').trim().toLowerCase();
  if (!q) return undefined;
  return (
    subjects.find((s) => s.id.toLowerCase() === q) ||
    subjects.find((s) => s.code.toLowerCase() === q) ||
    subjects.find((s) => s.name.toLowerCase() === q) ||
    subjects.find((s) => s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
  );
}

function findByIdOrTitle<T extends { id: string; title: string }>(items: T[], idOrTitle: string): T | undefined {
  const q = (idOrTitle || '').trim().toLowerCase();
  if (!q) return undefined;
  return (
    items.find((x) => x.id.toLowerCase() === q) ||
    items.find((x) => x.title.toLowerCase() === q) ||
    items.find((x) => x.title.toLowerCase().includes(q))
  );
}

function parseScheduleSlots(raw: unknown): ScheduleSlot[] {
  if (!Array.isArray(raw)) return [];
  const slots: ScheduleSlot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    let day: DayOfWeek | undefined;
    if (typeof obj.day === 'number' && obj.day >= 0 && obj.day <= 6) {
      day = Math.round(obj.day) as DayOfWeek;
    } else if (typeof obj.day === 'string') {
      const mapped = DAY_NAME_MAP[obj.day.trim().toLowerCase()];
      if (mapped !== undefined) day = mapped;
    }
    const startRaw = typeof obj.startTime === 'string' ? obj.startTime.trim() : '';
    const startTime = isValidTime(startRaw) ? startRaw : '09:00';
    let endTime = typeof obj.endTime === 'string' && isValidTime(obj.endTime.trim()) ? obj.endTime.trim() : '';
    if (!endTime) {
      const [h, m] = startTime.split(':').map(Number);
      const endH = (h + 1) % 24;
      endTime = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    if (day === undefined) continue;
    const rawKind = String(obj.kind || 'lecture').toLowerCase();
    const kind = (['lecture', 'lab', 'tutorial', 'ta_duty', 'other'].includes(rawKind)
      ? rawKind
      : 'lecture') as ScheduleSlot['kind'];
    slots.push({
      id: createId('slot'),
      day,
      startTime,
      endTime,
      room: typeof obj.room === 'string' ? obj.room.trim() || undefined : undefined,
      kind,
    });
  }
  return slots;
}

export async function executeMentorToolCalls(
  calls: MentorToolCall[]
): Promise<{ results: ExecutedMentorAction[]; navigateTarget?: string }> {
  const results: ExecutedMentorAction[] = [];
  let navigateTarget: string | undefined;

  for (const call of calls) {
    const store = useAppStore.getState();
    const data: PersistedData = store.data;
    const args = call.args || {};

    try {
      switch (call.name) {
        // ─── SUBJECTS (CRUD) ───────────────────────────────────────────────
        case 'add_subject': {
          const name = String(args.name || '').trim();
          const code = String(args.code || name.slice(0, 6)).trim().toUpperCase();
          if (!name) {
            results.push({ name: call.name, ok: false, summary: 'Subject name missing' });
            break;
          }
          const credits = typeof args.credits === 'number' && !isNaN(args.credits) ? args.credits : 3;
          const targetAttendance =
            typeof args.targetAttendance === 'number' && !isNaN(args.targetAttendance)
              ? Math.max(1, Math.min(100, args.targetAttendance))
              : data.settings.defaultTargetAttendance || 75;
          const dailyStudyTargetMins =
            typeof args.dailyStudyTargetMins === 'number' && !isNaN(args.dailyStudyTargetMins)
              ? Math.max(0, args.dailyStudyTargetMins)
              : 45;
          const schedule = parseScheduleSlots(args.schedule);
          const color =
            typeof args.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.color.trim())
              ? args.color.trim()
              : SUBJECT_PALETTE[data.subjects.length % SUBJECT_PALETTE.length];

          store.addSubject({
            code,
            name,
            instructor: typeof args.instructor === 'string' ? args.instructor.trim() : '',
            credits,
            color,
            targetAttendance,
            room: typeof args.room === 'string' ? args.room.trim() || undefined : undefined,
            syllabusNote: typeof args.syllabusNote === 'string' ? args.syllabusNote.trim() || undefined : undefined,
            dailyStudyTargetMins,
            schedule,
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Added ${code} — ${name}${schedule.length ? ` (${schedule.length} slots)` : ''}`,
          });
          break;
        }

        case 'update_subject': {
          const sub = findSubject(data.subjects, String(args.idOrCode || args.subjectQuery || ''));
          if (!sub) {
            results.push({ name: call.name, ok: false, summary: `Subject "${String(args.idOrCode || '')}" not found` });
            break;
          }
          const patch: Partial<Subject> = {};
          if (typeof args.code === 'string' && args.code.trim()) patch.code = args.code.trim().toUpperCase();
          if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim();
          if (typeof args.instructor === 'string') patch.instructor = args.instructor.trim();
          if (typeof args.credits === 'number' && !isNaN(args.credits)) patch.credits = args.credits;
          if (typeof args.targetAttendance === 'number' && !isNaN(args.targetAttendance)) {
            patch.targetAttendance = Math.max(1, Math.min(100, args.targetAttendance));
          }
          if (typeof args.dailyStudyTargetMins === 'number' && !isNaN(args.dailyStudyTargetMins)) {
            patch.dailyStudyTargetMins = Math.max(0, args.dailyStudyTargetMins);
          }
          if (typeof args.room === 'string') patch.room = args.room.trim() || undefined;
          if (typeof args.syllabusNote === 'string') patch.syllabusNote = args.syllabusNote.trim() || undefined;
          if (typeof args.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.color.trim())) {
            patch.color = args.color.trim();
          }
          if (Array.isArray(args.schedule)) patch.schedule = parseScheduleSlots(args.schedule);

          store.updateSubject(sub.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated ${patch.code || sub.code}` });
          break;
        }

        case 'delete_subject': {
          const sub = findSubject(data.subjects, String(args.idOrCode || args.subjectQuery || ''));
          if (!sub) {
            results.push({ name: call.name, ok: false, summary: `Subject "${String(args.idOrCode || '')}" not found` });
            break;
          }
          store.deleteSubject(sub.id);
          results.push({ name: call.name, ok: true, summary: `Deleted subject ${sub.code} — ${sub.name}` });
          break;
        }

        // ─── ATTENDANCE (CRUD) ─────────────────────────────────────────────
        case 'mark_attendance': {
          const sub = findSubject(data.subjects, String(args.subjectQuery || ''));
          if (!sub) {
            results.push({
              name: call.name,
              ok: false,
              summary: `Subject "${String(args.subjectQuery || '')}" not found. Add the subject first.`,
            });
            break;
          }
          const rawStatus = String(args.status || '').toLowerCase();
          const status = (['present', 'absent', 'cancelled'].includes(rawStatus)
            ? rawStatus
            : 'present') as AttendanceStatus;
          const rawDate = typeof args.date === 'string' ? args.date.trim() : '';
          const date = isValidDateKey(rawDate) ? rawDate : toDateKey();
          const isExtra = Boolean(args.isExtra);
          const note = typeof args.note === 'string' ? args.note.trim() : undefined;

          if (isExtra) {
            store.logClassSession({
              subjectId: sub.id,
              date,
              status,
              isExtra: true,
              startTime: typeof args.startTime === 'string' && isValidTime(args.startTime) ? args.startTime : undefined,
              note,
            });
          } else {
            store.markAttendance(sub.id, date, status, undefined, note);
          }
          results.push({
            name: call.name,
            ok: true,
            summary: `Marked ${sub.code} as ${status.toUpperCase()} on ${date}${isExtra ? ' (extra)' : ''}`,
          });
          break;
        }

        case 'update_attendance': {
          const id = String(args.id || '').trim();
          const rec = data.attendance.find((a) => a.id === id);
          if (!rec) {
            results.push({ name: call.name, ok: false, summary: `Attendance record "${id}" not found` });
            break;
          }
          const patch: Partial<{ status: AttendanceStatus; note: string; isExtra: boolean; date: string; startTime: string }> = {};
          if (typeof args.status === 'string' && ['present', 'absent', 'cancelled'].includes(args.status)) {
            patch.status = args.status as AttendanceStatus;
          }
          if (typeof args.note === 'string') patch.note = args.note.trim();
          if (typeof args.isExtra === 'boolean') patch.isExtra = args.isExtra;
          if (typeof args.date === 'string' && isValidDateKey(args.date.trim())) patch.date = args.date.trim();
          if (typeof args.startTime === 'string' && isValidTime(args.startTime.trim())) patch.startTime = args.startTime.trim();
          store.updateAttendance(rec.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated attendance (${rec.date})` });
          break;
        }

        case 'delete_attendance': {
          const id = String(args.id || '').trim();
          const rec = data.attendance.find((a) => a.id === id);
          if (!rec) {
            results.push({ name: call.name, ok: false, summary: `Attendance record "${id}" not found` });
            break;
          }
          store.deleteAttendance(rec.id);
          results.push({ name: call.name, ok: true, summary: `Deleted attendance record (${rec.date})` });
          break;
        }

        // ─── HOMEWORK (CRUD) ───────────────────────────────────────────────
        case 'add_homework': {
          const title = String(args.title || '').trim();
          if (!title) {
            results.push({ name: call.name, ok: false, summary: 'Homework title missing' });
            break;
          }
          const sub = findSubject(data.subjects, typeof args.subjectQuery === 'string' ? args.subjectQuery : undefined);
          const rawDate = typeof args.dueDate === 'string' ? args.dueDate.trim() : '';
          const dueDate = isValidDateKey(rawDate) ? rawDate : toDateKey();
          const rawTime = typeof args.dueTime === 'string' ? args.dueTime.trim() : '';
          const dueTime = rawTime && isValidTime(rawTime) ? rawTime : undefined;
          const priority = (['low', 'medium', 'high', 'urgent'].includes(String(args.priority))
            ? String(args.priority)
            : 'medium') as Priority;
          const category = (['homework', 'assignment', 'project', 'reading', 'exam_prep', 'general'].includes(
            String(args.category)
          )
            ? String(args.category)
            : 'homework') as 'homework' | 'assignment' | 'project' | 'reading' | 'exam_prep' | 'general';

          store.addHomework({
            title,
            description: typeof args.description === 'string' ? args.description.trim() : undefined,
            subjectId: sub?.id,
            dueDate,
            dueTime,
            priority,
            category,
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Added task "${title}" (${sub ? `${sub.code} • ` : ''}due ${dueDate}${dueTime ? ` ${dueTime}` : ''}, ${priority})`,
          });
          break;
        }

        case 'update_homework': {
          const target = findByIdOrTitle(data.homework, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Task "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const patch: Partial<typeof target> = {};
          if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim();
          if (typeof args.description === 'string') patch.description = args.description.trim();
          if (typeof args.dueDate === 'string' && isValidDateKey(args.dueDate.trim())) patch.dueDate = args.dueDate.trim();
          if (typeof args.dueTime === 'string' && isValidTime(args.dueTime.trim())) patch.dueTime = args.dueTime.trim();
          if (typeof args.priority === 'string' && ['low', 'medium', 'high', 'urgent'].includes(args.priority)) {
            patch.priority = args.priority as Priority;
          }
          if (typeof args.completed === 'boolean') patch.completed = args.completed;
          if (typeof args.subjectQuery === 'string') {
            const sub = findSubject(data.subjects, args.subjectQuery);
            if (sub) patch.subjectId = sub.id;
          }
          store.updateHomework(target.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated task "${patch.title || target.title}"` });
          break;
        }

        case 'complete_homework': {
          const target = findByIdOrTitle(data.homework, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Task "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          if (!target.completed) store.toggleHomework(target.id);
          results.push({ name: call.name, ok: true, summary: `Completed "${target.title}"` });
          break;
        }

        case 'delete_homework': {
          const target = findByIdOrTitle(data.homework, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Task "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          store.deleteHomework(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted task "${target.title}"` });
          break;
        }

        // ─── REMINDERS (CRUD) ──────────────────────────────────────────────
        case 'add_reminder': {
          const title = String(args.title || '').trim();
          const rawTime = String(args.time || '').trim();
          const time = isValidTime(rawTime) ? rawTime : '09:00';
          if (!title) {
            results.push({ name: call.name, ok: false, summary: 'Reminder title missing' });
            break;
          }
          const repeat = (['none', 'daily', 'weekdays', 'weekly'].includes(String(args.repeat))
            ? String(args.repeat)
            : 'none') as ReminderRepeat;
          const rawDate = typeof args.date === 'string' ? args.date.trim() : '';
          const date = repeat === 'none' ? (isValidDateKey(rawDate) ? rawDate : toDateKey()) : undefined;
          const weekday =
            repeat === 'weekly' && typeof args.weekday === 'number'
              ? (Math.max(0, Math.min(6, Math.round(args.weekday))) as DayOfWeek)
              : undefined;
          const category = (['exam', 'homework', 'biometric', 'ta_duty', 'routine', 'revision', 'urgent', 'custom'].includes(
            String(args.category)
          )
            ? String(args.category)
            : 'custom') as
            | 'exam'
            | 'homework'
            | 'biometric'
            | 'ta_duty'
            | 'routine'
            | 'revision'
            | 'urgent'
            | 'custom';
          const sound = VALID_SOUNDS.includes(String(args.sound) as AlarmSoundId)
            ? (String(args.sound) as AlarmSoundId)
            : (data.settings.defaultAlarmSound || 'calm_chime');
          const sub = findSubject(data.subjects, typeof args.subjectQuery === 'string' ? args.subjectQuery : undefined);

          await store.addReminder({
            title,
            note: typeof args.note === 'string' ? args.note.trim() : undefined,
            category,
            subjectId: sub?.id,
            time,
            repeat,
            date,
            weekday,
            sound,
            enabled: true,
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Set reminder "${title}" at ${time} (${repeat === 'none' ? date : repeat})`,
          });
          break;
        }

        case 'update_reminder': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Reminder "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const patch: Partial<typeof target> = {};
          if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim();
          if (typeof args.note === 'string') patch.note = args.note.trim();
          if (typeof args.time === 'string' && isValidTime(args.time.trim())) patch.time = args.time.trim();
          if (typeof args.repeat === 'string' && ['none', 'daily', 'weekdays', 'weekly'].includes(args.repeat)) {
            patch.repeat = args.repeat as ReminderRepeat;
          }
          if (typeof args.date === 'string' && isValidDateKey(args.date.trim())) patch.date = args.date.trim();
          if (typeof args.enabled === 'boolean') patch.enabled = args.enabled;
          if (typeof args.sound === 'string' && VALID_SOUNDS.includes(args.sound as AlarmSoundId)) {
            patch.sound = args.sound as AlarmSoundId;
          }
          await store.updateReminder(target.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated reminder "${patch.title || target.title}"` });
          break;
        }

        case 'toggle_reminder': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Reminder "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const enabled = typeof args.enabled === 'boolean' ? args.enabled : !target.enabled;
          await store.updateReminder(target.id, { enabled });
          results.push({ name: call.name, ok: true, summary: `${enabled ? 'Enabled' : 'Paused'} "${target.title}"` });
          break;
        }

        case 'complete_reminder_today': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Reminder "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const dateKey =
            typeof args.date === 'string' && isValidDateKey(args.date.trim()) ? args.date.trim() : toDateKey();
          store.toggleReminderCompletedDate(target.id, dateKey);
          results.push({ name: call.name, ok: true, summary: `Toggled check-off for "${target.title}" (${dateKey})` });
          break;
        }

        case 'delete_reminder': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Reminder "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          await store.deleteReminder(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted reminder "${target.title}"` });
          break;
        }

        // ─── CALENDAR EVENTS (CRUD) ────────────────────────────────────────
        case 'add_calendar_event': {
          const title = String(args.title || '').trim();
          const rawDate = String(args.date || '').trim();
          const date = isValidDateKey(rawDate) ? rawDate : toDateKey();
          if (!title) {
            results.push({ name: call.name, ok: false, summary: 'Event title missing' });
            break;
          }
          const type = (['academic', 'holiday', 'exam', 'quiz', 'deadline', 'ta_duty', 'personal', 'other'].includes(
            String(args.type)
          )
            ? String(args.type)
            : 'academic') as CalendarEventType;
          const sub = findSubject(data.subjects, typeof args.subjectQuery === 'string' ? args.subjectQuery : undefined);
          const rawEnd = typeof args.endDate === 'string' ? args.endDate.trim() : '';
          const endDate = rawEnd && isValidDateKey(rawEnd) ? rawEnd : undefined;
          const rawStart = typeof args.startTime === 'string' ? args.startTime.trim() : '';
          const startTime = rawStart && isValidTime(rawStart) ? rawStart : undefined;
          const rawEndTime = typeof args.endTime === 'string' ? args.endTime.trim() : '';
          const endTime = rawEndTime && isValidTime(rawEndTime) ? rawEndTime : undefined;

          store.addCalendarEvent({
            title,
            date,
            endDate,
            startTime,
            endTime,
            type,
            subjectId: sub?.id,
            location: typeof args.location === 'string' ? args.location.trim() : undefined,
            description: typeof args.description === 'string' ? args.description.trim() : undefined,
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Added ${type} "${title}" on ${date}${startTime ? ` ${startTime}` : ''}`,
          });
          break;
        }

        case 'update_calendar_event': {
          const target = findByIdOrTitle(data.calendarEvents, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Event "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const patch: Partial<typeof target> = {};
          if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim();
          if (typeof args.date === 'string' && isValidDateKey(args.date.trim())) patch.date = args.date.trim();
          if (typeof args.endDate === 'string' && isValidDateKey(args.endDate.trim())) patch.endDate = args.endDate.trim();
          if (typeof args.startTime === 'string' && isValidTime(args.startTime.trim())) patch.startTime = args.startTime.trim();
          if (typeof args.endTime === 'string' && isValidTime(args.endTime.trim())) patch.endTime = args.endTime.trim();
          if (
            typeof args.type === 'string' &&
            ['academic', 'holiday', 'exam', 'quiz', 'deadline', 'ta_duty', 'personal', 'other'].includes(args.type)
          ) {
            patch.type = args.type as CalendarEventType;
          }
          if (typeof args.location === 'string') patch.location = args.location.trim();
          if (typeof args.description === 'string') patch.description = args.description.trim();
          store.updateCalendarEvent(target.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated event "${patch.title || target.title}"` });
          break;
        }

        case 'delete_calendar_event': {
          const target = findByIdOrTitle(data.calendarEvents, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Event "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          store.deleteCalendarEvent(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted event "${target.title}"` });
          break;
        }

        // ─── NOTES (CRUD) ──────────────────────────────────────────────────
        case 'add_note': {
          const title = String(args.title || '').trim();
          const content = String(args.content || '').trim();
          if (!title && !content) {
            results.push({ name: call.name, ok: false, summary: 'Note title/content missing' });
            break;
          }
          const sub = findSubject(data.subjects, typeof args.subjectQuery === 'string' ? args.subjectQuery : undefined);
          const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim()).filter(Boolean) : [];
          store.addNote({
            title: title || content.slice(0, 40),
            content: content || title,
            subjectId: sub?.id,
            tags,
            pinned: Boolean(args.pinned),
            attachments: [],
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Saved note "${title || content.slice(0, 40)}"${sub ? ` (${sub.code})` : ''}`,
          });
          break;
        }

        case 'update_note': {
          const target = findByIdOrTitle(data.notes, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Note "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const patch: Partial<typeof target> = {};
          if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim();
          if (typeof args.content === 'string') patch.content = args.content.trim();
          if (Array.isArray(args.tags)) patch.tags = args.tags.map((t) => String(t).trim()).filter(Boolean);
          if (typeof args.pinned === 'boolean') patch.pinned = args.pinned;
          if (typeof args.subjectQuery === 'string') {
            const sub = findSubject(data.subjects, args.subjectQuery);
            if (sub) patch.subjectId = sub.id;
          }
          store.updateNote(target.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated note "${patch.title || target.title}"` });
          break;
        }

        case 'delete_note': {
          const target = findByIdOrTitle(data.notes, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Note "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          store.deleteNote(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted note "${target.title}"` });
          break;
        }

        // ─── VOICE MEMOS (Edit/Delete metadata) ────────────────────────────
        case 'update_voice_memo': {
          const target = findByIdOrTitle(data.voiceMemos, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Voice memo "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          const patch: Partial<typeof target> = {};
          if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim();
          if (typeof args.transcript === 'string') patch.transcript = args.transcript.trim();
          store.updateVoiceMemo(target.id, patch);
          results.push({ name: call.name, ok: true, summary: `Updated voice memo "${patch.title || target.title}"` });
          break;
        }

        case 'delete_voice_memo': {
          const target = findByIdOrTitle(data.voiceMemos, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Voice memo "${String(args.idOrTitle || '')}" not found` });
            break;
          }
          store.deleteVoiceMemo(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted voice memo "${target.title}"` });
          break;
        }

        // ─── FOCUS TIMER ───────────────────────────────────────────────────
        case 'log_timer_session': {
          const durationMins = typeof args.durationMins === 'number' && args.durationMins > 0 ? args.durationMins : 25;
          const label = String(args.label || 'Focus Session').trim();
          const sub = findSubject(data.subjects, typeof args.subjectQuery === 'string' ? args.subjectQuery : undefined);
          const rawMode = String(args.mode || 'focus');
          const mode = (['focus', 'pomodoro', 'break', 'countdown', 'stopwatch'].includes(rawMode)
            ? rawMode
            : 'focus') as 'focus' | 'pomodoro' | 'break' | 'countdown' | 'stopwatch';
          store.logTimerSession({
            label,
            mode,
            durationSec: Math.round(durationMins * 60),
            subjectId: sub?.id,
          });
          results.push({ name: call.name, ok: true, summary: `Logged ${durationMins}m focus session "${label}"` });
          break;
        }

        // ─── SETTINGS & THEME ──────────────────────────────────────────────
        case 'update_settings': {
          const patch: Record<string, unknown> = {};
          if (typeof args.userName === 'string' && args.userName.trim()) patch.userName = args.userName.trim();
          if (typeof args.institutionLabel === 'string' && args.institutionLabel.trim()) {
            patch.institutionLabel = args.institutionLabel.trim();
          }
          if (typeof args.theme === 'string' && VALID_THEMES.includes(args.theme.trim().toLowerCase() as ThemeId)) {
            patch.theme = args.theme.trim().toLowerCase() as ThemeId;
          }
          if (typeof args.defaultAlarmSound === 'string' && VALID_SOUNDS.includes(args.defaultAlarmSound as AlarmSoundId)) {
            patch.defaultAlarmSound = args.defaultAlarmSound as AlarmSoundId;
          }
          if (typeof args.defaultFocusMins === 'number' && args.defaultFocusMins > 0) {
            patch.defaultFocusMins = Math.round(args.defaultFocusMins);
          }
          if (typeof args.defaultBreakMins === 'number' && args.defaultBreakMins > 0) {
            patch.defaultBreakMins = Math.round(args.defaultBreakMins);
          }
          if (typeof args.defaultTargetAttendance === 'number') {
            patch.defaultTargetAttendance = Math.max(1, Math.min(100, Math.round(args.defaultTargetAttendance)));
          }
          if (typeof args.mentorEnabled === 'boolean') patch.mentorEnabled = args.mentorEnabled;

          if (Object.keys(patch).length === 0) {
            results.push({ name: call.name, ok: false, summary: 'No valid settings fields provided' });
            break;
          }
          store.updateSettings(patch);
          results.push({ name: call.name, ok: true, summary: `Updated settings (${Object.keys(patch).join(', ')})` });
          break;
        }

        case 'set_theme': {
          const themeArg = String(args.theme || '').trim().toLowerCase() as ThemeId;
          if (!VALID_THEMES.includes(themeArg)) {
            results.push({ name: call.name, ok: false, summary: `Unknown theme "${themeArg}"` });
            break;
          }
          store.updateSettings({ theme: themeArg });
          results.push({ name: call.name, ok: true, summary: `Switched theme to ${themeArg}` });
          break;
        }

        // ─── DEMO / BULK SEED & RESET ──────────────────────────────────────
        case 'populate_sample_data': {
          const today = toDateKey();
          const demoSubjects = [
            {
              code: 'CS5102',
              name: 'Computer Systems',
              instructor: 'Dr. Moumita Patra',
              credits: 6,
              color: '#2563EB',
              room: 'LH-101',
              syllabusNote: 'Linux process/thread management, CPU scheduling, memory management, filesystems, networking. Practical: socket programming & Wireshark. Book: OSTEP.',
              dailyStudyTargetMins: 60,
              schedule: [
                { id: createId('slot'), day: 1 as DayOfWeek, startTime: '09:00', endTime: '10:00', room: 'LH-101', kind: 'lecture' as const },
                { id: createId('slot'), day: 3 as DayOfWeek, startTime: '11:00', endTime: '12:00', room: 'LH-101', kind: 'lecture' as const },
                { id: createId('slot'), day: 5 as DayOfWeek, startTime: '14:00', endTime: '16:00', room: 'SysLab', kind: 'lab' as const },
              ],
            },
            {
              code: 'CS5301',
              name: 'Machine Learning',
              instructor: 'Dr. Awekar',
              credits: 6,
              color: '#7C3AED',
              room: 'LH-202',
              syllabusNote: 'Regression, classification, neural nets, SVM, clustering, PCA, RL intro. Book: Bishop PRML.',
              dailyStudyTargetMins: 60,
              schedule: [
                { id: createId('slot'), day: 2 as DayOfWeek, startTime: '10:00', endTime: '11:00', room: 'LH-202', kind: 'lecture' as const },
                { id: createId('slot'), day: 4 as DayOfWeek, startTime: '10:00', endTime: '11:00', room: 'LH-202', kind: 'lecture' as const },
              ],
            },
            {
              code: 'CS5289',
              name: 'Advanced Memory Systems',
              instructor: 'Dr. Lokesh Siddhu',
              credits: 6,
              color: '#059669',
              room: 'Sem-1',
              syllabusNote: 'Memory architectures, 3D-stacked memory, thermal management. Grading: Project 30%, End-sem 25%, Mid-sem 15%, Assignments 10%, Presentations 10%, Participation 7%, Attendance 3%.',
              dailyStudyTargetMins: 45,
              schedule: [
                { id: createId('slot'), day: 2 as DayOfWeek, startTime: '09:00', endTime: '10:00', room: 'Sem-1', kind: 'lecture' as const },
                { id: createId('slot'), day: 3 as DayOfWeek, startTime: '10:00', endTime: '11:00', room: 'Sem-1', kind: 'lecture' as const },
                { id: createId('slot'), day: 4 as DayOfWeek, startTime: '11:00', endTime: '12:00', room: 'Sem-1', kind: 'lecture' as const },
              ],
            },
            {
              code: 'NPTEL-IOT',
              name: 'Introduction to IoT',
              instructor: 'Prof. Sudip Misra (IIT KGP)',
              credits: 3,
              color: '#D97706',
              room: 'Online',
              syllabusNote: '12-week online elective: networking, protocols, sensor networks, cloud/fog, Arduino & Raspberry Pi. Confirm credit transfer approval first.',
              dailyStudyTargetMins: 30,
              schedule: [],
            },
          ];

          for (const s of demoSubjects) {
            store.addSubject({ ...s, targetAttendance: 75 });
          }

          const freshSubs = useAppStore.getState().data.subjects;
          const findNew = (code: string) => freshSubs.find((s) => s.code === code)?.id;

          // Attendance samples (safe, borderline & recovery!)
          const cs5102 = findNew('CS5102');
          const cs5301 = findNew('CS5301');
          const cs5289 = findNew('CS5289');
          if (cs5102) {
            for (let i = 1; i <= 8; i++) {
              store.markAttendance(cs5102, addDays(today, -i), i <= 7 ? 'present' : 'absent', undefined, `Demo lecture ${i}`);
            }
          }
          if (cs5301) {
            for (let i = 1; i <= 6; i++) {
              store.markAttendance(cs5301, addDays(today, -i), i <= 4 ? 'present' : 'absent', undefined, `ML class ${i}`);
            }
          }
          if (cs5289) {
            for (let i = 1; i <= 5; i++) {
              store.markAttendance(cs5289, addDays(today, -i), 'present', undefined, `Memory arch ${i}`);
            }
          }

          // Sample Homework
          store.addHomework({ title: 'Socket Programming Lab 1', subjectId: cs5102, dueDate: addDays(today, 2), dueTime: '23:59', priority: 'high', category: 'assignment' });
          store.addHomework({ title: 'SVM Kernel Derivation Sheet', subjectId: cs5301, dueDate: addDays(today, 1), dueTime: '17:00', priority: 'urgent', category: 'homework' });
          store.addHomework({ title: '3D-Stacked DRAM Paper Reading', subjectId: cs5289, dueDate: addDays(today, 5), priority: 'medium', category: 'reading' });

          // Sample Calendar Events
          store.addCalendarEvent({ title: 'ML Quiz 1', date: addDays(today, 4), startTime: '10:00', type: 'quiz', subjectId: cs5301, location: 'LH-202' });
          store.addCalendarEvent({ title: 'Midsem Exams', date: addDays(today, 18), endDate: addDays(today, 23), type: 'exam', description: 'Check hall ticket & revision plan.' });
          store.addCalendarEvent({ title: 'Institute Holiday', date: addDays(today, 9), type: 'holiday' });

          // Sample Reminders
          await store.addReminder({ title: 'TA Biometric Punch-In', category: 'biometric', time: '09:15', repeat: 'weekdays', sound: 'soft_ping', enabled: true });
          await store.addReminder({ title: 'Evening Revision Block', category: 'revision', time: '19:30', repeat: 'daily', sound: 'calm_chime', enabled: true });

          // Sample Notes & Focus Logs
          store.addNote({ title: 'OSTEP Chapter 4 — Processes', content: 'PCB stores registers, state, PID & memory pointers. Context switch saves/restores kernel stack.', subjectId: cs5102, tags: ['systems', 'midsem'], pinned: true, attachments: [] });
          store.addNote({ title: 'PCA Intuition Summary', content: 'Center X -> Covariance matrix -> Top-k eigenvectors maximize projected variance.', subjectId: cs5301, tags: ['ml'], pinned: false, attachments: [] });
          store.logTimerSession({ label: 'Systems Lab Prep', mode: 'focus', durationSec: 2700, subjectId: cs5102 });
          store.logTimerSession({ label: 'ML Revision Sprint', mode: 'pomodoro', durationSec: 1500, subjectId: cs5301 });

          results.push({ name: call.name, ok: true, summary: 'Loaded full demo dataset (4 subjects, attendance, tasks, events, reminders, notes & focus logs)' });
          break;
        }

        case 'clear_academic_data': {
          const allowed = ['subjects', 'attendance', 'homework', 'reminders', 'calendarEvents', 'notes', 'voiceMemos', 'timerSessions'];
          const rawSections = Array.isArray(args.sections)
            ? (args.sections.map((x) => String(x)).filter((x) => allowed.includes(x)) as (
                | 'subjects'
                | 'attendance'
                | 'homework'
                | 'reminders'
                | 'calendarEvents'
                | 'notes'
                | 'voiceMemos'
                | 'timerSessions'
              )[])
            : undefined;
          const count = await store.clearAcademicData(rawSections);
          results.push({
            name: call.name,
            ok: true,
            summary: rawSections?.length
              ? `Cleared ${rawSections.join(', ')} (${count} items removed; Vault & Drive link kept safe)`
              : `Cleared all academic data (${count} items removed; Vault & Drive link kept safe)`,
          });
          break;
        }

        // ─── SYNC & NAVIGATION ─────────────────────────────────────────────
        case 'sync_drive': {
          const syncRes = await store.syncNow('manual');
          results.push({ name: call.name, ok: syncRes.ok, summary: syncRes.message });
          break;
        }

        case 'navigate': {
          const target = String(args.target || '').trim().toLowerCase();
          if (['today', 'subjects', 'calendar', 'focus', 'vault', 'settings', 'capture'].includes(target)) {
            navigateTarget = target;
            results.push({ name: call.name, ok: true, summary: `Opening ${target}` });
          } else {
            results.push({ name: call.name, ok: false, summary: `Unknown screen "${target}"` });
          }
          break;
        }

        default:
          results.push({ name: call.name, ok: false, summary: `Unsupported action "${call.name}"` });
      }
    } catch (err) {
      results.push({
        name: call.name,
        ok: false,
        summary: err instanceof Error ? err.message : `Failed executing ${call.name}`,
      });
    }
  }

  return { results, navigateTarget };
}
