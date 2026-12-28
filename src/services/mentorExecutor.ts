import {
  AlarmSoundId,
  AttendanceStatus,
  CalendarEventType,
  DayOfWeek,
  PersistedData,
  Priority,
  ReminderRepeat,
  Subject,
  ThemeId,
} from '../types/models';
import { computeAttendanceStats } from '../utils/attendance';
import {
  DAY_FULL,
  daysBetween,
  formatTime12h,
  getDayOfWeek,
  isValidDateKey,
  isValidTime,
  nowMinutes,
  timeToMinutes,
  toDateKey,
} from '../utils/date';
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

const SUBJECT_PALETTE = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0891B2', '#DB2777'];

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

        case 'complete_homework': {
          const target = findByIdOrTitle(data.homework, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Could not find task "${String(args.idOrTitle || '')}"` });
            break;
          }
          if (!target.completed) store.toggleHomework(target.id);
          results.push({ name: call.name, ok: true, summary: `Marked "${target.title}" complete` });
          break;
        }

        case 'delete_homework': {
          const target = findByIdOrTitle(data.homework, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Could not find task "${String(args.idOrTitle || '')}"` });
            break;
          }
          store.deleteHomework(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted task "${target.title}"` });
          break;
        }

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
            store.logClassSession({ subjectId: sub.id, date, status, isExtra: true, note });
          } else {
            store.markAttendance(sub.id, date, status, undefined, note);
          }
          results.push({
            name: call.name,
            ok: true,
            summary: `Marked ${sub.code} as ${status.toUpperCase()} on ${date}${isExtra ? ' (extra class)' : ''}`,
          });
          break;
        }

        case 'add_subject': {
          const name = String(args.name || '').trim();
          const code = String(args.code || name.slice(0, 5)).trim().toUpperCase();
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

          store.addSubject({
            code,
            name,
            instructor: typeof args.instructor === 'string' ? args.instructor.trim() : '',
            credits,
            color: SUBJECT_PALETTE[data.subjects.length % SUBJECT_PALETTE.length],
            targetAttendance,
            room: typeof args.room === 'string' ? args.room.trim() : undefined,
            dailyStudyTargetMins,
            schedule: [],
          });
          results.push({ name: call.name, ok: true, summary: `Added subject ${code} — ${name}` });
          break;
        }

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

          await store.addReminder({
            title,
            note: typeof args.note === 'string' ? args.note.trim() : undefined,
            category,
            time,
            repeat,
            date,
            weekday,
            sound: (data.settings.defaultAlarmSound || 'calm_chime') as AlarmSoundId,
            enabled: true,
          });
          results.push({
            name: call.name,
            ok: true,
            summary: `Set reminder "${title}" at ${time} (${repeat === 'none' ? date : repeat})`,
          });
          break;
        }

        case 'toggle_reminder': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Could not find reminder "${String(args.idOrTitle || '')}"` });
            break;
          }
          const enabled = typeof args.enabled === 'boolean' ? args.enabled : !target.enabled;
          await store.updateReminder(target.id, { enabled });
          results.push({ name: call.name, ok: true, summary: `${enabled ? 'Enabled' : 'Paused'} reminder "${target.title}"` });
          break;
        }

        case 'delete_reminder': {
          const target = findByIdOrTitle(data.reminders, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Could not find reminder "${String(args.idOrTitle || '')}"` });
            break;
          }
          await store.deleteReminder(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted reminder "${target.title}"` });
          break;
        }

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

        case 'delete_calendar_event': {
          const target = findByIdOrTitle(data.calendarEvents, String(args.idOrTitle || ''));
          if (!target) {
            results.push({ name: call.name, ok: false, summary: `Could not find event "${String(args.idOrTitle || '')}"` });
            break;
          }
          store.deleteCalendarEvent(target.id);
          results.push({ name: call.name, ok: true, summary: `Deleted event "${target.title}"` });
          break;
        }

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
