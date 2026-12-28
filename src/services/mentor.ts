import { PersistedData } from '../types/models';
import { computeAttendanceStats } from '../utils/attendance';
import {
  DAY_FULL,
  daysBetween,
  formatTime12h,
  getDayOfWeek,
  nowMinutes,
  timeToMinutes,
  toDateKey,
} from '../utils/date';

import { ExecutedMentorAction, executeMentorToolCalls, MentorToolCall } from './mentorExecutor';

export interface MentorAction {
  label: string;
  target: 'today' | 'focus' | 'subjects' | 'calendar' | 'vault' | 'settings' | 'capture';
}

export interface MentorInsight {
  headline: string;
  body: string;
  tone: 'info' | 'warning' | 'success' | 'urgent';
  chips: string[];
  action?: MentorAction;
}

export interface MentorImageAttachment {
  uri: string;
  base64: string;
  mimeType: string;
}

export interface MentorMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  source: 'offline' | 'gemini' | 'error';
  imageUri?: string; // Display-only thumbnail URI (base64 is never persisted in chat history!)
  action?: MentorAction;
  executedActions?: ExecutedMentorAction[];
  createdAt: string;
}

export const MENTOR_QUICK_PROMPTS = [
  'Build my study plan for today',
  'Which classes can I safely skip?',
  'Add a reminder for TA biometric 9:15am weekdays',
  'Check upcoming exams & deadlines',
  'Summarize my pending homework',
  'Sync my Google Drive now',
];

const MENTOR_TOOL_DECLARATIONS = [
  {
    name: 'add_subject',
    description: 'Add a new course/subject with full details including syllabusNote (topics, books, grading, faculty, dates) and weekly schedule slots.',
    parameters: {
      type: 'OBJECT',
      properties: {
        code: { type: 'STRING', description: 'Course code e.g. CS5102, CS5301, NPTEL-IOT.' },
        name: { type: 'STRING', description: 'Full course name.' },
        instructor: { type: 'STRING', description: 'Professor name or faculty ID.' },
        credits: { type: 'NUMBER' },
        targetAttendance: { type: 'NUMBER' },
        dailyStudyTargetMins: { type: 'NUMBER' },
        room: { type: 'STRING' },
        color: { type: 'STRING', description: 'Optional hex color like #2563EB.' },
        syllabusNote: { type: 'STRING', description: 'All topics, practicals, books, grading split, dates, and important notes.' },
        schedule: {
          type: 'ARRAY',
          description: 'Weekly class slots.',
          items: {
            type: 'OBJECT',
            properties: {
              day: { type: 'STRING', description: 'sun, mon, tue, wed, thu, fri, or sat' },
              startTime: { type: 'STRING', description: 'HH:MM 24h e.g. 09:00' },
              endTime: { type: 'STRING', description: 'HH:MM 24h e.g. 10:00' },
              room: { type: 'STRING' },
              kind: { type: 'STRING', enum: ['lecture', 'lab', 'tutorial', 'ta_duty', 'other'] },
            },
            required: ['day', 'startTime'],
          },
        },
      },
      required: ['code', 'name'],
    },
  },
  {
    name: 'update_subject',
    description: 'Edit any field of an existing subject (including syllabusNote, instructor, credits, schedule, color, room).',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrCode: { type: 'STRING', description: 'Existing subject ID, code, or name.' },
        code: { type: 'STRING' },
        name: { type: 'STRING' },
        instructor: { type: 'STRING' },
        credits: { type: 'NUMBER' },
        targetAttendance: { type: 'NUMBER' },
        dailyStudyTargetMins: { type: 'NUMBER' },
        room: { type: 'STRING' },
        color: { type: 'STRING' },
        syllabusNote: { type: 'STRING' },
        schedule: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              day: { type: 'STRING' },
              startTime: { type: 'STRING' },
              endTime: { type: 'STRING' },
              room: { type: 'STRING' },
              kind: { type: 'STRING', enum: ['lecture', 'lab', 'tutorial', 'ta_duty', 'other'] },
            },
            required: ['day', 'startTime'],
          },
        },
      },
      required: ['idOrCode'],
    },
  },
  {
    name: 'delete_subject',
    description: 'Delete a subject and its attendance records.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrCode: { type: 'STRING', description: 'Subject ID, code, or name.' } },
      required: ['idOrCode'],
    },
  },
  {
    name: 'mark_attendance',
    description: 'Log attendance (present, absent, or cancelled) for a subject.',
    parameters: {
      type: 'OBJECT',
      properties: {
        subjectQuery: { type: 'STRING', description: 'Subject code or name.' },
        status: { type: 'STRING', enum: ['present', 'absent', 'cancelled'] },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD; defaults to today.' },
        startTime: { type: 'STRING', description: 'Optional HH:MM for extra classes.' },
        note: { type: 'STRING', description: 'Optional note about what was taught.' },
        isExtra: { type: 'BOOLEAN', description: 'True if extra/makeup class.' },
      },
      required: ['subjectQuery', 'status'],
    },
  },
  {
    name: 'update_attendance',
    description: 'Edit an existing attendance record by ID.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING' },
        status: { type: 'STRING', enum: ['present', 'absent', 'cancelled'] },
        note: { type: 'STRING' },
        date: { type: 'STRING' },
        isExtra: { type: 'BOOLEAN' },
        startTime: { type: 'STRING' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_attendance',
    description: 'Delete an attendance record by ID.',
    parameters: {
      type: 'OBJECT',
      properties: { id: { type: 'STRING' } },
      required: ['id'],
    },
  },
  {
    name: 'add_homework',
    description: 'Create a new homework, assignment, project, reading, or task item.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        subjectQuery: { type: 'STRING' },
        dueDate: { type: 'STRING', description: 'YYYY-MM-DD.' },
        dueTime: { type: 'STRING', description: 'HH:MM 24h.' },
        priority: { type: 'STRING', enum: ['low', 'medium', 'high', 'urgent'] },
        category: { type: 'STRING', enum: ['homework', 'assignment', 'project', 'reading', 'exam_prep', 'general'] },
        description: { type: 'STRING' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_homework',
    description: 'Edit an existing homework/task.',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        description: { type: 'STRING' },
        subjectQuery: { type: 'STRING' },
        dueDate: { type: 'STRING' },
        dueTime: { type: 'STRING' },
        priority: { type: 'STRING', enum: ['low', 'medium', 'high', 'urgent'] },
        completed: { type: 'BOOLEAN' },
      },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'complete_homework',
    description: 'Mark an existing homework or task as completed.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'delete_homework',
    description: 'Delete a homework/task item.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'add_reminder',
    description: 'Schedule a notification reminder (one-time, daily, weekdays Mon-Fri, or weekly).',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        time: { type: 'STRING', description: 'HH:MM in 24h format.' },
        repeat: { type: 'STRING', enum: ['none', 'daily', 'weekdays', 'weekly'] },
        date: { type: 'STRING', description: 'YYYY-MM-DD when repeat is none.' },
        weekday: { type: 'NUMBER', description: '0=Sun..6=Sat when repeat is weekly.' },
        subjectQuery: { type: 'STRING' },
        category: { type: 'STRING', enum: ['exam', 'homework', 'biometric', 'ta_duty', 'routine', 'revision', 'urgent', 'custom'] },
        sound: { type: 'STRING', enum: ['calm_chime', 'bell_zen', 'urgent_alarm', 'soft_ping'] },
        note: { type: 'STRING' },
      },
      required: ['title', 'time'],
    },
  },
  {
    name: 'update_reminder',
    description: 'Edit an existing reminder.',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        note: { type: 'STRING' },
        time: { type: 'STRING' },
        repeat: { type: 'STRING', enum: ['none', 'daily', 'weekdays', 'weekly'] },
        date: { type: 'STRING' },
        enabled: { type: 'BOOLEAN' },
        sound: { type: 'STRING', enum: ['calm_chime', 'bell_zen', 'urgent_alarm', 'soft_ping'] },
      },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'toggle_reminder',
    description: 'Enable or pause an existing reminder.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' }, enabled: { type: 'BOOLEAN' } },
      required: ['idOrTitle', 'enabled'],
    },
  },
  {
    name: 'complete_reminder_today',
    description: 'Toggle completion check-off for a recurring reminder on today or a given date.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' }, date: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'delete_reminder',
    description: 'Delete a reminder.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'add_calendar_event',
    description: 'Add an exam, quiz, holiday, deadline, TA duty, or academic event to the calendar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        date: { type: 'STRING', description: 'YYYY-MM-DD.' },
        endDate: { type: 'STRING' },
        startTime: { type: 'STRING', description: 'HH:MM 24h.' },
        endTime: { type: 'STRING', description: 'HH:MM 24h.' },
        type: { type: 'STRING', enum: ['academic', 'holiday', 'exam', 'quiz', 'deadline', 'ta_duty', 'personal', 'other'] },
        subjectQuery: { type: 'STRING' },
        location: { type: 'STRING' },
        description: { type: 'STRING' },
      },
      required: ['title', 'date', 'type'],
    },
  },
  {
    name: 'update_calendar_event',
    description: 'Edit an existing calendar event.',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        date: { type: 'STRING' },
        endDate: { type: 'STRING' },
        startTime: { type: 'STRING' },
        endTime: { type: 'STRING' },
        type: { type: 'STRING', enum: ['academic', 'holiday', 'exam', 'quiz', 'deadline', 'ta_duty', 'personal', 'other'] },
        location: { type: 'STRING' },
        description: { type: 'STRING' },
      },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'delete_calendar_event',
    description: 'Delete a calendar event.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'add_note',
    description: 'Create a study note.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        content: { type: 'STRING' },
        subjectQuery: { type: 'STRING' },
        tags: { type: 'ARRAY', items: { type: 'STRING' } },
        pinned: { type: 'BOOLEAN' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'update_note',
    description: 'Edit an existing note.',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        content: { type: 'STRING' },
        subjectQuery: { type: 'STRING' },
        tags: { type: 'ARRAY', items: { type: 'STRING' } },
        pinned: { type: 'BOOLEAN' },
      },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'delete_note',
    description: 'Delete a note.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'update_voice_memo',
    description: 'Rename or edit transcript of a voice memo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        idOrTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        transcript: { type: 'STRING' },
      },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'delete_voice_memo',
    description: 'Delete a voice memo.',
    parameters: {
      type: 'OBJECT',
      properties: { idOrTitle: { type: 'STRING' } },
      required: ['idOrTitle'],
    },
  },
  {
    name: 'log_timer_session',
    description: 'Log a completed study/focus timer session.',
    parameters: {
      type: 'OBJECT',
      properties: {
        label: { type: 'STRING' },
        durationMins: { type: 'NUMBER' },
        subjectQuery: { type: 'STRING' },
        mode: { type: 'STRING', enum: ['focus', 'pomodoro', 'break', 'countdown', 'stopwatch'] },
      },
      required: ['label', 'durationMins'],
    },
  },
  {
    name: 'update_settings',
    description: 'Update user profile or app preferences (name, institution, theme, sound, focus mins, target attendance, mentor card).',
    parameters: {
      type: 'OBJECT',
      properties: {
        userName: { type: 'STRING' },
        institutionLabel: { type: 'STRING' },
        theme: {
          type: 'STRING',
          enum: ['system', 'light', 'dark', 'skyscanner', 'netflix', 'vande_bharat', 'vande_bharat_light', 'emerald', 'royal'],
        },
        defaultAlarmSound: { type: 'STRING', enum: ['calm_chime', 'bell_zen', 'urgent_alarm', 'soft_ping'] },
        defaultFocusMins: { type: 'NUMBER' },
        defaultBreakMins: { type: 'NUMBER' },
        defaultTargetAttendance: { type: 'NUMBER' },
        mentorEnabled: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'set_theme',
    description: 'Change the ScholarDrive app theme.',
    parameters: {
      type: 'OBJECT',
      properties: {
        theme: {
          type: 'STRING',
          enum: ['system', 'light', 'dark', 'skyscanner', 'netflix', 'vande_bharat', 'vande_bharat_light', 'emerald', 'royal'],
        },
      },
      required: ['theme'],
    },
  },
  {
    name: 'populate_sample_data',
    description: 'Populate the app with a complete realistic demo dataset (4 subjects with schedules/syllabus, attendance logs, homework, reminders, calendar exams/holidays, notes & focus logs). Use when user asks for sample/demo data.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'clear_academic_data',
    description: 'Clear selected academic sections or ALL academic data (subjects, attendance, homework, reminders, calendarEvents, notes, voiceMemos, timerSessions) with deletion tombstones so Drive sync stays clean. Keeps Google Account, Drive link & encrypted Vault safe!',
    parameters: {
      type: 'OBJECT',
      properties: {
        sections: {
          type: 'ARRAY',
          description: 'Optional list of sections to clear. Omit to clear ALL academic sections.',
          items: {
            type: 'STRING',
            enum: ['subjects', 'attendance', 'homework', 'reminders', 'calendarEvents', 'notes', 'voiceMemos', 'timerSessions'],
          },
        },
      },
    },
  },
  {
    name: 'sync_drive',
    description: 'Immediately sync ScholarDrive data with Google Drive.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'navigate',
    description: 'Open a specific tab or quick capture screen inside ScholarDrive.',
    parameters: {
      type: 'OBJECT',
      properties: {
        target: { type: 'STRING', enum: ['today', 'subjects', 'calendar', 'focus', 'vault', 'settings', 'capture'] },
      },
      required: ['target'],
    },
  },
];

export function buildDailyMentorInsight(data: PersistedData): MentorInsight {
  const todayKey = toDateKey();
  const dow = getDayOfWeek(todayKey);
  const curMin = nowMinutes();

  const todayHoliday = data.calendarEvents.find(
    (e) => e.type === 'holiday' && e.date <= todayKey && (e.endDate || e.date) >= todayKey
  );

  const overdueHw = data.homework.filter((h) => !h.completed && h.dueDate < todayKey);
  const dueTodayHw = data.homework.filter((h) => !h.completed && h.dueDate === todayKey);

  const attAlerts = data.subjects
    .filter((s) => s.credits > 0 && s.targetAttendance > 0)
    .map((s) => ({
      sub: s,
      stats: computeAttendanceStats(data.attendance, s.id, s.targetAttendance),
    }))
    .filter((x) => x.stats.status === 'danger' || x.stats.status === 'borderline');

  const nextExam = data.calendarEvents
    .filter((e) => (e.type === 'exam' || e.type === 'quiz') && e.date >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const todayClasses = data.subjects
    .flatMap((s) => s.schedule.filter((sl) => sl.day === dow).map((sl) => ({ s, sl })))
    .sort((a, b) => timeToMinutes(a.sl.startTime) - timeToMinutes(b.sl.startTime));

  const nextClass = todayClasses.find((c) => timeToMinutes(c.sl.endTime) >= curMin);

  if (data.subjects.length === 0 && data.homework.length === 0 && data.calendarEvents.length === 0) {
    return {
      headline: 'Welcome — Let’s Set Up Your OS',
      body: 'Add your first Subject profile & timetable (or import your academic calendar JSON) so I can build personalized daily study plans, 75% attendance alerts, and exam prep schedules.',
      tone: 'info',
      chips: ['Build my study plan for today', 'How should I organize my week?'],
      action: { label: 'Add First Subject', target: 'subjects' },
    };
  }

  if (overdueHw.length > 0) {
    return {
      headline: `${overdueHw.length} Overdue Task${overdueHw.length > 1 ? 's' : ''} Need Action`,
      body: `Start with "${overdueHw[0].title}" using a single 25-minute Focus sprint. Clearing your oldest task unlocks momentum for the rest of ${DAY_FULL[dow]}!`,
      tone: 'urgent',
      chips: ['Summarize my pending homework', 'Build my study plan for today'],
      action: { label: 'Start 25m Sprint', target: 'focus' },
    };
  }

  if (attAlerts.length > 0) {
    const worst = attAlerts.sort((a, b) => a.stats.percentage - b.stats.percentage)[0];
    return {
      headline: `Attendance Alert: ${worst.sub.code} (${worst.stats.percentage.toFixed(0)}%)`,
      body: `${worst.stats.message}. Don’t skip the next lecture — I can compute exact safe skips for every subject!`,
      tone: 'warning',
      chips: ['Which classes can I safely skip?', 'Build my study plan for today'],
      action: { label: 'Open Subjects', target: 'subjects' },
    };
  }

  if (nextExam) {
    const diff = daysBetween(todayKey, nextExam.date);
    if (diff <= 7) {
      return {
        headline: `${nextExam.title} in ${diff === 0 ? 'TODAY' : `${diff} Day${diff === 1 ? '' : 's'}`}`,
        body: `Shift into targeted revision mode: 2 focused blocks daily + solve past questions. ${dueTodayHw.length > 0 ? `Also finish "${dueTodayHw[0].title}" today.` : 'Zero overdue HW — nice consistency!'}`,
        tone: diff <= 2 ? 'urgent' : 'warning',
        chips: ['Check upcoming exams & deadlines', 'Build my study plan for today'],
        action: { label: 'Start Revision Timer', target: 'focus' },
      };
    }
  }

  if (todayHoliday) {
    return {
      headline: `Holiday: ${todayHoliday.title}`,
      body: 'No regular classes today! A calm 45–60 min deep-work session early gives you the rest of the day guilt-free.',
      tone: 'success',
      chips: ['Build my study plan for today', 'Give me my weekly progress report'],
      action: { label: 'Start Focus', target: 'focus' },
    };
  }

  if (nextClass) {
    const isNow = curMin >= timeToMinutes(nextClass.sl.startTime);
    return {
      headline: isNow ? `In Class: ${nextClass.s.code}` : `Up Next: ${nextClass.s.code} at ${formatTime12h(nextClass.sl.startTime)}`,
      body: isNow
        ? `Tap + to auto-tag notes or homework straight to ${nextClass.s.code}. Capture key points now so revision takes half the time!`
        : `${nextClass.s.name}${nextClass.sl.room ? ` (${nextClass.sl.room})` : ''}. Skim your last note for 3 minutes before walking in!`,
      tone: 'info',
      chips: ['Build my study plan for today', 'Which classes can I safely skip?'],
      action: { label: 'Quick Capture +', target: 'capture' },
    };
  }

  return {
    headline: 'You’re Ahead of Schedule',
    body: 'All classes are done and zero urgent alerts! Ask me for a custom study plan, attendance audit, or weekly progress summary.',
    tone: 'success',
    chips: ['Give me my weekly progress report', 'Check upcoming exams & deadlines'],
    action: { label: 'Start Deep Work', target: 'focus' },
  };
}

/**
 * Real offline reasoning engine grounded 100% in the user's live ScholarDrive data.
 */
export function answerWithOfflineMentor(data: PersistedData, question: string): {
  text: string;
  action?: MentorAction;
} {
  const q = question.toLowerCase();
  const todayKey = toDateKey();
  const dow = getDayOfWeek(todayKey);

  // 1. Attendance Audit
  if (q.includes('attend') || q.includes('75') || q.includes('percentage') || q.includes('classes')) {
    const graded = data.subjects.filter((s) => s.credits > 0);
    if (graded.length === 0) {
      return {
        text: 'No credit courses added yet! Add your subjects in the Subjects tab and log Present/Absent — I’ll track your target progress & recovery count automatically.',
        action: { label: 'Go to Subjects', target: 'subjects' },
      };
    }
    const lines = graded.map((s) => {
      const st = computeAttendanceStats(data.attendance, s.id, s.targetAttendance || 75);
      const badge = st.status === 'danger' ? 'DANGER' : st.status === 'borderline' ? 'EDGE' : st.status === 'none' ? 'NEW' : 'SAFE';
      return `• [${badge}] ${s.code}: ${st.totalHeld > 0 ? `${st.percentage.toFixed(1)}% (${st.present}/${st.totalHeld})` : 'No logs'} — ${st.message}`;
    });
    return {
      text: `Here’s your live Attendance Audit:\n\n${lines.join('\n')}\n\nRule of thumb: Never drop below your target before midsems so you keep buffer for finals!`,
      action: { label: 'Open Subjects', target: 'subjects' },
    };
  }

  // 2. Pending Homework / Tasks
  if (q.includes('homework') || q.includes('hw') || q.includes('task') || q.includes('pending') || q.includes('assign')) {
    const pending = data.homework.filter((h) => !h.completed).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (pending.length === 0) {
      return {
        text: 'Zero pending homework right now! Tap Quick + anytime a professor drops a new assignment or reading.',
        action: { label: 'Add Task', target: 'capture' },
      };
    }
    const overdue = pending.filter((h) => h.dueDate < todayKey);
    const dueToday = pending.filter((h) => h.dueDate === todayKey);
    const upcoming = pending.filter((h) => h.dueDate > todayKey);
    const fmt = (arr: typeof pending) =>
      arr
        .slice(0, 6)
        .map((h) => {
          const code = data.subjects.find((s) => s.id === h.subjectId)?.code;
          return `• ${code ? `[${code}] ` : ''}${h.title} (due ${h.dueDate}, ${h.priority})`;
        })
        .join('\n');

    let out = `You have ${pending.length} pending task${pending.length > 1 ? 's' : ''}:\n`;
    if (overdue.length) out += `\nOVERDUE (${overdue.length}):\n${fmt(overdue)}\n`;
    if (dueToday.length) out += `\nDUE TODAY (${dueToday.length}):\n${fmt(dueToday)}\n`;
    if (upcoming.length) out += `\nUPCOMING (${upcoming.length}):\n${fmt(upcoming)}`;
    return { text: out.trim(), action: { label: 'Start Focus Timer', target: 'focus' } };
  }

  // 3. Exams, Quizzes & Deadlines
  if (q.includes('exam') || q.includes('quiz') || q.includes('deadline') || q.includes('holiday') || q.includes('calendar')) {
    const future = data.calendarEvents
      .filter((e) => e.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);
    if (future.length === 0) {
      return {
        text: 'No upcoming exams or calendar events logged yet. Add them in Calendar or import a full JSON academic schedule!',
        action: { label: 'Open Calendar', target: 'calendar' },
      };
    }
    const lines = future.map((e) => {
      const diff = daysBetween(todayKey, e.date);
      const when = diff === 0 ? 'TODAY' : diff === 1 ? 'Tomorrow' : `in ${diff}d`;
      return `• ${e.type.toUpperCase()}: ${e.title} — ${e.date} (${when})`;
    });
    return {
      text: `Upcoming Academic Milestones:\n\n${lines.join('\n')}\n\nTip: For exams within 7 days, run 2×45m revision blocks + review saved notes & voice bookmarks.`,
      action: { label: 'Open Calendar', target: 'calendar' },
    };
  }

  // 4. Weekly Progress / Analytics
  if (q.includes('progress') || q.includes('report') || q.includes('week') || q.includes('stats') || q.includes('summary')) {
    const weekAgoMs = Date.now() - 7 * 86400000;
    const weekSessions = data.timerSessions.filter(
      (t) => t.mode !== 'break' && new Date(t.completedAt).getTime() >= weekAgoMs
    );
    const totalMins = Math.round(weekSessions.reduce((a, b) => a + b.durationSec, 0) / 60);
    const doneHw = data.homework.filter((h) => h.completed).length;
    const totalHw = data.homework.length;
    const completionPct = totalHw > 0 ? Math.round((doneHw / totalHw) * 100) : 100;

    return {
      text:
        `Your Live 7-Day Progress Snapshot:\n\n` +
        `• Study Time Logged: ${totalMins} min across ${weekSessions.length} session${weekSessions.length === 1 ? '' : 's'}\n` +
        `• Homework Completion: ${doneHw}/${totalHw} (${completionPct}%)\n` +
        `• Knowledge Base: ${data.notes.length} notes • ${data.voiceMemos.length} voice memos • ${data.vaultDocs.length} encrypted IDs\n` +
        `• Active Reminders: ${data.reminders.filter((r) => r.enabled).length}\n\n` +
        (totalMins < 120
          ? 'Mentor tip: Aim for just one extra 25m focus sprint daily — small consistency compounds fast!'
          : 'Solid momentum! Keep protecting your deep-work blocks and review weakest subject first.'),
      action: { label: 'Start Focus Block', target: 'focus' },
    };
  }

  // 5. Stuck / Motivation / Procrastination
  if (q.includes('stuck') || q.includes('lazy') || q.includes('motivat') || q.includes('procrast') || q.includes('panic') || q.includes('stress')) {
    const easiest = data.homework
      .filter((h) => !h.completed)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    return {
      text:
        `Reset your brain in 3 tiny steps:\n\n` +
        `1. Drop perfection — commit to just 15 minutes (Sprint preset).\n` +
        `2. Single target: ${easiest ? `"${easiest.title}"` : 'pick ONE topic page from your toughest subject'}.\n` +
        `3. Phone facedown until the chime rings — then take a guilt-free 5m break.\n\n` +
        `Action creates motivation, not the other way around. Let’s go!`,
      action: { label: 'Launch 15m Sprint', target: 'focus' },
    };
  }

  // 6. Default: Personalized Daily Study Plan!
  const todayClasses = data.subjects
    .flatMap((s) => s.schedule.filter((sl) => sl.day === dow).map((sl) => ({ s, sl })))
    .sort((a, b) => timeToMinutes(a.sl.startTime) - timeToMinutes(b.sl.startTime));
  const topTasks = data.homework
    .filter((h) => !h.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 3);
  const topStudySubs = [...data.subjects]
    .filter((s) => s.dailyStudyTargetMins > 0)
    .sort((a, b) => b.dailyStudyTargetMins - a.dailyStudyTargetMins)
    .slice(0, 3);

  let plan = `Personalized Plan for ${DAY_FULL[dow]} (${todayKey}):\n`;
  if (todayClasses.length > 0) {
    plan += `\n1. Classes / Duties:\n${todayClasses
      .map((c) => `   • ${formatTime12h(c.sl.startTime)}–${formatTime12h(c.sl.endTime)}: ${c.s.code} ${c.s.name}`)
      .join('\n')}\n`;
  }
  if (topTasks.length > 0) {
    plan += `\n2. Must-Finish Tasks (25–45m each):\n${topTasks
      .map((h) => `   • ${h.title} (due ${h.dueDate})`)
      .join('\n')}\n`;
  }
  if (topStudySubs.length > 0) {
    plan += `\n3. Daily Target Study Blocks:\n${topStudySubs
      .map((s) => `   • ${s.code}: ${s.dailyStudyTargetMins} min`)
      .join('\n')}\n`;
  }
  plan += `\n4. Evening Wrap (5 min):\n   • Mark attendance, verify TA biometric reminder & drop tomorrow’s #1 priority.`;
  return { text: plan, action: { label: 'Start Focus Timer', target: 'focus' } };
}

/**
 * Direct Gemini Cloud AI Mentor Agent with REAL function calling (read + execute actions inside ScholarDrive!).
 * Never leaks Vault documents, secrets, or tokens to the cloud.
 * Reports Gemini errors transparently when online with a key; falls back to offline reasoning ONLY when offline or unconfigured.
 */
export async function askMentor({
  data,
  question,
  history = [],
  isOnline,
  geminiApiKey,
  driveConnected = false,
  lastSyncedAt,
  image,
}: {
  data: PersistedData;
  question: string;
  history?: MentorMessage[];
  isOnline: boolean;
  geminiApiKey?: string;
  driveConnected?: boolean;
  lastSyncedAt?: string;
  image?: MentorImageAttachment;
}): Promise<{
  text: string;
  source: 'offline' | 'gemini' | 'error';
  action?: MentorAction;
  executedActions?: ExecutedMentorAction[];
}> {
  const key = (geminiApiKey || '').trim();
  if (!key || !isOnline) {
    if (image) {
      return {
        text: 'Image analysis requires an active internet connection and Gemini API key.',
        source: 'error',
      };
    }
    const res = answerWithOfflineMentor(data, question);
    return { ...res, source: 'offline' };
  }

  const todayKey = toDateKey();
  const curMin = nowMinutes();
  const hh = String(Math.floor(curMin / 60)).padStart(2, '0');
  const mm = String(curMin % 60).padStart(2, '0');

  // Strict privacy boundary: NEVER send vaultDocs, encryptedPayload, docNumberMasked, tokens, or API keys.
  const safeContext = {
    today: todayKey,
    day: DAY_FULL[getDayOfWeek(todayKey)],
    currentTime24h: `${hh}:${mm}`,
    user: {
      name: data.settings.userName,
      institution: data.settings.institutionLabel,
      theme: data.settings.theme,
      defaultFocusMins: data.settings.defaultFocusMins,
      defaultTargetAttendance: data.settings.defaultTargetAttendance,
    },
    driveSync: {
      connected: driveConnected,
      lastSyncedAt: lastSyncedAt || null,
    },
    subjects: data.subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      credits: s.credits,
      instructor: s.instructor,
      room: s.room,
      syllabusNote: s.syllabusNote ? s.syllabusNote.slice(0, 240) : undefined,
      targetAttendance: s.targetAttendance,
      dailyStudyTargetMins: s.dailyStudyTargetMins,
      schedule: s.schedule,
      stats: computeAttendanceStats(data.attendance, s.id, s.targetAttendance),
    })),
    recentAttendance: data.attendance
      .slice(-20)
      .map((a) => ({ id: a.id, subjectId: a.subjectId, date: a.date, status: a.status, note: a.note })),
    voiceMemos: data.voiceMemos.slice(0, 15).map((v) => ({ id: v.id, title: v.title, durationSec: v.durationSec })),
    homework: data.homework
      .slice(0, 30)
      .map((h) => ({
        id: h.id,
        title: h.title,
        dueDate: h.dueDate,
        dueTime: h.dueTime,
        priority: h.priority,
        category: h.category,
        subjectId: h.subjectId,
        completed: h.completed,
      })),
    reminders: data.reminders.slice(0, 25).map((r) => ({
      id: r.id,
      title: r.title,
      time: r.time,
      repeat: r.repeat,
      date: r.date,
      category: r.category,
      enabled: r.enabled,
    })),
    calendarEvents: data.calendarEvents
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 30)
      .map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        endDate: e.endDate,
        startTime: e.startTime,
        type: e.type,
        location: e.location,
      })),
    notes: data.notes.slice(0, 15).map((n) => ({
      id: n.id,
      title: n.title,
      tags: n.tags,
      pinned: n.pinned,
      snippet: n.content.slice(0, 140),
    })),
    counts: {
      voiceMemos: data.voiceMemos.length,
      vaultDocsEncrypted: data.vaultDocs.length,
    },
    recentFocusMins: Math.round(
      data.timerSessions
        .filter((t) => t.mode !== 'break' && new Date(t.completedAt).getTime() >= Date.now() - 7 * 86400000)
        .reduce((a, b) => a + b.durationSec, 0) / 60
    ),
  };

  const systemInstruction =
    `You are ScholarDrive's live AI Academic Mentor Agent inside an iOS/Android app. ` +
    `Reply clearly and concisely in the user's language (English or Hinglish matching how they ask, short bullets, <= 140 words). ` +
    `Formatting rule: use clean plain text and "• " bullets only. Do NOT output markdown headings (###) or heavy **bold** / *asterisk* formatting. ` +
    `Ground every number, attendance %, safe skip (canSkip), mustAttend, date, and task strictly in the live JSON context below. ` +
    `When the user asks you to DO something (add/edit/delete subjects including full syllabusNote & weekly schedule, attendance, homework, reminders, calendar events, notes, voice memos, focus sessions, settings/theme, generate sample data, clear/reset academic data, sync Drive, or open a screen), CALL ALL matching tool(s) immediately in parallel! ` +
    `When creating courses from an image or list, capture EVERY detail: code, name, instructor, credits, room, schedule slots (day + HH:MM), AND put topics/practicals/books/grading/important notes into syllabusNote — plus add any enrolment/exam/registration dates as calendar events! ` +
    `Resolve relative dates like "today", "tomorrow", "friday" into YYYY-MM-DD using today=${todayKey} (${DAY_FULL[getDayOfWeek(todayKey)]}). ` +
    `Never ask for or invent sensitive Vault/Aadhaar/PAN data (encrypted Vault contents stay strictly private). ` +
    `\n\nLIVE_SCHOLARDRIVE_CONTEXT:\n${JSON.stringify(safeContext)}`;

  const recentHistory = history
    .filter((m) => m.id !== 'welcome' && (m.role === 'user' || m.role === 'mentor'))
    .slice(-8)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));

  // Text-only path stays byte-for-byte identical (~1.4s!).
  // Image is attached ONLY on the current turn (never carried into subsequent history turns).
  const userParts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [
    { text: question },
  ];
  if (image?.base64) {
    userParts.push({
      inlineData: {
        mimeType: image.mimeType || 'image/jpeg',
        data: image.base64,
      },
    });
  }

  const contents = [
    ...recentHistory,
    { role: 'user', parts: userParts },
  ];

  const configuredModel = (process.env.EXPO_PUBLIC_GEMINI_MODEL || '').trim();
  // Benchmark-verified fastest Gemini models with function calling first (~1.4s vs ~16s!).
  const modelsToTry = Array.from(
    new Set(
      [
        configuredModel && configuredModel !== 'gemini-3.5-flash' ? configuredModel : '',
        'gemini-flash-lite-latest',
        'gemini-3-flash-preview',
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash',
      ].filter(Boolean)
    )
  );

  const timeoutMs = image?.base64 ? 25_000 : 12_000;
  let lastErr = '';
  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            tools: [{ functionDeclarations: MENTOR_TOOL_DECLARATIONS }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
          }),
        }
      );

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        lastErr = `Gemini API (${res.status}) on ${model}: ${body.slice(0, 140)}`;
        // Only try next model on 404/400 model errors or 429/503 transient errors
        if (res.status === 401 || res.status === 403) break;
        continue;
      }

      const json = (await res.json()) as {
        candidates?: {
          content?: {
            parts?: {
              text?: string;
              functionCall?: { name: string; args?: Record<string, unknown> };
            }[];
          };
        }[];
      };

      const parts = json.candidates?.[0]?.content?.parts || [];
      const toolCalls: MentorToolCall[] = parts
        .filter((p) => Boolean(p.functionCall?.name))
        .map((p) => ({
          name: p.functionCall!.name,
          args: p.functionCall!.args || {},
        }));
      const textReply = parts
        .map((p) => p.text || '')
        .join('\n')
        .trim();

      if (toolCalls.length > 0) {
        const { results, navigateTarget } = await executeMentorToolCalls(toolCalls);
        const summaryLines = results.map((r) => `${r.ok ? 'Done:' : 'Failed:'} ${r.summary}`).join('\n');
        const finalText = textReply ? `${textReply}\n\n${summaryLines}` : summaryLines;
        return {
          text: finalText,
          source: 'gemini',
          executedActions: results,
          action: navigateTarget
            ? {
                label: `Open ${navigateTarget.charAt(0).toUpperCase() + navigateTarget.slice(1)}`,
                target: navigateTarget as MentorAction['target'],
              }
            : undefined,
        };
      }

      if (textReply) {
        return { text: textReply, source: 'gemini' };
      }

      lastErr = `Empty response from ${model}`;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastErr = `Request timed out on ${model}`;
      } else {
        lastErr = err instanceof Error ? err.message : 'Network error calling Gemini';
      }
      continue;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    text: `Could not reach Gemini right now: ${lastErr || 'Please try again in a second.'}`,
    source: 'error',
  };
}
