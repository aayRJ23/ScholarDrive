export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export interface ScheduleSlot {
  id: string;
  day: DayOfWeek;
  startTime: string; // "HH:MM" 24h
  endTime: string; // "HH:MM" 24h
  room?: string;
  kind: 'lecture' | 'lab' | 'tutorial' | 'ta_duty' | 'other';
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  instructor: string;
  credits: number;
  color: string;
  targetAttendance: number; // e.g. 75
  room?: string;
  syllabusNote?: string;
  dailyStudyTargetMins: number;
  schedule: ScheduleSlot[];
  driveFolderId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'cancelled';

export interface AttendanceRecord {
  id: string;
  subjectId: string;
  date: string; // "YYYY-MM-DD"
  slotId?: string;
  status: AttendanceStatus;
  note?: string; // What was taught / class summary note!
  isExtra?: boolean; // true for extra / makeup classes outside normal timetable
  startTime?: string; // Optional "HH:MM"
  updatedAt: string;
}

export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface Homework {
  id: string;
  subjectId?: string; // optional for general tasks
  title: string;
  description?: string;
  dueDate: string; // "YYYY-MM-DD"
  dueTime?: string; // "HH:MM"
  priority: Priority;
  category: 'homework' | 'assignment' | 'project' | 'reading' | 'exam_prep' | 'general';
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ReminderRepeat = 'none' | 'daily' | 'weekdays' | 'weekly';

export type AlarmSoundId = 'calm_chime' | 'bell_zen' | 'urgent_alarm' | 'soft_ping';

export interface Reminder {
  id: string;
  title: string;
  note?: string;
  category: 'exam' | 'homework' | 'biometric' | 'ta_duty' | 'routine' | 'revision' | 'urgent' | 'custom';
  subjectId?: string;
  date?: string; // "YYYY-MM-DD" for one-time
  time: string; // "HH:MM"
  repeat: ReminderRepeat;
  weekday?: DayOfWeek; // for weekly
  sound: AlarmSoundId;
  enabled: boolean;
  completedDates?: string[]; // YYYY-MM-DD for recurring check-offs
  notificationId?: string;
  notificationIds?: string[]; // Multiple trigger IDs (e.g. Mon-Fri weekday schedules)
  createdAt: string;
  updatedAt: string;
}

export type CalendarEventType =
  | 'academic'
  | 'holiday'
  | 'exam'
  | 'quiz'
  | 'deadline'
  | 'ta_duty'
  | 'personal'
  | 'other';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // "YYYY-MM-DD"
  endDate?: string; // optional multi-day
  startTime?: string; // "HH:MM"
  endTime?: string; // "HH:MM"
  type: CalendarEventType;
  subjectId?: string;
  location?: string;
  description?: string;
  color?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  localUri?: string;
  driveFileId?: string;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  subjectId?: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  attachments: AttachmentMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface VoiceBookmark {
  id: string;
  timeSec: number;
  label: string;
}

export interface VoiceMemo {
  id: string;
  subjectId?: string;
  title: string;
  durationSec: number;
  localUri?: string;
  driveFileId?: string;
  mimeType: string;
  bookmarks: VoiceBookmark[];
  transcript?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultDoc {
  id: string;
  title: string; // stored locally (encrypted on Drive payload)
  docType: 'id_card' | 'aadhaar' | 'pan' | 'marksheet' | 'bank' | 'certificate' | 'ticket' | 'other';
  docNumberMasked?: string; // e.g. "XXXX-XXXX-4821"
  notes?: string;
  encryptedPayload?: string; // AES-256 encrypted JSON (text/file metadata)
  localUri?: string;
  driveFileId?: string;
  isEncryptedOnDrive: boolean;
  expiryDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimerSession {
  id: string;
  subjectId?: string;
  label: string;
  mode: 'focus' | 'pomodoro' | 'break' | 'countdown' | 'stopwatch';
  durationSec: number;
  completedAt: string;
}

export interface GoogleAccountInfo {
  email: string;
  name: string;
  picture?: string;
  accessToken: string;
  expiresAt?: number;
  rootFolderId?: string;
  syncFileId?: string;
  driveConnected?: boolean; // Separate step: Google Login vs Drive Sync!
  hasDriveScope?: boolean; // True only when current accessToken actually includes drive.file scope
}

export type SyncStatus = 'offline' | 'local_only' | 'syncing' | 'synced' | 'error';

export interface SavedDriveLink {
  clientId: string;
  rootFolderId?: string;
  syncFileId?: string;
  lastSyncedAt?: string;
}

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt?: string;
  lastError?: string;
  pendingChanges: number;
  isOnline: boolean;
  authCompleted?: boolean; // Persists forever once user logs in or continues offline
  redirectUriOverride?: string; // Default: https://auth.expo.io/@aayushraj23/scholardrive
  googleClientIdIos?: string;
  googleClientIdWeb?: string;
  googleClientIdAndroid?: string;
  savedDriveLinks?: Record<string, SavedDriveLink>; // Remembers Drive link per Google email across logouts!
  account?: GoogleAccountInfo;
}

export type ThemeId =
  | 'system'
  | 'light'
  | 'dark'
  | 'skyscanner'
  | 'netflix'
  | 'vande_bharat'
  | 'vande_bharat_light'
  | 'emerald'
  | 'royal';

export interface AppSettings {
  userName: string;
  institutionLabel: string; // Generalized (editable: e.g. "IIT Guwahati • MTech CSE" or anything!)
  theme: ThemeId;
  defaultAlarmSound: AlarmSoundId;
  defaultFocusMins: number;
  defaultBreakMins: number;
  defaultTargetAttendance: number;
  mentorEnabled: boolean;
  geminiApiKey?: string; // Optional user-owned Gemini key (BYOK) for live AI Mentor chat
  vaultPinHash?: string; // SHA-256 hash stored securely
  vaultUseBiometrics: boolean;
}

export interface PersistedData {
  schemaVersion: number;
  updatedAt: string;
  settings: AppSettings;
  settingsUpdatedAt?: Record<string, string>; // Field-level timestamps for conflict-free multi-device merge
  ownerDriveLink?: SavedDriveLink; // Non-secret Drive link metadata persisted in user's own Drive JSON
  subjects: Subject[];
  attendance: AttendanceRecord[];
  homework: Homework[];
  reminders: Reminder[];
  calendarEvents: CalendarEvent[];
  notes: NoteItem[];
  voiceMemos: VoiceMemo[];
  vaultDocs: VaultDoc[];
  timerSessions: TimerSession[];
  deletedIds?: Record<string, string>; // Tombstones: itemId -> deletedAt ISO (prevents deleted items returning on Drive sync!)
}

export interface SeedAcademicBundle {
  meta?: {
    title?: string;
    institution?: string;
    term?: string;
    updatedAt?: string;
  };
  subjects?: Subject[];
  calendarEvents?: CalendarEvent[];
  reminders?: Reminder[];
  homework?: Homework[];
}

export type TabKey = 'today' | 'subjects' | 'calendar' | 'focus' | 'vault' | 'settings';
