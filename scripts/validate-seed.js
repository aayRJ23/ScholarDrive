/**
 * Validates any Academic Calendar / Holidays / Timetable JSON bundle
 * before importing into ScholarDrive.
 *
 * Usage: node scripts/validate-seed.js data/seed_academic.json
 */
const fs = require('fs');
const path = require('path');

const filePath = process.argv[2] || path.join(__dirname, '..', 'data', 'seed_academic.json');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function main() {
  if (!fs.existsSync(filePath)) {
    console.error('File not found:', filePath);
    process.exit(1);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  const errors = [];

  if (data.calendarEvents) {
    if (!Array.isArray(data.calendarEvents)) errors.push('calendarEvents must be an array');
    else {
      data.calendarEvents.forEach((ev, i) => {
        if (!ev.title) errors.push(`calendarEvents[${i}].title missing`);
        if (!DATE_RE.test(ev.date || '')) errors.push(`calendarEvents[${i}].date invalid (YYYY-MM-DD)`);
        if (ev.endDate && !DATE_RE.test(ev.endDate)) errors.push(`calendarEvents[${i}].endDate invalid`);
        if (ev.startTime && !TIME_RE.test(ev.startTime)) errors.push(`calendarEvents[${i}].startTime invalid`);
      });
    }
  }

  if (data.reminders) {
    if (!Array.isArray(data.reminders)) errors.push('reminders must be an array');
    else {
      data.reminders.forEach((r, i) => {
        if (!r.title) errors.push(`reminders[${i}].title missing`);
        if (!TIME_RE.test(r.time || '')) errors.push(`reminders[${i}].time invalid (HH:MM)`);
      });
    }
  }

  if (data.subjects) {
    if (!Array.isArray(data.subjects)) errors.push('subjects must be an array');
    else {
      data.subjects.forEach((s, i) => {
        if (!s.code || !s.name) errors.push(`subjects[${i}] needs code and name`);
      });
    }
  }

  if (errors.length > 0) {
    console.error('VALIDATION FAILED:');
    errors.forEach((e) => console.error(' -', e));
    process.exit(1);
  }

  console.log('VALIDATION PASSED:', filePath);
  console.log(
    `  subjects=${(data.subjects || []).length}, calendarEvents=${(data.calendarEvents || []).length}, reminders=${(data.reminders || []).length}, homework=${(data.homework || []).length}`
  );
}

main();
