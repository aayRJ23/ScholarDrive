import { Priority, Subject } from '../types/models';
import { toDateKey } from './date';

export interface SmartParseResult {
  mode: 'hw' | 'note' | 'reminder' | 'event';
  title: string;
  date: string;
  time?: string;
  priority: Priority;
  subjectId?: string;
  hasMatches: boolean;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function nextWeekdayDate(targetDay: number, forceNextWeek: boolean): string {
  const now = new Date();
  let diff = (targetDay - now.getDay() + 7) % 7;
  if (diff === 0 || forceNextWeek) diff += 7;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return formatDateLocal(d);
}

/**
 * Zero-network NLP-lite parser for 1-line Quick Capture.
 * Examples:
 * - "ML assignment friday 5pm urgent"
 * - "Algo exam 15 jan 9:30am high"
 * - "TA biometric tomorrow 9:15am"
 * - "Note: Network flow min-cut idea"
 */
export function parseQuickInput(rawInput: string, subjects: Subject[]): SmartParseResult {
  const original = rawInput.trim();
  let working = original;
  let hasMatches = false;

  // 1. Detect Mode
  let mode: SmartParseResult['mode'] = 'hw';
  if (/^(note|memo)\s*:/i.test(working)) {
    mode = 'note';
    working = working.replace(/^(note|memo)\s*:/i, '').trim();
    hasMatches = true;
  } else if (/\b(remind|reminder|alarm|biometric|check[- ]?in|wake|call)\b/i.test(working)) {
    mode = 'reminder';
    hasMatches = true;
  } else if (/\b(exam|midsem|endsem|quiz|viva|holiday|seminar|meeting|conference|event)\b/i.test(working)) {
    mode = 'event';
    hasMatches = true;
  } else if (/\b(homework|hw|assignment|sheet|lab|project|report|reading|submit|deadline|due)\b/i.test(working)) {
    mode = 'hw';
    hasMatches = true;
  }

  // 2. Priority
  let priority: Priority = 'medium';
  const priMatch = working.match(/\b(urgent|asap|critical|p0|high|important|low)\b/i);
  if (priMatch) {
    const word = priMatch[1].toLowerCase();
    if (word === 'urgent' || word === 'asap' || word === 'critical' || word === 'p0') priority = 'urgent';
    else if (word === 'high' || word === 'important') priority = 'high';
    else if (word === 'low') priority = 'low';
    working = working.replace(priMatch[0], ' ');
    hasMatches = true;
  }

  // 3. Time ("9:30am", "5pm", "14:00", "noon", "midnight", "eod")
  let time: string | undefined;
  const kwTime = working.match(/\b(noon|midnight|eod|morning|evening|night)\b/i);
  const ampmMatch = working.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  const h24Match = !ampmMatch ? working.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/) : null;

  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2] || '0', 10);
    const mer = ampmMatch[3].toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      time = `${pad2(h)}:${pad2(m)}`;
      working = working.replace(ampmMatch[0], ' ');
      hasMatches = true;
    }
  } else if (h24Match) {
    time = `${pad2(parseInt(h24Match[1], 10))}:${h24Match[2]}`;
    working = working.replace(h24Match[0], ' ');
    hasMatches = true;
  } else if (kwTime) {
    const w = kwTime[1].toLowerCase();
    time =
      w === 'noon' ? '12:00'
        : w === 'midnight' || w === 'eod' ? '23:59'
          : w === 'morning' ? '09:00'
            : w === 'evening' ? '18:00'
              : '21:00';
    working = working.replace(kwTime[0], ' ');
    hasMatches = true;
  }

  // 4. Date ("2027-01-15", "today", "tomorrow", "tmr", "next friday", "fri", "15 jan", "jan 15")
  let date = toDateKey();
  const isoMatch = working.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const relMatch = working.match(/\b(today|tod|tomorrow|tmrw|tmr|day after tomorrow)\b/i);
  const nextWdMatch = working.match(/\b(next\s+)?(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|sun)\b/i);
  const dayMonMatch = working.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+(\d{4}))?\b/i);
  const monDayMatch = !dayMonMatch
    ? working.match(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i)
    : null;

  if (isoMatch) {
    date = isoMatch[1];
    working = working.replace(isoMatch[0], ' ');
    hasMatches = true;
  } else if (relMatch) {
    const w = relMatch[1].toLowerCase();
    const offset = w.startsWith('day after') ? 2 : w.startsWith('tmr') || w.startsWith('tom') ? 1 : 0;
    const d = new Date();
    d.setDate(d.getDate() + offset);
    date = formatDateLocal(d);
    working = working.replace(relMatch[0], ' ');
    hasMatches = true;
  } else if (dayMonMatch) {
    const day = parseInt(dayMonMatch[1], 10);
    const mon = MONTHS[dayMonMatch[2].toLowerCase()];
    const now = new Date();
    let yr = dayMonMatch[3] ? parseInt(dayMonMatch[3], 10) : now.getFullYear();
    const candidate = new Date(yr, mon, day);
    if (!dayMonMatch[3] && candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      yr += 1;
    }
    date = formatDateLocal(new Date(yr, mon, day));
    working = working.replace(dayMonMatch[0], ' ');
    hasMatches = true;
  } else if (monDayMatch) {
    const mon = MONTHS[monDayMatch[1].toLowerCase()];
    const day = parseInt(monDayMatch[2], 10);
    const now = new Date();
    let yr = monDayMatch[3] ? parseInt(monDayMatch[3], 10) : now.getFullYear();
    const candidate = new Date(yr, mon, day);
    if (!monDayMatch[3] && candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      yr += 1;
    }
    date = formatDateLocal(new Date(yr, mon, day));
    working = working.replace(monDayMatch[0], ' ');
    hasMatches = true;
  } else if (nextWdMatch) {
    const wd = WEEKDAYS[nextWdMatch[2].toLowerCase()];
    date = nextWeekdayDate(wd, Boolean(nextWdMatch[1]));
    working = working.replace(nextWdMatch[0], ' ');
    hasMatches = true;
  }

  // 5. Subject match (code first, then name tokens)
  let subjectId: string | undefined;
  const lowerOrig = original.toLowerCase();
  for (const s of subjects) {
    const code = s.code.trim().toLowerCase();
    if (code && new RegExp(`\\b${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerOrig)) {
      subjectId = s.id;
      hasMatches = true;
      break;
    }
  }
  if (!subjectId) {
    for (const s of subjects) {
      const words = s.name.split(/\s+/).filter((w) => w.length >= 4);
      if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerOrig))) {
        subjectId = s.id;
        hasMatches = true;
        break;
      }
    }
  }

  // Clean dangling prepositions/spaces while keeping a crisp title
  const cleanTitle = working
    .replace(/\b(at|on|by|due)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,-]+|[\s,-]+$/g, '')
    .trim();

  return {
    mode,
    title: cleanTitle || original,
    date,
    time,
    priority,
    subjectId,
    hasMatches,
  };
}
