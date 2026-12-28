import { PersistedData } from '../types/models';

/**
 * Deterministic timestamp-based merge WITH deletion tombstones (`deletedIds`)
 * and field-level `settings` merging.
 * Deleted items never resurrect from Google Drive, and offline edits from multiple
 * devices merge cleanly into ONE single `db_sync.json`!
 */
export function mergePersistedData(local: PersistedData, remote: PersistedData): {
  merged: PersistedData;
  hadConflict: boolean;
} {
  const localTime = new Date(local.updatedAt || 0).getTime();
  const remoteTime = new Date(remote.updatedAt || 0).getTime();
  let hadConflict = false;

  // Merge deletion tombstones (keep latest deletion timestamp per ID, prune > 30 days old)
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const mergedDeletedIds: Record<string, string> = {};
  const addTombstones = (src?: Record<string, string>) => {
    if (!src) return;
    for (const [id, iso] of Object.entries(src)) {
      const ts = new Date(iso).getTime();
      if (!ts || ts < cutoff) continue;
      const prevTs = mergedDeletedIds[id] ? new Date(mergedDeletedIds[id]).getTime() : 0;
      if (ts >= prevTs) mergedDeletedIds[id] = iso;
    }
  };
  addTombstones(remote.deletedIds);
  addTombstones(local.deletedIds);

  function mergeById<T extends { id: string; updatedAt?: string; createdAt?: string; completedAt?: string }>(
    a: T[],
    b: T[]
  ): T[] {
    const map = new Map<string, T>();
    const stampOf = (item: T) => new Date(item.updatedAt || item.completedAt || item.createdAt || 0).getTime();
    for (const item of b) map.set(item.id, item);
    for (const item of a) {
      const prev = map.get(item.id);
      if (prev && stampOf(item) !== stampOf(prev) && JSON.stringify(item) !== JSON.stringify(prev)) {
        hadConflict = true;
      }
      if (!prev || stampOf(item) >= stampOf(prev)) {
        map.set(item.id, item);
      }
    }
    const result: T[] = [];
    for (const item of map.values()) {
      const deletedIso = mergedDeletedIds[item.id];
      if (deletedIso && new Date(deletedIso).getTime() >= stampOf(item)) {
        continue;
      }
      result.push(item);
    }
    return result;
  }

  // Field-level settings merge so changing theme on one device never overwrites PIN/sound on another.
  const mergedSettings = { ...remote.settings } as Record<string, unknown>;
  const mergedSettingsUpdatedAt: Record<string, string> = { ...(remote.settingsUpdatedAt || {}) };
  const settingKeys = new Set([
    ...Object.keys(remote.settings || {}),
    ...Object.keys(local.settings || {}),
  ]);
  for (const key of settingKeys) {
    const rIso = remote.settingsUpdatedAt?.[key] || remote.updatedAt;
    const lIso = local.settingsUpdatedAt?.[key] || local.updatedAt;
    const rTs = new Date(rIso || 0).getTime();
    const lTs = new Date(lIso || 0).getTime();
    if (lTs >= rTs && key in (local.settings || {})) {
      mergedSettings[key] = (local.settings as unknown as Record<string, unknown>)[key];
      if (lIso) mergedSettingsUpdatedAt[key] = lIso;
    } else if (rIso) {
      mergedSettingsUpdatedAt[key] = rIso;
    }
  }

  const mergedOwnerDriveLink = (() => {
    const localLink = local.ownerDriveLink;
    const remoteLink = remote.ownerDriveLink;
    if (!localLink) return remoteLink;
    if (!remoteLink) return localLink;
    const lTs = new Date(localLink.lastSyncedAt || local.updatedAt || 0).getTime();
    const rTs = new Date(remoteLink.lastSyncedAt || remote.updatedAt || 0).getTime();
    return lTs >= rTs ? { ...remoteLink, ...localLink } : { ...localLink, ...remoteLink };
  })();

  const merged: PersistedData = {
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion),
    updatedAt: new Date(Math.max(localTime, remoteTime, Date.now())).toISOString(),
    settings: mergedSettings as unknown as PersistedData['settings'],
    settingsUpdatedAt: mergedSettingsUpdatedAt,
    ...(mergedOwnerDriveLink ? { ownerDriveLink: mergedOwnerDriveLink } : {}),
    subjects: mergeById(local.subjects, remote.subjects),
    attendance: mergeById(local.attendance, remote.attendance),
    homework: mergeById(local.homework, remote.homework),
    reminders: mergeById(local.reminders, remote.reminders),
    calendarEvents: mergeById(local.calendarEvents, remote.calendarEvents),
    notes: mergeById(local.notes, remote.notes),
    voiceMemos: mergeById(local.voiceMemos, remote.voiceMemos),
    vaultDocs: mergeById(local.vaultDocs, remote.vaultDocs),
    timerSessions: mergeById(local.timerSessions, remote.timerSessions),
    deletedIds: mergedDeletedIds,
  };

  return { merged, hadConflict };
}
