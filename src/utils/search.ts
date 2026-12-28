import { PersistedData, TabKey } from '../types/models';

export interface SearchResult {
  id: string;
  kind: 'subject' | 'homework' | 'note' | 'reminder' | 'calendar' | 'voice' | 'vault' | 'class_log';
  title: string;
  subtitle: string;
  targetTab: TabKey;
  badge: string;
}

export function runGlobalSearch(data: PersistedData, rawQuery: string): SearchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const results: SearchResult[] = [];
  const subName = (id?: string) => {
    const s = data.subjects.find((x) => x.id === id);
    return s ? `${s.code}` : '';
  };

  for (const s of data.subjects) {
    const hay = `${s.code} ${s.name} ${s.instructor} ${s.room || ''} ${s.syllabusNote || ''}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: s.id,
        kind: 'subject',
        title: `${s.code} — ${s.name}`,
        subtitle: `${s.instructor || 'Instructor'} • ${s.credits} credits`,
        targetTab: 'subjects',
        badge: 'Subject',
      });
    }
  }

  for (const h of data.homework) {
    const hay = `${h.title} ${h.description || ''} ${h.category} ${subName(h.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: h.id,
        kind: 'homework',
        title: h.title,
        subtitle: `${subName(h.subjectId) || 'General'} • Due ${h.dueDate}${h.completed ? ' (Done)' : ''}`,
        targetTab: 'today',
        badge: 'HW/Task',
      });
    }
  }

  for (const n of data.notes) {
    const hay = `${n.title} ${n.content} ${n.tags.join(' ')} ${n.attachments.map((a) => a.name).join(' ')} ${subName(n.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: n.id,
        kind: 'note',
        title: n.title,
        subtitle: `${subName(n.subjectId) || 'General'} • ${n.content.slice(0, 55).replace(/\n/g, ' ')}`,
        targetTab: 'vault',
        badge: 'Note',
      });
    }
  }

  for (const r of data.reminders) {
    const hay = `${r.title} ${r.note || ''} ${r.category} ${subName(r.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: r.id,
        kind: 'reminder',
        title: r.title,
        subtitle: `${r.time} • ${r.repeat === 'none' ? r.date || 'One-time' : r.repeat}`,
        targetTab: 'focus',
        badge: 'Reminder',
      });
    }
  }

  for (const e of data.calendarEvents) {
    const hay = `${e.title} ${e.description || ''} ${e.type} ${e.location || ''} ${e.date} ${subName(e.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: e.id,
        kind: 'calendar',
        title: e.title,
        subtitle: `${e.date}${e.startTime ? ` • ${e.startTime}` : ''} • ${e.type}`,
        targetTab: 'calendar',
        badge: e.type === 'holiday' ? 'Holiday' : 'Event',
      });
    }
  }

  for (const v of data.voiceMemos) {
    const hay = `${v.title} ${v.transcript || ''} ${v.bookmarks.map((b) => b.label).join(' ')} ${subName(v.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: v.id,
        kind: 'voice',
        title: v.title,
        subtitle: `${subName(v.subjectId) || 'Voice Memo'} • ${v.bookmarks.length} bookmarks`,
        targetTab: 'vault',
        badge: 'Voice',
      });
    }
  }

  for (const d of data.vaultDocs) {
    const hay = `${d.title} ${d.docType} ${d.notes || ''} ${d.docNumberMasked || ''}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: d.id,
        kind: 'vault',
        title: d.title,
        subtitle: `Encrypted Vault • ${d.docType.toUpperCase()}`,
        targetTab: 'vault',
        badge: 'Vault',
      });
    }
  }

  for (const a of data.attendance) {
    if (!a.note) continue;
    const hay = `${a.note} ${a.date} ${a.isExtra ? 'extra class' : ''} ${subName(a.subjectId)}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: a.id,
        kind: 'class_log',
        title: `${subName(a.subjectId) || 'Class'} • ${a.date}${a.isExtra ? ' (Extra)' : ''}`,
        subtitle: a.note.slice(0, 60).replace(/\n/g, ' '),
        targetTab: 'subjects',
        badge: 'Class Log',
      });
    }
  }

  return results.slice(0, 40);
}
