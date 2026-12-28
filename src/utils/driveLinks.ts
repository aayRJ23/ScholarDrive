import { SavedDriveLink } from '../types/models';

export function normalizeAccountEmail(email?: string): string {
  return (email || '').trim().toLowerCase();
}

export function getDriveLinkForEmail(
  registry: Record<string, SavedDriveLink> | undefined,
  email?: string
): SavedDriveLink | undefined {
  const key = normalizeAccountEmail(email);
  if (!key || !registry) return undefined;
  return registry[key];
}

export function upsertDriveLinkForEmail(
  registry: Record<string, SavedDriveLink> | undefined,
  email: string,
  link: SavedDriveLink
): Record<string, SavedDriveLink> {
  const key = normalizeAccountEmail(email);
  if (!key) return { ...(registry || {}) };
  const prev = registry?.[key];
  return {
    ...(registry || {}),
    [key]: {
      clientId: link.clientId.trim() || prev?.clientId || '',
      rootFolderId: link.rootFolderId ?? prev?.rootFolderId,
      syncFileId: link.syncFileId ?? prev?.syncFileId,
      lastSyncedAt: link.lastSyncedAt ?? prev?.lastSyncedAt,
    },
  };
}

export function removeDriveLinkForEmail(
  registry: Record<string, SavedDriveLink> | undefined,
  email?: string
): Record<string, SavedDriveLink> {
  const next = { ...(registry || {}) };
  const key = normalizeAccountEmail(email);
  if (key) delete next[key];
  return next;
}

/**
 * Merges two per-email Drive link registries without ever overwriting a non-empty
 * `clientId`, `rootFolderId`, or `syncFileId` with an empty/missing value.
 */
export function mergeDriveLinkRegistries(
  base: Record<string, SavedDriveLink> | undefined,
  incoming: Record<string, SavedDriveLink> | undefined
): Record<string, SavedDriveLink> {
  const out: Record<string, SavedDriveLink> = {};
  const apply = (src?: Record<string, SavedDriveLink>) => {
    if (!src) return;
    for (const [rawEmail, link] of Object.entries(src)) {
      const key = normalizeAccountEmail(rawEmail);
      if (!key || !link) continue;
      const prev = out[key];
      out[key] = {
        clientId: (link.clientId || '').trim() || prev?.clientId || '',
        rootFolderId: link.rootFolderId || prev?.rootFolderId,
        syncFileId: link.syncFileId || prev?.syncFileId,
        lastSyncedAt: link.lastSyncedAt || prev?.lastSyncedAt,
      };
    }
  };
  apply(base);
  apply(incoming);
  return out;
}
