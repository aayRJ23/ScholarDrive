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

export interface MentorAction {
  label: string;
  target: 'focus' | 'subjects' | 'calendar' | 'vault' | 'settings' | 'capture';
}

export interface MentorInsight {
  headline: string;
  body: string;
  tone: 'info' | 'warning' | 'success' | 'urgent';
  chips: string[];
  action?: MentorAction;
}

export interface MentorMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  source: 'offline' | 'gemini';
  action?: MentorAction;
  createdAt: string;
}

export const MENTOR_QUICK_PROMPTS = [
  'Build my study plan for today',
  'Which classes can I safely skip?',
  'Check upcoming exams & deadlines',
  'Summarize my pending homework',
  'Give me my weekly progress report',
  'I feel stuck — help me start fast',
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

  // 1. Attendance / Skip Calculator
  if (q.includes('skip') || q.includes('attend') || q.includes('bunk') || q.includes('75')) {
    const graded = data.subjects.filter((s) => s.credits > 0);
    if (graded.length === 0) {
      return {
        text: 'No credit courses added yet! Add your subjects in the Subjects tab and log Present/Absent — I’ll calculate exact safe skips & danger thresholds automatically.',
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
 * Optional BYOK Gemini API call grounded strictly with the user's live ScholarDrive context.
 * Falls back cleanly to the offline reasoning engine if no API key or offline.
 */
export async function askMentor({
  data,
  question,
  isOnline,
  geminiApiKey,
}: {
  data: PersistedData;
  question: string;
  isOnline: boolean;
  geminiApiKey?: string;
}): Promise<{ text: string; source: 'offline' | 'gemini'; action?: MentorAction }> {
  const key = (geminiApiKey || '').trim();
  if (!key || !isOnline) {
    const res = answerWithOfflineMentor(data, question);
    return { ...res, source: 'offline' };
  }

  try {
    const todayKey = toDateKey();
    const compactContext = {
      today: todayKey,
      day: DAY_FULL[getDayOfWeek(todayKey)],
      subjects: data.subjects.map((s) => ({
        code: s.code,
        name: s.name,
        targetAtt: s.targetAttendance,
        dailyTargetMins: s.dailyStudyTargetMins,
        stats: computeAttendanceStats(data.attendance, s.id, s.targetAttendance),
      })),
      pendingHomework: data.homework
        .filter((h) => !h.completed)
        .slice(0, 12)
        .map((h) => ({ title: h.title, dueDate: h.dueDate, priority: h.priority })),
      upcomingEvents: data.calendarEvents
        .filter((e) => e.date >= todayKey)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 10)
        .map((e) => ({ title: e.title, date: e.date, type: e.type })),
      recentFocusMins: Math.round(
        data.timerSessions
          .filter((t) => t.mode !== 'break')
          .slice(0, 20)
          .reduce((a, b) => a + b.durationSec, 0) / 60
      ),
    };

    const prompt =
      `You are ScholarDrive's concise, practical, encouraging AI Academic Mentor inside a mobile app. ` +
      `Answer in clear, crisp English/Hinglish matching the user's language (short bullets, max 160 words). ` +
      `Ground every number strictly in this live user data:\n${JSON.stringify(compactContext)}\n\n` +
      `User question: ${question}`;

    const configuredModel = (process.env.EXPO_PUBLIC_GEMINI_MODEL || '').trim();
    const modelsToTry = Array.from(
      new Set([configuredModel, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean))
    );

    let reply: string | undefined;
    for (const model of modelsToTry) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
            }),
          }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const candidate = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (candidate) {
          reply = candidate;
          break;
        }
      } catch {
        continue;
      }
    }
    if (!reply) throw new Error('Empty AI reply');
    return { text: reply, source: 'gemini' };
  } catch {
    const fallback = answerWithOfflineMentor(data, question);
    return { ...fallback, source: 'offline' };
  }
}
