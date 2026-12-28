import { create } from 'zustand';
import { buildDefaultData, CURRENT_SCHEMA_VERSION } from '../data/defaultSeed';
import {
  cleanupLegacyConflictFiles,
  deleteAllScholarDriveDataFromDrive,
  downloadSyncDataFromDrive,
  mergePersistedData,
  saveSingleBackupOnDrive,
  uploadSyncDataToDrive,
} from '../services/googleDrive';
import {
  cancelAllScheduledNotifications,
  cancelNotifications,
  scheduleReminderNotifications,
} from '../services/notifications';
import {
  clearAllLocalData,
  clearAllSyncMeta,
  clearSavedDriveLinks,
  loadPersistedData,
  loadSavedDriveLinks,
  loadSyncMeta,
  savePersistedData,
  saveSavedDriveLinks,
  saveSyncMeta,
} from '../services/storage';
import {
  getDriveLinkForEmail,
  mergeDriveLinkRegistries,
  normalizeAccountEmail,
  removeDriveLinkForEmail,
  upsertDriveLinkForEmail,
} from '../utils/driveLinks';
import {
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  CalendarEvent,
  GoogleAccountInfo,
  Homework,
  NoteItem,
  PersistedData,
  Reminder,
  SeedAcademicBundle,
  Subject,
  SyncState,
  TabKey,
  TimerSession,
  VaultDoc,
  VoiceMemo,
} from '../types/models';
import { createId, safeJsonParse } from '../utils/id';

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let queuedSyncReason: string | null = null;
let legacyCleanedThisSession = false;

function markDeleted(prev: PersistedData, ids: string[], nowIso: string): Record<string, string> {
  const next: Record<string, string> = { ...(prev.deletedIds || {}) };
  for (const id of ids) {
    if (id) next[id] = nowIso;
  }
  return next;
}

function hasUserContent(d: PersistedData): boolean {
  return (
    d.subjects.length > 0 ||
    d.attendance.length > 0 ||
    d.homework.length > 0 ||
    d.reminders.length > 0 ||
    d.calendarEvents.length > 0 ||
    d.notes.length > 0 ||
    d.voiceMemos.length > 0 ||
    d.vaultDocs.length > 0 ||
    d.timerSessions.length > 0
  );
}

interface AppStore {
  hydrated: boolean;
  isInitialSyncing: boolean;
  activeTab: TabKey;
  vaultUnlocked: boolean;
  toastMessage: string | null;
  data: PersistedData;
  sync: SyncState;

  // Navigation & UI
  setActiveTab: (tab: TabKey) => void;
  setVaultUnlocked: (unlocked: boolean) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;

  // Lifecycle & connectivity
  hydrate: () => Promise<void>;
  setOnline: (online: boolean) => void;

  // Sync & Google Auth (Two-step: Login once -> Connect Drive -> Switch anytime)
  setGoogleClientIds: (ids: { ios?: string; web?: string; android?: string }) => void;
  setRedirectUriOverride: (uri: string) => void;
  completeOfflineOnboarding: () => Promise<void>;
  signInWithGoogleAccount: (account: GoogleAccountInfo) => Promise<void>;
  connectGoogleAccount: (account: GoogleAccountInfo, userDriveClientId?: string) => Promise<void>;
  switchGoogleAccount: () => Promise<void>;
  logout: () => Promise<void>;
  disconnectGoogleAccount: () => Promise<void>;
  wipeDriveAndDisconnect: () => Promise<{ ok: boolean; message: string }>;
  syncNow: (reason?: string) => Promise<{ ok: boolean; message: string }>;
  cleanConflictFiles: () => Promise<{ ok: boolean; message: string }>;

  // Settings
  updateSettings: (patch: Partial<AppSettings>) => void;

  // Subjects
  addSubject: (s: Omit<Subject, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;

  // Attendance & Class History
  markAttendance: (subjectId: string, date: string, status: AttendanceStatus, slotId?: string, note?: string) => void;
  logClassSession: (entry: {
    subjectId: string;
    date: string;
    status: AttendanceStatus;
    isExtra?: boolean;
    startTime?: string;
    note?: string;
  }) => void;
  updateAttendance: (
    id: string,
    patch: Partial<Pick<AttendanceRecord, 'status' | 'note' | 'isExtra' | 'startTime' | 'date'>>
  ) => void;
  deleteAttendance: (id: string) => void;

  // Homework
  addHomework: (h: Omit<Homework, 'id' | 'createdAt' | 'updatedAt' | 'completed'>) => void;
  updateHomework: (id: string, patch: Partial<Homework>) => void;
  toggleHomework: (id: string) => void;
  deleteHomework: (id: string) => void;

  // Reminders
  addReminder: (r: Omit<Reminder, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateReminder: (id: string, patch: Partial<Reminder>) => Promise<void>;
  toggleReminderEnabled: (id: string) => Promise<void>;
  toggleReminderCompletedDate: (id: string, dateKey: string) => void;
  deleteReminder: (id: string) => Promise<void>;

  // Calendar Events / Holidays
  addCalendarEvent: (e: Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateCalendarEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteCalendarEvent: (id: string) => void;

  // Notes
  addNote: (n: Omit<NoteItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateNote: (id: string, patch: Partial<NoteItem>) => void;
  deleteNote: (id: string) => void;

  // Voice Memos
  addVoiceMemo: (v: Omit<VoiceMemo, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateVoiceMemo: (id: string, patch: Partial<VoiceMemo>) => void;
  deleteVoiceMemo: (id: string) => void;

  // Encrypted Vault
  addVaultDoc: (d: Omit<VaultDoc, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateVaultDoc: (id: string, patch: Partial<VaultDoc>) => void;
  deleteVaultDoc: (id: string) => void;

  // Timer Sessions
  logTimerSession: (s: Omit<TimerSession, 'id' | 'completedAt'>) => void;

  // Import / Export / Reset
  importAcademicBundle: (rawJson: string) => { ok: boolean; summary: string };
  exportFullJson: () => string;
  clearAcademicData: (sections?: ('subjects' | 'attendance' | 'homework' | 'reminders' | 'calendarEvents' | 'notes' | 'voiceMemos' | 'timerSessions')[]) => Promise<number>;
  resetAllData: () => Promise<void>;
}

export const useAppStore = create<AppStore>((set, get) => {
  const commit = (updater: (prev: PersistedData) => PersistedData) => {
    const prev = get().data;
    const next: PersistedData = {
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    };
    const nextPending = get().sync.pendingChanges + 1;
    const isConnected = Boolean(get().sync.account?.driveConnected);
    const isOnline = get().sync.isOnline;

    set((s) => ({
      data: next,
      sync: {
        ...s.sync,
        pendingChanges: nextPending,
        status: !isOnline ? 'offline' : isConnected ? s.sync.status : 'local_only',
      },
    }));

    savePersistedData(next).catch(() => {
      set({ toastMessage: 'Warning: Could not save locally — check device storage.' });
    });
    saveSyncMeta({ ...get().sync, pendingChanges: nextPending }).catch(() => {});

    // Fast real-time debounced auto-sync (600ms) when online + connected with Drive scope
    const hasScope = get().sync.account?.hasDriveScope !== false;
    if (isConnected && hasScope && isOnline) {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        get().syncNow('auto').catch(() => {});
      }, 600);
    }
  };

  return {
    hydrated: false,
    isInitialSyncing: false,
    activeTab: 'today',
    vaultUnlocked: false,
    toastMessage: null,
    data: buildDefaultData(),
    sync: {
      status: 'local_only',
      pendingChanges: 0,
      isOnline: true,
      authCompleted: false,
      redirectUriOverride: 'https://auth.expo.io/@aayushraj23/scholardrive',
    },

    setActiveTab: (activeTab) => set({ activeTab }),
    setVaultUnlocked: (vaultUnlocked) => set({ vaultUnlocked }),
    showToast: (msg) => set({ toastMessage: msg }),
    clearToast: () => set({ toastMessage: null }),

    hydrate: async () => {
      const [{ data, recoveredFromBackup }, syncMeta] = await Promise.all([
        loadPersistedData(),
        loadSyncMeta(),
      ]);
      const hasDrive = Boolean(syncMeta.account?.driveConnected);
      const hasDriveScope = syncMeta.account?.hasDriveScope !== false;
      const tokenExpired =
        hasDrive &&
        (!syncMeta.account?.accessToken ||
          Boolean(syncMeta.account?.expiresAt && syncMeta.account.expiresAt <= Date.now() + 30_000));
      set((s) => ({
        hydrated: true,
        data,
        toastMessage: recoveredFromBackup ? 'Recovered local data from shadow backup.' : s.toastMessage,
        sync: {
          ...s.sync,
          ...syncMeta,
          authCompleted: syncMeta.authCompleted ?? Boolean(syncMeta.account),
          redirectUriOverride:
            syncMeta.redirectUriOverride || 'https://auth.expo.io/@aayushraj23/scholardrive',
          pendingChanges: syncMeta.pendingChanges ?? 0,
          lastError:
            hasDrive && (!hasDriveScope || tokenExpired)
              ? 'Google session expired — tap Resume Drive Sync to fetch latest data.'
              : syncMeta.lastError,
          status: !s.sync.isOnline
            ? 'offline'
            : hasDrive
              ? !hasDriveScope || tokenExpired
                ? 'error'
                : 'syncing'
              : 'local_only',
        },
      }));
      // Drive-first fetching: immediately pull fresh data from Google Drive when linked, online & scoped!
      if (hasDrive && hasDriveScope && get().sync.isOnline && !tokenExpired) {
        get().syncNow('fetch').catch(() => {});
      }
    },

    setOnline: (isOnline) => {
      const prev = get().sync.isOnline;
      const acct = get().sync.account;
      const tokenValid =
        Boolean(acct?.accessToken) &&
        acct?.hasDriveScope !== false &&
        (!acct?.expiresAt || acct.expiresAt > Date.now() + 30_000);
      set((s) => ({
        sync: {
          ...s.sync,
          isOnline,
          status: !isOnline
            ? 'offline'
            : s.sync.account?.driveConnected
              ? !tokenValid
                ? 'error'
                : s.sync.pendingChanges > 0
                  ? 'syncing'
                  : 'synced'
              : 'local_only',
        },
      }));
      // On reconnect, flush local edits AND pull remote updates from other devices even if pendingChanges === 0!
      if (!prev && isOnline && acct?.driveConnected && tokenValid) {
        get().syncNow(get().sync.pendingChanges > 0 ? 'reconnect' : 'fetch').catch(() => {});
      }
    },

    setGoogleClientIds: (ids) => {
      set((s) => {
        const updated: SyncState = {
          ...s.sync,
          googleClientIdIos: ids.ios ?? s.sync.googleClientIdIos,
          googleClientIdWeb: ids.web ?? s.sync.googleClientIdWeb,
          googleClientIdAndroid: ids.android ?? s.sync.googleClientIdAndroid,
        };
        saveSyncMeta(updated).catch(() => {});
        return { sync: updated };
      });
    },

    setRedirectUriOverride: (redirectUriOverride) => {
      set((s) => {
        const updated: SyncState = { ...s.sync, redirectUriOverride: redirectUriOverride.trim() };
        saveSyncMeta(updated).catch(() => {});
        return { sync: updated };
      });
    },

    completeOfflineOnboarding: async () => {
      set((s) => ({ sync: { ...s.sync, authCompleted: true } }));
      await saveSyncMeta(get().sync);
    },

    signInWithGoogleAccount: async (account) => {
      // Load persisted per-email Drive link registry so switching A -> B -> A always remembers A
      // while keeping B 100% blank!
      const persistedLinks = await loadSavedDriveLinks();
      const allLinks = mergeDriveLinkRegistries(persistedLinks, get().sync.savedDriveLinks);
      const remembered = getDriveLinkForEmail(allLinks, account.email);
      const hasRememberedDrive = Boolean(remembered) || Boolean(account.driveConnected);
      const hasDriveScope = Boolean(account.hasDriveScope);

      set((s) => ({
        sync: {
          ...s.sync,
          authCompleted: true,
          savedDriveLinks: allLinks,
          lastSyncedAt: remembered?.lastSyncedAt || s.sync.lastSyncedAt,
          account: {
            ...account,
            rootFolderId: remembered?.rootFolderId || account.rootFolderId,
            syncFileId: remembered?.syncFileId || account.syncFileId,
            driveConnected: hasRememberedDrive,
            hasDriveScope,
          },
          lastError: undefined,
          status: !s.sync.isOnline
            ? 'offline'
            : hasRememberedDrive
              ? hasDriveScope
                ? 'syncing'
                : 'synced'
              : 'local_only',
        },
      }));
      // Auto-fill display name from Google profile if still default
      if (get().data.settings.userName === 'Scholar' && account.name) {
        get().updateSettings({ userName: account.name.split(' ')[0] });
      }
      await saveSyncMeta(get().sync);
      if (hasRememberedDrive && hasDriveScope && get().sync.isOnline) {
        get().syncNow('fetch').catch(() => {});
      }
    },

    connectGoogleAccount: async (account, userDriveClientId) => {
      const emailKey = normalizeAccountEmail(account.email);
      const cid = (userDriveClientId || '').trim();
      const connectedAccount: GoogleAccountInfo = {
        ...account,
        driveConnected: true,
        hasDriveScope: true,
      };
      const persistedLinks = await loadSavedDriveLinks();
      const updatedLinks = upsertDriveLinkForEmail(
        mergeDriveLinkRegistries(persistedLinks, get().sync.savedDriveLinks),
        emailKey,
        {
          clientId: cid,
          rootFolderId: account.rootFolderId,
          syncFileId: account.syncFileId,
          lastSyncedAt: get().sync.lastSyncedAt,
        }
      );

      // Persist non-secret ownerDriveLink inside this user's own Drive JSON as well.
      const savedLinkForOwner = updatedLinks[emailKey];
      set((s) => ({
        data: savedLinkForOwner
          ? { ...s.data, ownerDriveLink: savedLinkForOwner }
          : s.data,
        sync: {
          ...s.sync,
          authCompleted: true,
          account: connectedAccount,
          savedDriveLinks: updatedLinks,
          status: s.sync.isOnline ? 'syncing' : 'offline',
          lastError: undefined,
        },
      }));
      if (get().data.settings.userName === 'Scholar' && account.name) {
        get().updateSettings({ userName: account.name.split(' ')[0] });
      }
      await saveSavedDriveLinks(updatedLinks);
      await saveSyncMeta(get().sync);
      if (get().sync.isOnline) {
        await get().syncNow('connect');
      }
    },

    switchGoogleAccount: async () => {
      // Logout wipes ALL active user data, cached account & OAuth access token for strict privacy,
      // while KEEPING the per-email Drive link registry so returning to Account A stays linked
      // and switching to Account B shows completely blank!
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      const preservedLinks = mergeDriveLinkRegistries(
        await loadSavedDriveLinks(),
        get().sync.savedDriveLinks
      );
      await cancelAllScheduledNotifications();
      await Promise.all([clearAllLocalData(), clearAllSyncMeta()]);
      await saveSavedDriveLinks(preservedLinks);
      const fresh = buildDefaultData();
      set((s) => ({
        data: fresh,
        vaultUnlocked: false,
        activeTab: 'today',
        sync: {
          status: s.sync.isOnline ? 'local_only' : 'offline',
          pendingChanges: 0,
          isOnline: s.sync.isOnline,
          authCompleted: false,
          account: undefined,
          googleClientIdWeb: undefined,
          savedDriveLinks: preservedLinks,
          lastSyncedAt: undefined,
          lastError: undefined,
          redirectUriOverride: 'https://auth.expo.io/@aayushraj23/scholardrive',
        },
      }));
      get().showToast('Logged out & local cache cleared.');
    },

    logout: async () => {
      await get().switchGoogleAccount();
    },

    disconnectGoogleAccount: async () => {
      const currentEmail = get().sync.account?.email;
      const nextLinks = removeDriveLinkForEmail(
        mergeDriveLinkRegistries(await loadSavedDriveLinks(), get().sync.savedDriveLinks),
        currentEmail
      );
      await saveSavedDriveLinks(nextLinks);
      set((s) => ({
        data: s.data.ownerDriveLink ? { ...s.data, ownerDriveLink: undefined } : s.data,
        sync: {
          ...s.sync,
          savedDriveLinks: nextLinks,
          account: s.sync.account
            ? {
                ...s.sync.account,
                driveConnected: false,
                hasDriveScope: false,
                syncFileId: undefined,
                rootFolderId: undefined,
              }
            : undefined,
          status: s.sync.isOnline ? 'local_only' : 'offline',
          lastError: undefined,
        },
      }));
      await saveSyncMeta(get().sync);
      get().showToast('Google Drive unlinked for this account.');
    },

    wipeDriveAndDisconnect: async () => {
      const { sync } = get();
      if (!sync.isOnline) {
        return { ok: false, message: 'Connect to internet to delete files from Google Drive.' };
      }
      if (!sync.account || !sync.account.driveConnected) {
        return { ok: false, message: 'Google Drive is not linked.' };
      }
      set((s) => ({ sync: { ...s.sync, status: 'syncing', lastError: undefined } }));
      try {
        const { deletedCount } = await deleteAllScholarDriveDataFromDrive(sync.account);
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = null;
        }
        const nextLinks = removeDriveLinkForEmail(
          mergeDriveLinkRegistries(await loadSavedDriveLinks(), get().sync.savedDriveLinks),
          sync.account.email
        );
        await cancelAllScheduledNotifications();
        await Promise.all([clearAllLocalData(), clearAllSyncMeta()]);
        await saveSavedDriveLinks(nextLinks);
        const fresh = buildDefaultData();
        set((s) => ({
          data: fresh,
          vaultUnlocked: false,
          activeTab: 'today',
          sync: {
            status: s.sync.isOnline ? 'local_only' : 'offline',
            pendingChanges: 0,
            isOnline: s.sync.isOnline,
            authCompleted: false,
            account: undefined,
            googleClientIdWeb: undefined,
            savedDriveLinks: nextLinks,
            lastSyncedAt: undefined,
            lastError: undefined,
            redirectUriOverride: 'https://auth.expo.io/@aayushraj23/scholardrive',
          },
        }));
        const msg =
          deletedCount > 0
            ? `Deleted ${deletedCount} Drive item${deletedCount === 1 ? '' : 's'} & cleared local cache.`
            : 'No ScholarDrive files found on Drive. Local cache cleared.';
        get().showToast(msg);
        return { ok: true, message: msg };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Could not wipe Drive files';
        const friendly =
          rawMsg === 'GOOGLE_TOKEN_EXPIRED'
            ? 'Google session expired — reconnect Drive once, then tap Delete Drive Files.'
            : rawMsg;
        set((s) => ({ sync: { ...s.sync, status: 'error', lastError: friendly } }));
        return { ok: false, message: friendly };
      }
    },

    syncNow: async (reason) => {
      const initialSync = get().sync;
      if (!initialSync.isOnline) {
        set((s) => ({ sync: { ...s.sync, status: 'offline' } }));
        return { ok: false, message: 'No internet — changes queued locally.' };
      }
      if (!initialSync.account || !initialSync.account.driveConnected) {
        set((s) => ({ sync: { ...s.sync, status: 'local_only' } }));
        return { ok: false, message: 'Tap "Connect Google Drive" to fetch & sync.' };
      }
      if (initialSync.account.hasDriveScope === false || !initialSync.account.accessToken) {
        set((s) => ({ sync: { ...s.sync, status: 'error', lastError: 'Tap "Resume Drive Sync" to refresh Drive access.' } }));
        return { ok: false, message: 'Tap "Resume Drive Sync" once to refresh Drive access.' };
      }

      // Mutex: serialize concurrent syncs so rapid edits/deletes NEVER race or create duplicate files!
      if (syncInFlight) {
        queuedSyncReason = reason === 'auto' || queuedSyncReason === 'auto' ? 'auto' : reason || 'manual';
        return { ok: true, message: 'Sync queued...' };
      }

      syncInFlight = true;
      // Show the blocking loader ONLY on first connect or when local cache is empty.
      // When switching back from another app or launching with cached data, show cache
      // instantly and sync silently in the background!
      const showBlockingLoader =
        reason === 'connect' || (reason === 'fetch' && !hasUserContent(get().data));
      set((s) => ({
        isInitialSyncing: showBlockingLoader ? true : s.isInitialSyncing,
        sync: { ...s.sync, status: 'syncing', lastError: undefined },
      }));
      try {
        // 1. ALWAYS fetch latest data from Google Drive first!
        const remoteRes = await downloadSyncDataFromDrive(initialSync.account);

        // 2. Re-read FRESH local state AFTER network await so rapid deletes/edits are never overwritten!
        const freshLocal = get().data;
        const freshSync = get().sync;
        let finalData = freshLocal;
        let shouldUpload = false;
        let note = '';

        const localHasData = hasUserContent(freshLocal);
        const localHasDeletes = Object.keys(freshLocal.deletedIds || {}).length > 0;
        const localHasPending = freshSync.pendingChanges > 0;

        if (remoteRes.parseError) {
          await saveSingleBackupOnDrive(
            { ...initialSync.account, rootFolderId: remoteRes.rootFolderId },
            freshLocal
          ).catch(() => {});
          shouldUpload = localHasData || localHasDeletes;
          note = ' (Recovered corrupt file)';
        } else if (remoteRes.data) {
          if (
            (reason === 'fetch' ||
              reason === 'background_fetch' ||
              reason === 'connect' ||
              reason === 'manual' ||
              reason === 'periodic') &&
            !localHasPending &&
            !localHasDeletes
          ) {
            // Drive-first render: load Drive data directly as source of truth!
            finalData = remoteRes.data;
            shouldUpload = false;
          } else {
            // Merge local changes (including deletion tombstones!) with remote & PATCH single db_sync.json
            const { merged } = mergePersistedData(freshLocal, remoteRes.data);
            finalData = merged;
            shouldUpload = true;
          }
          await savePersistedData(finalData);
        } else if (localHasData || localHasPending) {
          // Remote file doesn't exist yet, upload local items once
          shouldUpload = true;
        }

        let rootFolderId = remoteRes.rootFolderId;
        let syncFileId = remoteRes.syncFileId;

        if (shouldUpload) {
          const uploadRes = await uploadSyncDataToDrive(
            {
              ...initialSync.account,
              rootFolderId,
              syncFileId,
            },
            finalData
          );
          rootFolderId = uploadRes.rootFolderId;
          syncFileId = uploadRes.syncFileId;
        }

        // Automatically tidy up any legacy db_sync_conflict_* spam files once per session & on connect/manual
        let cleaned = 0;
        if (reason === 'manual' || reason === 'connect' || !legacyCleanedThisSession) {
          legacyCleanedThisSession = true;
          const cleanRes = await cleanupLegacyConflictFiles({
            ...initialSync.account,
            rootFolderId,
          }).catch(() => ({ rootFolderId, trashedCount: 0 }));
          cleaned = cleanRes.trashedCount;
        }
        if (cleaned > 0) {
          note += ` • Cleaned ${cleaned} old conflict file${cleaned === 1 ? '' : 's'}`;
        }

        const nowIso = new Date().toISOString();
        const emailKey = normalizeAccountEmail(initialSync.account.email);
        const prevLinks = get().sync.savedDriveLinks || {};
        // Merge non-secret Drive link metadata from local registry + cloud db_sync.json so reinstalling preserves it.
        const resolvedClientId =
          prevLinks[emailKey]?.clientId ||
          finalData.ownerDriveLink?.clientId ||
          get().sync.googleClientIdWeb ||
          '';
        const nextSavedLinks = upsertDriveLinkForEmail(prevLinks, emailKey, {
          clientId: resolvedClientId,
          rootFolderId,
          syncFileId,
          lastSyncedAt: nowIso,
        });
        // Preserve any brand-new local edits made during the upload itself!
        const wroteNewerLocally = get().data.updatedAt !== freshLocal.updatedAt;
        const remainingPending = wroteNewerLocally ? get().sync.pendingChanges : 0;

        const updatedSync: SyncState = {
          ...get().sync,
          status: remainingPending > 0 ? 'syncing' : 'synced',
          lastSyncedAt: nowIso,
          lastError: undefined,
          pendingChanges: remainingPending,
          savedDriveLinks: nextSavedLinks,
          account: {
            ...initialSync.account,
            rootFolderId,
            syncFileId,
            hasDriveScope: true,
          },
        };
        const dataWithOwnerLink: PersistedData = resolvedClientId
          ? { ...(wroteNewerLocally ? get().data : finalData), ownerDriveLink: nextSavedLinks[emailKey] }
          : wroteNewerLocally
            ? get().data
            : finalData;
        set({
          data: dataWithOwnerLink,
          isInitialSyncing: false,
          sync: updatedSync,
        });
        await saveSavedDriveLinks(nextSavedLinks);
        await saveSyncMeta(updatedSync);

        const baseMsg = shouldUpload
          ? 'Saved & updated ScholarDrive/db_sync.json'
          : remoteRes.data
            ? 'Fetched latest data from Google Drive'
            : 'Drive connected (empty — ready from scratch)';
        return { ok: true, message: `${baseMsg}${note}.` };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        const friendly =
          msg === 'GOOGLE_TOKEN_EXPIRED'
            ? 'Google session expired — reconnect in Settings to fetch Drive.'
            : msg;
        set((s) => ({
          isInitialSyncing: false,
          sync: { ...s.sync, status: 'error', lastError: friendly },
        }));
        return { ok: false, message: friendly };
      } finally {
        syncInFlight = false;
        if (get().isInitialSyncing) {
          set({ isInitialSyncing: false });
        }
        if (queuedSyncReason) {
          const nextReason = queuedSyncReason;
          queuedSyncReason = null;
          setTimeout(() => {
            get().syncNow(nextReason).catch(() => {});
          }, 150);
        }
      }
    },

    cleanConflictFiles: async () => {
      const { sync } = get();
      if (!sync.isOnline) {
        return { ok: false, message: 'Connect to internet to clean Drive files.' };
      }
      if (!sync.account || !sync.account.driveConnected) {
        return { ok: false, message: 'Connect Google Drive first.' };
      }
      try {
        const res = await cleanupLegacyConflictFiles(sync.account);
        if (res.trashedCount === 0) {
          return { ok: true, message: 'Drive is already clean — zero conflict files found.' };
        }
        return {
          ok: true,
          message: `Moved ${res.trashedCount} old conflict file${res.trashedCount === 1 ? '' : 's'} to Drive Trash!`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cleanup failed';
        return {
          ok: false,
          message: msg === 'GOOGLE_TOKEN_EXPIRED' ? 'Google session expired — reconnect Drive.' : msg,
        };
      }
    },

    updateSettings: (patch) =>
      commit((prev) => {
        const now = new Date().toISOString();
        const nextUpdatedAt: Record<string, string> = { ...(prev.settingsUpdatedAt || {}) };
        for (const key of Object.keys(patch)) {
          nextUpdatedAt[key] = now;
        }
        return {
          ...prev,
          settings: { ...prev.settings, ...patch },
          settingsUpdatedAt: nextUpdatedAt,
        };
      }),

    // Subjects
    addSubject: (s) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          subjects: [...prev.subjects, { ...s, id: createId('sub'), createdAt: now, updatedAt: now }],
        };
      }),
    updateSubject: (id, patch) =>
      commit((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) =>
          s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
        ),
      })),
    deleteSubject: (id) =>
      commit((prev) => {
        const now = new Date().toISOString();
        const removedAttendanceIds = prev.attendance.filter((a) => a.subjectId === id).map((a) => a.id);
        return {
          ...prev,
          subjects: prev.subjects.filter((s) => s.id !== id),
          attendance: prev.attendance.filter((a) => a.subjectId !== id),
          deletedIds: markDeleted(prev, [id, ...removedAttendanceIds], now),
        };
      }),

    // Attendance & Class History
    markAttendance: (subjectId, date, status, slotId, note) =>
      commit((prev) => {
        const now = new Date().toISOString();
        const existingIdx = prev.attendance.findIndex(
          (a) => a.subjectId === subjectId && a.date === date && (a.slotId || '') === (slotId || '')
        );
        const nextList = [...prev.attendance];
        if (existingIdx >= 0) {
          const prevItem = nextList[existingIdx];
          nextList[existingIdx] = {
            ...prevItem,
            status,
            note: note !== undefined ? note : prevItem.note,
            updatedAt: now,
          };
        } else {
          nextList.push({ id: createId('att'), subjectId, date, slotId, status, note, updatedAt: now });
        }
        return { ...prev, attendance: nextList };
      }),
    logClassSession: (entry) =>
      commit((prev) => {
        const now = new Date().toISOString();
        const id = createId('att');
        const newRec: AttendanceRecord = {
          id,
          subjectId: entry.subjectId,
          date: entry.date,
          slotId: entry.isExtra ? `extra_${id}` : `manual_${id}`,
          status: entry.status,
          isExtra: Boolean(entry.isExtra),
          startTime: entry.startTime?.trim() || undefined,
          note: entry.note?.trim() || undefined,
          updatedAt: now,
        };
        return {
          ...prev,
          attendance: [newRec, ...prev.attendance],
        };
      }),
    updateAttendance: (id, patch) =>
      commit((prev) => ({
        ...prev,
        attendance: prev.attendance.map((a) =>
          a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
        ),
      })),
    deleteAttendance: (id) =>
      commit((prev) => ({
        ...prev,
        attendance: prev.attendance.filter((a) => a.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Homework
    addHomework: (h) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          homework: [
            { ...h, id: createId('hw'), completed: false, createdAt: now, updatedAt: now },
            ...prev.homework,
          ],
        };
      }),
    updateHomework: (id, patch) =>
      commit((prev) => ({
        ...prev,
        homework: prev.homework.map((h) =>
          h.id === id ? { ...h, ...patch, updatedAt: new Date().toISOString() } : h
        ),
      })),
    toggleHomework: (id) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          homework: prev.homework.map((h) =>
            h.id === id
              ? {
                  ...h,
                  completed: !h.completed,
                  completedAt: !h.completed ? now : undefined,
                  updatedAt: now,
                }
              : h
          ),
        };
      }),
    deleteHomework: (id) =>
      commit((prev) => ({
        ...prev,
        homework: prev.homework.filter((h) => h.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Reminders
    addReminder: async (r) => {
      const now = new Date().toISOString();
      const item: Reminder = { ...r, id: createId('rem'), createdAt: now, updatedAt: now };
      const nids = await scheduleReminderNotifications(item);
      if (nids.length > 0) {
        item.notificationIds = nids;
        item.notificationId = nids[0];
      }
      commit((prev) => ({ ...prev, reminders: [item, ...prev.reminders] }));
    },
    updateReminder: async (id, patch) => {
      const existing = get().data.reminders.find((r) => r.id === id);
      if (!existing) return;
      await cancelNotifications(existing.notificationIds, existing.notificationId);
      const updated: Reminder = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      const nids = updated.enabled ? await scheduleReminderNotifications(updated) : [];
      updated.notificationIds = nids.length > 0 ? nids : undefined;
      updated.notificationId = nids[0];
      commit((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? updated : r)),
      }));
    },
    toggleReminderEnabled: async (id) => {
      const existing = get().data.reminders.find((r) => r.id === id);
      if (!existing) return;
      await get().updateReminder(id, { enabled: !existing.enabled });
    },
    toggleReminderCompletedDate: (id, dateKey) =>
      commit((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => {
          if (r.id !== id) return r;
          const setDates = new Set(r.completedDates || []);
          if (setDates.has(dateKey)) setDates.delete(dateKey);
          else setDates.add(dateKey);
          return { ...r, completedDates: Array.from(setDates), updatedAt: new Date().toISOString() };
        }),
      })),
    deleteReminder: async (id) => {
      const existing = get().data.reminders.find((r) => r.id === id);
      if (existing) await cancelNotifications(existing.notificationIds, existing.notificationId);
      commit((prev) => ({
        ...prev,
        reminders: prev.reminders.filter((r) => r.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      }));
    },

    // Calendar Events
    addCalendarEvent: (e) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          calendarEvents: [...prev.calendarEvents, { ...e, id: createId('ev'), createdAt: now, updatedAt: now }],
        };
      }),
    updateCalendarEvent: (id, patch) =>
      commit((prev) => ({
        ...prev,
        calendarEvents: prev.calendarEvents.map((e) =>
          e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e
        ),
      })),
    deleteCalendarEvent: (id) =>
      commit((prev) => ({
        ...prev,
        calendarEvents: prev.calendarEvents.filter((e) => e.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Notes
    addNote: (n) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          notes: [{ ...n, id: createId('note'), createdAt: now, updatedAt: now }, ...prev.notes],
        };
      }),
    updateNote: (id, patch) =>
      commit((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
        ),
      })),
    deleteNote: (id) =>
      commit((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Voice Memos
    addVoiceMemo: (v) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          voiceMemos: [{ ...v, id: createId('vm'), createdAt: now, updatedAt: now }, ...prev.voiceMemos],
        };
      }),
    updateVoiceMemo: (id, patch) =>
      commit((prev) => ({
        ...prev,
        voiceMemos: prev.voiceMemos.map((v) =>
          v.id === id ? { ...v, ...patch, updatedAt: new Date().toISOString() } : v
        ),
      })),
    deleteVoiceMemo: (id) =>
      commit((prev) => ({
        ...prev,
        voiceMemos: prev.voiceMemos.filter((v) => v.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Vault Docs
    addVaultDoc: (d) =>
      commit((prev) => {
        const now = new Date().toISOString();
        return {
          ...prev,
          vaultDocs: [{ ...d, id: createId('doc'), createdAt: now, updatedAt: now }, ...prev.vaultDocs],
        };
      }),
    updateVaultDoc: (id, patch) =>
      commit((prev) => ({
        ...prev,
        vaultDocs: prev.vaultDocs.map((d) =>
          d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d
        ),
      })),
    deleteVaultDoc: (id) =>
      commit((prev) => ({
        ...prev,
        vaultDocs: prev.vaultDocs.filter((d) => d.id !== id),
        deletedIds: markDeleted(prev, [id], new Date().toISOString()),
      })),

    // Timer Sessions
    logTimerSession: (s) => {
      if (!s.durationSec || s.durationSec <= 0 || !isFinite(s.durationSec)) return;
      commit((prev) => ({
        ...prev,
        timerSessions: [
          { ...s, id: createId('ts'), completedAt: new Date().toISOString() },
          ...prev.timerSessions,
        ].slice(0, 300),
      }));
    },

    // Bulk JSON import (for academic calendar, holidays, subjects, reminders)
    importAcademicBundle: (rawJson) => {
      const parsed = safeJsonParse<SeedAcademicBundle | PersistedData | null>(rawJson, null);
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, summary: 'Invalid JSON format.' };
      }
      const now = new Date().toISOString();
      let subAdded = 0;
      let evAdded = 0;
      let remAdded = 0;
      let hwAdded = 0;

      commit((prev) => {
        const subMap = new Map(prev.subjects.map((x) => [x.id, x]));
        for (const s of parsed.subjects || []) {
          const id = s.id || createId('sub');
          subMap.set(id, {
            ...s,
            id,
            credits: s.credits ?? 3,
            color: s.color || '#0F4C81',
            targetAttendance: s.targetAttendance ?? prev.settings.defaultTargetAttendance,
            dailyStudyTargetMins: s.dailyStudyTargetMins ?? 45,
            schedule: s.schedule || [],
            instructor: s.instructor || '',
            createdAt: s.createdAt || now,
            updatedAt: now,
          });
          subAdded++;
        }

        const evMap = new Map(prev.calendarEvents.map((x) => [x.id, x]));
        for (const e of parsed.calendarEvents || []) {
          if (!e.title || !e.date) continue;
          const id = e.id || createId('ev');
          evMap.set(id, {
            ...e,
            id,
            type: e.type || 'academic',
            createdAt: e.createdAt || now,
            updatedAt: now,
          });
          evAdded++;
        }

        const remMap = new Map(prev.reminders.map((x) => [x.id, x]));
        for (const r of parsed.reminders || []) {
          if (!r.title || !r.time) continue;
          const id = r.id || createId('rem');
          remMap.set(id, {
            ...r,
            id,
            category: r.category || 'custom',
            repeat: r.repeat || 'none',
            sound: r.sound || prev.settings.defaultAlarmSound,
            enabled: r.enabled ?? true,
            createdAt: r.createdAt || now,
            updatedAt: now,
          });
          remAdded++;
        }

        const hwMap = new Map(prev.homework.map((x) => [x.id, x]));
        for (const h of parsed.homework || []) {
          if (!h.title || !h.dueDate) continue;
          const id = h.id || createId('hw');
          hwMap.set(id, {
            ...h,
            id,
            priority: h.priority || 'medium',
            category: h.category || 'homework',
            completed: h.completed ?? false,
            createdAt: h.createdAt || now,
            updatedAt: now,
          });
          hwAdded++;
        }

        return {
          ...prev,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          subjects: Array.from(subMap.values()),
          calendarEvents: Array.from(evMap.values()),
          reminders: Array.from(remMap.values()),
          homework: Array.from(hwMap.values()),
        };
      });

      return {
        ok: true,
        summary: `Imported ${subAdded} subjects, ${evAdded} calendar events/holidays, ${remAdded} reminders, ${hwAdded} tasks.`,
      };
    },

    exportFullJson: () => JSON.stringify(get().data, null, 2),

    clearAcademicData: async (sections) => {
      const targetSections =
        sections && sections.length > 0
          ? sections
          : [
              'subjects',
              'attendance',
              'homework',
              'reminders',
              'calendarEvents',
              'notes',
              'voiceMemos',
              'timerSessions',
            ];
      const setTarget = new Set(targetSections);
      const prev = get().data;
      const now = new Date().toISOString();
      const idsToDelete: string[] = [];

      if (setTarget.has('subjects')) idsToDelete.push(...prev.subjects.map((x) => x.id));
      if (setTarget.has('attendance') || setTarget.has('subjects')) {
        idsToDelete.push(...prev.attendance.map((x) => x.id));
      }
      if (setTarget.has('homework')) idsToDelete.push(...prev.homework.map((x) => x.id));
      if (setTarget.has('reminders')) {
        for (const r of prev.reminders) {
          idsToDelete.push(r.id);
        }
        await cancelAllScheduledNotifications();
      }
      if (setTarget.has('calendarEvents')) idsToDelete.push(...prev.calendarEvents.map((x) => x.id));
      if (setTarget.has('notes')) idsToDelete.push(...prev.notes.map((x) => x.id));
      if (setTarget.has('voiceMemos')) idsToDelete.push(...prev.voiceMemos.map((x) => x.id));
      if (setTarget.has('timerSessions')) idsToDelete.push(...prev.timerSessions.map((x) => x.id));

      commit((cur) => ({
        ...cur,
        subjects: setTarget.has('subjects') ? [] : cur.subjects,
        attendance: setTarget.has('attendance') || setTarget.has('subjects') ? [] : cur.attendance,
        homework: setTarget.has('homework') ? [] : cur.homework,
        reminders: setTarget.has('reminders') ? [] : cur.reminders,
        calendarEvents: setTarget.has('calendarEvents') ? [] : cur.calendarEvents,
        notes: setTarget.has('notes') ? [] : cur.notes,
        voiceMemos: setTarget.has('voiceMemos') ? [] : cur.voiceMemos,
        timerSessions: setTarget.has('timerSessions') ? [] : cur.timerSessions,
        deletedIds: markDeleted(cur, idsToDelete, now),
      }));

      return idsToDelete.length;
    },

    resetAllData: async () => {
      if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      await cancelAllScheduledNotifications();
      await Promise.all([clearAllLocalData(), clearAllSyncMeta(), clearSavedDriveLinks()]);
      const fresh = buildDefaultData();
      set((s) => ({
        data: fresh,
        vaultUnlocked: false,
        activeTab: 'today',
        sync: {
          status: s.sync.isOnline ? 'local_only' : 'offline',
          pendingChanges: 0,
          isOnline: s.sync.isOnline,
          authCompleted: false,
          account: undefined,
          googleClientIdWeb: undefined,
          savedDriveLinks: {},
          redirectUriOverride: 'https://auth.expo.io/@aayushraj23/scholardrive',
        },
      }));
      get().showToast('Factory reset complete. Zero cache & zero accounts left.');
    },
  };
});
