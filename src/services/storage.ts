import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { buildDefaultData, CURRENT_SCHEMA_VERSION } from '../data/defaultSeed';
import { PersistedData, SavedDriveLink, SyncState } from '../types/models';
import { mergeDriveLinkRegistries } from '../utils/driveLinks';
import { safeJsonParse } from '../utils/id';

// Schema v4 keys — wipes ALL prior v1/v2/v3 data, cached users & old Drive links for a 100% clean scratch start!
const DATA_KEY = '@scholardrive/data_v4';
const BACKUP_KEY = '@scholardrive/data_backup_v4';
const SYNC_META_KEY = '@scholardrive/sync_meta_v4';
// Separate per-email Drive link registry (non-secret Client ID + folder/file IDs) that survives logout
// so Account A stays linked when switching A -> B -> A, while Account B always sees blank!
const DRIVE_LINKS_KEY = '@scholardrive/drive_links_by_email_v1';
const DRIVE_LINKS_SECURE_KEY = 'scholardrive_drive_links_registry_v1';
const ACCESS_TOKEN_SECURE_KEY = 'scholardrive_google_access_token_v1';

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

async function saveSecureAccessToken(token?: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (token) {
      await SecureStore.setItemAsync(ACCESS_TOKEN_SECURE_KEY, token, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } else {
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_SECURE_KEY);
    }
  } catch {
    // non-fatal
  }
}

async function loadSecureAccessToken(): Promise<string> {
  if (Platform.OS === 'web') return '';
  try {
    return (await SecureStore.getItemAsync(ACCESS_TOKEN_SECURE_KEY)) || '';
  } catch {
    return '';
  }
}

export async function loadSavedDriveLinks(): Promise<Record<string, SavedDriveLink>> {
  let asyncLinks: Record<string, SavedDriveLink> = {};
  let secureLinks: Record<string, SavedDriveLink> = {};
  try {
    const raw = await AsyncStorage.getItem(DRIVE_LINKS_KEY);
    const parsed = safeJsonParse<Record<string, SavedDriveLink>>(raw, {});
    if (parsed && typeof parsed === 'object') asyncLinks = parsed;
  } catch {
    // ignore
  }
  if (Platform.OS !== 'web') {
    try {
      const sRaw = await SecureStore.getItemAsync(DRIVE_LINKS_SECURE_KEY);
      const sParsed = safeJsonParse<Record<string, SavedDriveLink>>(sRaw, {});
      if (sParsed && typeof sParsed === 'object') secureLinks = sParsed;
    } catch {
      // ignore
    }
  }
  return mergeDriveLinkRegistries(secureLinks, asyncLinks);
}

export async function saveSavedDriveLinks(links: Record<string, SavedDriveLink>): Promise<void> {
  const clean = mergeDriveLinkRegistries({}, links);
  const serialized = JSON.stringify(clean);
  try {
    await AsyncStorage.setItem(DRIVE_LINKS_KEY, serialized);
  } catch {
    // ignore storage errors
  }
  if (Platform.OS !== 'web' && serialized.length < 1900) {
    try {
      await SecureStore.setItemAsync(DRIVE_LINKS_SECURE_KEY, serialized, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } catch {
      // non-fatal if Keychain limit reached
    }
  }
}

export async function clearSavedDriveLinks(): Promise<void> {
  await AsyncStorage.removeItem(DRIVE_LINKS_KEY).catch(() => {});
  if (Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(DRIVE_LINKS_SECURE_KEY).catch(() => {});
  }
}

export async function loadSyncMeta(): Promise<Partial<SyncState>> {
  try {
    await ensureLegacyWiped();
    const [raw, secureToken, registryLinks] = await Promise.all([
      AsyncStorage.getItem(SYNC_META_KEY),
      loadSecureAccessToken(),
      loadSavedDriveLinks(),
    ]);
    const parsed = safeJsonParse<Partial<SyncState>>(raw, {});
    const mergedLinks = mergeDriveLinkRegistries(parsed.savedDriveLinks, registryLinks);
    const token = secureToken || parsed.account?.accessToken || '';
    return {
      ...parsed,
      savedDriveLinks: mergedLinks,
      account: parsed.account
        ? {
            ...parsed.account,
            accessToken: token,
          }
        : undefined,
    };
  } catch {
    return {};
  }
}

export async function saveSyncMeta(meta: Partial<SyncState>): Promise<void> {
  try {
    // Store OAuth access token strictly in iOS Keychain / Android Keystore (never plain AsyncStorage!).
    await saveSecureAccessToken(meta.account?.accessToken);

    if (meta.savedDriveLinks) {
      await saveSavedDriveLinks(meta.savedDriveLinks);
    }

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
            accessToken: Platform.OS === 'web' ? meta.account.accessToken : '',
            expiresAt: meta.account.expiresAt,
            rootFolderId: meta.account.rootFolderId,
            syncFileId: meta.account.syncFileId,
            driveConnected: meta.account.driveConnected,
            hasDriveScope: meta.account.hasDriveScope,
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
  await saveSecureAccessToken(undefined);
  await AsyncStorage.multiRemove([SYNC_META_KEY, ...LEGACY_KEYS]);
}
