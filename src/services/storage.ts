import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildDefaultData, CURRENT_SCHEMA_VERSION } from '../data/defaultSeed';
import { PersistedData, SyncState } from '../types/models';
import { safeJsonParse } from '../utils/id';

// Schema v4 keys — wipes ALL prior v1/v2/v3 data, cached users & old Drive links for a 100% clean scratch start!
const DATA_KEY = '@scholardrive/data_v4';
const BACKUP_KEY = '@scholardrive/data_backup_v4';
const SYNC_META_KEY = '@scholardrive/sync_meta_v4';

const LEGACY_KEYS = [
  '@scholardrive/data_v1',
  '@scholardrive/data_backup_v1',
  '@scholardrive/sync_meta_v1',
  '@scholardrive/data_v2',
  '@scholardrive/data_backup_v2',
  '@scholardrive/sync_meta_v2',
  '@scholardrive/data_v3',
  '@scholardrive/data_backup_v3',
  '@scholardrive/sync_meta_v3',
];

let legacyCleanupPromise: Promise<void> | null = null;
function ensureLegacyWiped(): Promise<void> {
  if (!legacyCleanupPromise) {
    legacyCleanupPromise = AsyncStorage.multiRemove(LEGACY_KEYS).catch(() => {});
  }
  return legacyCleanupPromise;
}

export function migrateData(raw: Partial<PersistedData> | null): PersistedData {
  const defaults = buildDefaultData();
  if (!raw || typeof raw !== 'object') return defaults;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : defaults.updatedAt,
    settings: {
      ...defaults.settings,
      ...(raw.settings || {}),
    },
    subjects: Array.isArray(raw.subjects) ? raw.subjects : defaults.subjects,
    attendance: Array.isArray(raw.attendance) ? raw.attendance : defaults.attendance,
    homework: Array.isArray(raw.homework) ? raw.homework : defaults.homework,
    reminders: Array.isArray(raw.reminders) ? raw.reminders : defaults.reminders,
    calendarEvents: Array.isArray(raw.calendarEvents) ? raw.calendarEvents : defaults.calendarEvents,
    notes: Array.isArray(raw.notes) ? raw.notes : defaults.notes,
    voiceMemos: Array.isArray(raw.voiceMemos) ? raw.voiceMemos : defaults.voiceMemos,
    vaultDocs: Array.isArray(raw.vaultDocs) ? raw.vaultDocs : defaults.vaultDocs,
    timerSessions: Array.isArray(raw.timerSessions) ? raw.timerSessions : defaults.timerSessions,
    deletedIds: raw.deletedIds && typeof raw.deletedIds === 'object' ? raw.deletedIds : {},
  };
}

export async function loadPersistedData(): Promise<{ data: PersistedData; recoveredFromBackup: boolean }> {
  try {
    await ensureLegacyWiped();
    const raw = await AsyncStorage.getItem(DATA_KEY);
    if (raw) {
      const parsed = safeJsonParse<Partial<PersistedData> | null>(raw, null);
      if (parsed) {
        return { data: migrateData(parsed), recoveredFromBackup: false };
      }
      // Attempt corruption recovery from last known good backup
      const backupRaw = await AsyncStorage.getItem(BACKUP_KEY);
      const backupParsed = safeJsonParse<Partial<PersistedData> | null>(backupRaw, null);
      if (backupParsed) {
        return { data: migrateData(backupParsed), recoveredFromBackup: true };
      }
    }
    const fresh = buildDefaultData();
    await savePersistedData(fresh);
    return { data: fresh, recoveredFromBackup: false };
  } catch {
    return { data: buildDefaultData(), recoveredFromBackup: false };
  }
}

export async function savePersistedData(data: PersistedData): Promise<void> {
  const serialized = JSON.stringify(data);
  await AsyncStorage.setItem(DATA_KEY, serialized);
  // Keep a shadow backup for corruption safety
  try {
    await AsyncStorage.setItem(BACKUP_KEY, serialized);
  } catch {
    // Non-fatal if shadow backup fails on constrained disk
  }
}

export async function loadSyncMeta(): Promise<Partial<SyncState>> {
  try {
    await ensureLegacyWiped();
    const raw = await AsyncStorage.getItem(SYNC_META_KEY);
    return safeJsonParse<Partial<SyncState>>(raw, {});
  } catch {
    return {};
  }
}

export async function saveSyncMeta(meta: Partial<SyncState>): Promise<void> {
  try {
    const safeMeta: Partial<SyncState> = {
      lastSyncedAt: meta.lastSyncedAt,
      pendingChanges: meta.pendingChanges ?? 0,
      authCompleted: meta.authCompleted,
      redirectUriOverride: meta.redirectUriOverride,
      googleClientIdIos: meta.googleClientIdIos,
      googleClientIdWeb: meta.googleClientIdWeb,
      googleClientIdAndroid: meta.googleClientIdAndroid,
      savedDriveLinks: meta.savedDriveLinks || {},
      account: meta.account
        ? {
            email: meta.account.email,
            name: meta.account.name,
            picture: meta.account.picture,
            accessToken: meta.account.accessToken,
            expiresAt: meta.account.expiresAt,
            rootFolderId: meta.account.rootFolderId,
            syncFileId: meta.account.syncFileId,
            driveConnected: meta.account.driveConnected,
          }
        : undefined,
    };
    await AsyncStorage.setItem(SYNC_META_KEY, JSON.stringify(safeMeta));
  } catch {
    // ignore storage errors
  }
}

export async function clearAllLocalData(): Promise<void> {
  await AsyncStorage.multiRemove([DATA_KEY, BACKUP_KEY]);
}

export async function clearAllSyncMeta(): Promise<void> {
  await AsyncStorage.multiRemove([SYNC_META_KEY, ...LEGACY_KEYS]);
}
