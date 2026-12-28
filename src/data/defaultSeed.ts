import { PersistedData } from '../types/models';

export const CURRENT_SCHEMA_VERSION = 3;

/**
 * Clean empty starter state — ZERO dummy subjects, ZERO fake events, ZERO fake users.
 * Everything you add saves locally first (offline-safe!) and syncs directly to YOUR Google Drive.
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
  };
}
