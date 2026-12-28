import { PersistedData } from '../types/models';

export const CURRENT_SCHEMA_VERSION = 4;

/**
 * 100% empty scratch state — ZERO template, ZERO dummy data, ZERO cached users.
 * App fetches live data directly from Google Drive once linked.
 */
export function buildDefaultData(): PersistedData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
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
  };
}
