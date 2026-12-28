import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AttendanceRecord, PersistedData, Subject } from '../src/types/models';
import { computeAttendanceStats } from '../src/utils/attendance';
import { addDays, daysBetween, isValidDateKey, isValidTime, timeToMinutes } from '../src/utils/date';
import {
  getDriveLinkForEmail,
  mergeDriveLinkRegistries,
  removeDriveLinkForEmail,
  upsertDriveLinkForEmail,
} from '../src/utils/driveLinks';
import { mergePersistedData } from '../src/utils/merge';
import { parseQuickInput } from '../src/utils/smartParse';

function makePersisted(overrides: Partial<PersistedData> = {}): PersistedData {
  return {
    schemaVersion: 4,
    updatedAt: '2026-12-20T10:00:00.000Z',
    settings: {
      userName: 'Scholar',
      institutionLabel: 'Academic OS',
      theme: 'system',
      defaultAlarmSound: 'calm_chime',
      defaultFocusMins: 25,
      defaultBreakMins: 5,
      defaultTargetAttendance: 75,
      mentorEnabled: true,
      vaultUseBiometrics: true,
    },
    subjects: [],
    attendance: [],
    homework: [],
    reminders: [],
    calendarEvents: [],
    notes: [],
    voiceMemos: [],
    vaultDocs: [],
    timerSessions: [],
    deletedIds: {},
    ...overrides,
  };
}

describe('computeAttendanceStats', () => {
  it('handles empty attendance gracefully', () => {
    const stats = computeAttendanceStats([], 's1', 75);
    assert.equal(stats.totalHeld, 0);
    assert.equal(stats.status, 'none');
    assert.equal(stats.canSkip, 0);
    assert.equal(stats.mustAttend, 0);
  });

  it('computes non-zero canSkip when safely above target', () => {
    const records: AttendanceRecord[] = Array.from({ length: 10 }, (_, i) => ({
      id: `a${i}`,
      subjectId: 's1',
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      status: i < 9 ? 'present' : 'absent',
      updatedAt: '2026-12-10T10:00:00.000Z',
    }));
    // 9 / 10 = 90%, target = 75% => can skip floor(9/0.75 - 10) = 2 classes!
    const stats = computeAttendanceStats(records, 's1', 75);
    assert.equal(stats.percentage, 90);
    assert.equal(stats.status, 'safe');
    assert.equal(stats.canSkip, 2);
    assert.match(stats.message, /skip up to 2 classes/i);
  });

  it('computes mustAttend when below target and ignores cancelled classes', () => {
    const records: AttendanceRecord[] = [
      { id: '1', subjectId: 's1', date: '2026-12-01', status: 'present', updatedAt: '2026-12-01T00:00:00Z' },
      { id: '2', subjectId: 's1', date: '2026-12-02', status: 'absent', updatedAt: '2026-12-02T00:00:00Z' },
      { id: '3', subjectId: 's1', date: '2026-12-03', status: 'absent', updatedAt: '2026-12-03T00:00:00Z' },
      { id: '4', subjectId: 's1', date: '2026-12-04', status: 'cancelled', updatedAt: '2026-12-04T00:00:00Z' },
    ];
    // 1 / 3 = 33.3%, target = 75% => must attend ceil((2.25 - 1)/0.25) = 5 classes
    const stats = computeAttendanceStats(records, 's1', 75);
    assert.equal(stats.totalHeld, 3);
    assert.equal(stats.cancelled, 1);
    assert.equal(stats.status, 'danger');
    assert.equal(stats.canSkip, 0);
    assert.equal(stats.mustAttend, 5);
  });

  it('handles 100% target safely without division by zero', () => {
    const records: AttendanceRecord[] = [
      { id: '1', subjectId: 's1', date: '2026-12-01', status: 'absent', updatedAt: '2026-12-01T00:00:00Z' },
    ];
    const stats = computeAttendanceStats(records, 's1', 100);
    assert.equal(stats.mustAttend, 999);
    assert.equal(stats.status, 'danger');
  });
});

describe('date utils', () => {
  it('validates real calendar dates and rejects invalid ones', () => {
    assert.equal(isValidDateKey('2026-12-28'), true);
    assert.equal(isValidDateKey('2026-02-29'), false);
    assert.equal(isValidDateKey('2024-02-29'), true);
    assert.equal(isValidDateKey('2026-13-01'), false);
  });

  it('validates 24h times and converts minutes accurately', () => {
    assert.equal(isValidTime('09:30'), true);
    assert.equal(isValidTime('23:59'), true);
    assert.equal(isValidTime('24:00'), false);
    assert.equal(timeToMinutes('14:45'), 885);
  });

  it('adds days and calculates day differences correctly', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(daysBetween('2026-12-28', '2027-01-02'), 5);
  });
});

describe('per-account Drive link isolation (A -> B -> A)', () => {
  it('remembers Account A link across logout, keeps Account B blank, and unlinks only target email', () => {
    let registry = upsertDriveLinkForEmail({}, 'Alice@Gmail.com', {
      clientId: 'alice-client.apps.googleusercontent.com',
      rootFolderId: 'folder-a',
      syncFileId: 'file-a',
      lastSyncedAt: '2026-12-28T10:00:00Z',
    });

    // Account B sees completely blank (undefined)
    assert.equal(getDriveLinkForEmail(registry, 'bob@gmail.com'), undefined);

    // Returning to Account A (case-insensitive) remembers Client ID & Drive file IDs!
    const aliceLink = getDriveLinkForEmail(registry, 'alice@gmail.com');
    assert.ok(aliceLink);
    assert.equal(aliceLink?.clientId, 'alice-client.apps.googleusercontent.com');
    assert.equal(aliceLink?.rootFolderId, 'folder-a');
    assert.equal(aliceLink?.syncFileId, 'file-a');

    // Account B connects its own separate Drive Client ID
    registry = upsertDriveLinkForEmail(registry, 'bob@gmail.com', {
      clientId: 'bob-client.apps.googleusercontent.com',
      rootFolderId: 'folder-b',
      syncFileId: 'file-b',
    });
    assert.equal(getDriveLinkForEmail(registry, 'alice@gmail.com')?.clientId, 'alice-client.apps.googleusercontent.com');
    assert.equal(getDriveLinkForEmail(registry, 'bob@gmail.com')?.clientId, 'bob-client.apps.googleusercontent.com');

    // Unlinking Account A removes ONLY Account A
    registry = removeDriveLinkForEmail(registry, 'alice@gmail.com');
    assert.equal(getDriveLinkForEmail(registry, 'alice@gmail.com'), undefined);
    assert.equal(getDriveLinkForEmail(registry, 'bob@gmail.com')?.clientId, 'bob-client.apps.googleusercontent.com');
  });

  it('never overwrites a saved non-empty clientId with an empty string during merge', () => {
    const merged = mergeDriveLinkRegistries(
      {
        'Alice@gmail.com': {
          clientId: 'alice-real.apps.googleusercontent.com',
          rootFolderId: 'folder-a',
        },
      },
      {
        'alice@gmail.com': {
          clientId: '',
          syncFileId: 'file-a',
        },
      }
    );
    assert.equal(merged['alice@gmail.com']?.clientId, 'alice-real.apps.googleusercontent.com');
    assert.equal(merged['alice@gmail.com']?.rootFolderId, 'folder-a');
    assert.equal(merged['alice@gmail.com']?.syncFileId, 'file-a');
  });
});

describe('mergePersistedData', () => {
  it('prevents deleted items from resurrecting using tombstones', () => {
    const nowIso = new Date().toISOString();
    const olderIso = new Date(Date.now() - 60_000).toISOString();

    const remote = makePersisted({
      homework: [
        {
          id: 'hw-1',
          title: 'Old Task',
          dueDate: '2026-12-30',
          priority: 'medium',
          category: 'homework',
          completed: false,
          createdAt: olderIso,
          updatedAt: olderIso,
        },
      ],
    });
    const local = makePersisted({
      homework: [],
      deletedIds: { 'hw-1': nowIso },
    });

    const { merged } = mergePersistedData(local, remote);
    assert.equal(merged.homework.length, 0);
    assert.equal(merged.deletedIds?.['hw-1'], nowIso);
  });

  it('merges settings field-by-field without clobbering unrelated device changes', () => {
    const local = makePersisted({
      updatedAt: '2026-12-28T10:00:00.000Z',
      settings: {
        ...makePersisted().settings,
        theme: 'dark',
        defaultAlarmSound: 'calm_chime',
      },
      settingsUpdatedAt: {
        theme: '2026-12-28T12:00:00.000Z',
        defaultAlarmSound: '2026-12-28T09:00:00.000Z',
      },
    });
    const remote = makePersisted({
      updatedAt: '2026-12-28T11:00:00.000Z',
      settings: {
        ...makePersisted().settings,
        theme: 'light',
        defaultAlarmSound: 'urgent_alarm',
      },
      settingsUpdatedAt: {
        theme: '2026-12-28T09:30:00.000Z',
        defaultAlarmSound: '2026-12-28T11:30:00.000Z',
      },
    });

    const { merged } = mergePersistedData(local, remote);
    assert.equal(merged.settings.theme, 'dark');
    assert.equal(merged.settings.defaultAlarmSound, 'urgent_alarm');
  });

  it('preserves ownerDriveLink across sync merges', () => {
    const local = makePersisted({ updatedAt: '2026-12-28T10:00:00.000Z' });
    const remote = makePersisted({
      updatedAt: '2026-12-28T11:00:00.000Z',
      ownerDriveLink: {
        clientId: 'owner.apps.googleusercontent.com',
        rootFolderId: 'root-1',
        syncFileId: 'sync-1',
        lastSyncedAt: '2026-12-28T11:00:00.000Z',
      },
    });
    const { merged } = mergePersistedData(local, remote);
    assert.equal(merged.ownerDriveLink?.clientId, 'owner.apps.googleusercontent.com');
    assert.equal(merged.ownerDriveLink?.syncFileId, 'sync-1');
  });
});

describe('parseQuickInput', () => {
  const subjects: Subject[] = [
    {
      id: 'sub-ml',
      code: 'ML',
      name: 'Machine Learning',
      instructor: 'Prof X',
      credits: 4,
      color: '#3B82F6',
      targetAttendance: 75,
      dailyStudyTargetMins: 60,
      schedule: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];

  it('extracts mode, priority, time, and matching subject from one line', () => {
    const res = parseQuickInput('ML assignment 5pm urgent', subjects);
    assert.equal(res.mode, 'hw');
    assert.equal(res.priority, 'urgent');
    assert.equal(res.time, '17:00');
    assert.equal(res.subjectId, 'sub-ml');
    assert.equal(res.hasMatches, true);
  });

  it('detects note prefix cleanly', () => {
    const res = parseQuickInput('Note: Network flow min-cut theorem', subjects);
    assert.equal(res.mode, 'note');
    assert.match(res.title, /Network flow/i);
  });
});
