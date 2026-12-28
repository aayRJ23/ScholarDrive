import * as FileSystem from 'expo-file-system/legacy';
import { GoogleAccountInfo, PersistedData } from '../types/models';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const ROOT_FOLDER_NAME = 'ScholarDrive';
const SYNC_FILENAME = 'db_sync.json';

export const GOOGLE_DRIVE_SCOPES = [
  'openid',
  'profile',
  'email',
  'https://www.googleapis.com/auth/drive.file', // Least-privilege scope — easy verification!
];

async function driveFetch(url: string, accessToken: string, options: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google Drive API error (${res.status}): ${body.slice(0, 180)}`);
  }
  return res;
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<{
  email: string;
  name: string;
  picture?: string;
}> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('Could not fetch Google profile.');
  const json = (await res.json()) as { email?: string; name?: string; picture?: string };
  return {
    email: json.email || 'unknown@gmail.com',
    name: json.name || 'ScholarDrive User',
    picture: json.picture,
  };
}

export async function ensureFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const qParts = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    'trashed = false',
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);
  const q = encodeURIComponent(qParts.join(' and '));
  // Always pick the oldest matching folder deterministically so we never spawn duplicate folders.
  const searchRes = await driveFetch(
    `${DRIVE_API}/files?q=${q}&orderBy=createdTime&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: { id: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function ensureScholarDriveTree(accessToken: string): Promise<{
  rootFolderId: string;
  coursesFolderId: string;
  voiceFolderId: string;
  vaultFolderId: string;
}> {
  const rootFolderId = await ensureFolder(accessToken, ROOT_FOLDER_NAME);
  const [coursesFolderId, voiceFolderId, vaultFolderId] = await Promise.all([
    ensureFolder(accessToken, 'Courses', rootFolderId),
    ensureFolder(accessToken, 'VoiceMemos', rootFolderId),
    ensureFolder(accessToken, 'Vault_Encrypted', rootFolderId),
  ]);
  return { rootFolderId, coursesFolderId, voiceFolderId, vaultFolderId };
}

async function findFilesInFolder(
  accessToken: string,
  rootFolderId: string,
  filename: string
): Promise<{ id: string }[]> {
  const q = encodeURIComponent(
    `name = '${filename.replace(/'/g, "\\'")}' and '${rootFolderId}' in parents and trashed = false`
  );
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)&pageSize=20`,
    accessToken
  );
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files || [];
}

async function findFileInFolder(
  accessToken: string,
  rootFolderId: string,
  filename: string
): Promise<string | undefined> {
  const files = await findFilesInFolder(accessToken, rootFolderId, filename);
  // If duplicate files with the exact same name ever exist inside ScholarDrive/, keep newest & trash extras.
  if (files.length > 1) {
    for (const extra of files.slice(1)) {
      driveFetch(`${DRIVE_API}/files/${extra.id}`, accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      }).catch(() => {});
    }
  }
  return files[0]?.id;
}

export async function findSyncFile(accessToken: string, rootFolderId: string): Promise<string | undefined> {
  return findFileInFolder(accessToken, rootFolderId, SYNC_FILENAME);
}

function buildMultipartBody(metadata: Record<string, unknown>, content: string, contentType: string, boundary: string): string {
  return (
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`
  );
}

/**
 * Always updates the single `My Drive/ScholarDrive/db_sync.json` file IN PLACE via `PATCH` media upload.
 * Zero duplicate files are ever created on edit or sync!
 */
export async function uploadSyncDataToDrive(
  account: GoogleAccountInfo,
  data: PersistedData
): Promise<{ rootFolderId: string; syncFileId: string }> {
  const rootFolderId = account.rootFolderId || (await ensureScholarDriveTree(account.accessToken)).rootFolderId;
  const existingId = account.syncFileId || (await findSyncFile(account.accessToken, rootFolderId));

  // Encrypted vault payloads stay encrypted inside db_sync.json.
  const jsonContent = JSON.stringify(data);

  if (existingId) {
    await driveFetch(`${DRIVE_UPLOAD}/files/${existingId}?uploadType=media`, account.accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: jsonContent,
    });
    return { rootFolderId, syncFileId: existingId };
  }

  const boundary = `sd_boundary_${Date.now()}`;
  const body = buildMultipartBody(
    { name: SYNC_FILENAME, parents: [rootFolderId], mimeType: 'application/json' },
    jsonContent,
    'application/json',
    boundary
  );
  const res = await driveFetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`, account.accessToken, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const created = (await res.json()) as { id: string };
  return { rootFolderId, syncFileId: created.id };
}

export async function downloadSyncDataFromDrive(
  account: GoogleAccountInfo
): Promise<{ data: PersistedData | null; rootFolderId: string; syncFileId?: string; parseError?: boolean }> {
  const rootFolderId = account.rootFolderId || (await ensureScholarDriveTree(account.accessToken)).rootFolderId;
  const syncFileId = account.syncFileId || (await findSyncFile(account.accessToken, rootFolderId));
  if (!syncFileId) return { data: null, rootFolderId, syncFileId: undefined };

  const res = await driveFetch(`${DRIVE_API}/files/${syncFileId}?alt=media`, account.accessToken);
  const text = await res.text();
  try {
    return { data: JSON.parse(text) as PersistedData, rootFolderId, syncFileId };
  } catch {
    return { data: null, rootFolderId, syncFileId, parseError: true };
  }
}

const BACKUP_FILENAME = 'db_sync_backup.json';

/**
 * Overwrites a SINGLE `db_sync_backup.json` inside `ScholarDrive/` (used only for corrupt JSON recovery).
 */
export async function saveSingleBackupOnDrive(
  account: GoogleAccountInfo,
  data: PersistedData
): Promise<void> {
  const rootFolderId = account.rootFolderId || (await ensureFolder(account.accessToken, ROOT_FOLDER_NAME));
  const existingBackupId = await findFileInFolder(account.accessToken, rootFolderId, BACKUP_FILENAME);
  const jsonContent = JSON.stringify(data);

  if (existingBackupId) {
    await driveFetch(`${DRIVE_UPLOAD}/files/${existingBackupId}?uploadType=media`, account.accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: jsonContent,
    });
    return;
  }

  const boundary = `sd_bak_${Date.now()}`;
  const body = buildMultipartBody(
    {
      name: BACKUP_FILENAME,
      parents: [rootFolderId],
      mimeType: 'application/json',
    },
    jsonContent,
    'application/json',
    boundary
  );
  await driveFetch(`${DRIVE_UPLOAD}/files?uploadType=multipart`, account.accessToken, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

/**
 * Moves any old legacy `db_sync_conflict_*.json` files created by earlier versions to Drive Trash.
 * Because we use least-privilege `drive.file` scope, this can ONLY see ScholarDrive-created files.
 */
export async function cleanupLegacyConflictFiles(
  account: GoogleAccountInfo
): Promise<{ rootFolderId: string; trashedCount: number }> {
  const rootFolderId = account.rootFolderId || (await ensureFolder(account.accessToken, ROOT_FOLDER_NAME));
  const q = encodeURIComponent(`name contains 'db_sync_conflict_' and trashed = false`);
  let pageToken: string | undefined;
  let trashedCount = 0;

  do {
    const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await driveFetch(
      `${DRIVE_API}/files?q=${q}&fields=nextPageToken,files(id,name)&pageSize=100${tokenPart}`,
      account.accessToken
    );
    const json = (await res.json()) as { nextPageToken?: string; files?: { id: string; name: string }[] };
    const files = json.files || [];
    for (const file of files) {
      await driveFetch(`${DRIVE_API}/files/${file.id}`, account.accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      }).catch(() => {});
      trashedCount++;
    }
    pageToken = json.nextPageToken;
  } while (pageToken);

  return { rootFolderId, trashedCount };
}

/**
 * Uploads any real local binary file (PDF, photo, whiteboard scan, voice memo, Vault document)
 * straight into `My Drive/ScholarDrive/<subfolder>/` via multipart upload.
 */
export async function uploadBinaryFileToDrive(
  account: GoogleAccountInfo,
  opts: {
    localUri: string;
    fileName: string;
    mimeType: string;
    subfolder: 'Courses' | 'VoiceMemos' | 'Vault_Encrypted';
    existingFileId?: string;
  }
): Promise<{ driveFileId: string; folderId: string; rootFolderId: string }> {
  const tree = await ensureScholarDriveTree(account.accessToken);
  const folderId =
    opts.subfolder === 'VoiceMemos'
      ? tree.voiceFolderId
      : opts.subfolder === 'Vault_Encrypted'
        ? tree.vaultFolderId
        : tree.coursesFolderId;

  const base64Data = await FileSystem.readAsStringAsync(opts.localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const safeName = opts.fileName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 140) || `file_${Date.now()}`;
  const boundary = `sd_bin_${Date.now()}`;
  const metadata = opts.existingFileId
    ? { name: safeName }
    : { name: safeName, parents: [folderId], mimeType: opts.mimeType };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${opts.mimeType || 'application/octet-stream'}\r\n` +
    `Content-Transfer-Encoding: base64\r\n\r\n` +
    `${base64Data}\r\n` +
    `--${boundary}--`;

  if (opts.existingFileId) {
    await driveFetch(`${DRIVE_UPLOAD}/files/${opts.existingFileId}?uploadType=multipart`, account.accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return { driveFileId: opts.existingFileId, folderId, rootFolderId: tree.rootFolderId };
  }

  const res = await driveFetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`, account.accessToken, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const created = (await res.json()) as { id: string };
  return { driveFileId: created.id, folderId, rootFolderId: tree.rootFolderId };
}

/**
 * Downloads a binary file from Google Drive to the local app cache so users can open/preview/share on any device.
 */
export async function downloadBinaryFileFromDrive(
  account: GoogleAccountInfo,
  driveFileId: string,
  fileName: string
): Promise<string> {
  const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || `drive_${driveFileId}`;
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  const targetUri = `${baseDir}sd_${driveFileId.slice(0, 10)}_${safeName}`;
  const result = await FileSystem.downloadAsync(
    `${DRIVE_API}/files/${driveFileId}?alt=media`,
    targetUri,
    { headers: { Authorization: `Bearer ${account.accessToken}` } }
  );
  if (result.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Download failed (${result.status})`);
  }
  return result.uri;
}

/**
 * Permanently deletes all ScholarDrive-created files AND the `ScholarDrive` folder tree from Google Drive.
 * Safe by design: least-privilege `drive.file` scope ONLY exposes files created by ScholarDrive itself.
 */
export async function deleteAllScholarDriveDataFromDrive(
  account: GoogleAccountInfo
): Promise<{ deletedCount: number }> {
  const deleteOrTrash = async (id: string) => {
    try {
      await driveFetch(`${DRIVE_API}/files/${id}`, account.accessToken, { method: 'DELETE' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') throw err;
      await driveFetch(`${DRIVE_API}/files/${id}`, account.accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      }).catch(() => {});
    }
  };

  const listAll = async (query: string): Promise<{ id: string; name: string; mimeType?: string }[]> => {
    const out: { id: string; name: string; mimeType?: string }[] = [];
    let pageToken: string | undefined;
    const encoded = encodeURIComponent(query);
    do {
      const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await driveFetch(
        `${DRIVE_API}/files?q=${encoded}&fields=nextPageToken,files(id,name,mimeType)&pageSize=100${tokenPart}`,
        account.accessToken
      );
      const json = (await res.json()) as {
        nextPageToken?: string;
        files?: { id: string; name: string; mimeType?: string }[];
      };
      out.push(...(json.files || []));
      pageToken = json.nextPageToken;
    } while (pageToken);
    return out;
  };

  let deletedCount = 0;
  const seenFiles = new Set<string>();
  const foldersToDelete: string[] = [];

  // 1. Find all ScholarDrive root folders & delete everything inside them first
  const rootFolders = await listAll(
    `name = '${ROOT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  for (const folder of rootFolders) {
    const children = await listAll(`'${folder.id}' in parents and trashed = false`);
    for (const child of children) {
      if (child.mimeType === 'application/vnd.google-apps.folder') {
        const grandChildren = await listAll(`'${child.id}' in parents and trashed = false`);
        for (const gc of grandChildren) {
          if (!seenFiles.has(gc.id)) {
            await deleteOrTrash(gc.id);
            seenFiles.add(gc.id);
            deletedCount++;
          }
        }
        foldersToDelete.push(child.id);
      } else if (!seenFiles.has(child.id)) {
        await deleteOrTrash(child.id);
        seenFiles.add(child.id);
        deletedCount++;
      }
    }
    foldersToDelete.push(folder.id);
  }

  // 2. Also remove any stray ScholarDrive sync/backup/conflict files created outside the folder
  const strayFiles = await listAll(
    `(name = '${SYNC_FILENAME}' or name = '${BACKUP_FILENAME}' or name contains 'db_sync_conflict_') and trashed = false`
  );
  for (const file of strayFiles) {
    if (!seenFiles.has(file.id)) {
      await deleteOrTrash(file.id);
      seenFiles.add(file.id);
      deletedCount++;
    }
  }

  // 3. Finally delete subfolders and root `ScholarDrive` folder(s)
  for (const fid of foldersToDelete) {
    if (!seenFiles.has(fid)) {
      await deleteOrTrash(fid);
      seenFiles.add(fid);
      deletedCount++;
    }
  }

  return { deletedCount };
}

/**
 * Deterministic timestamp-based merge WITH deletion tombstones (`deletedIds`).
 * Deleted items never resurrect from Google Drive, and offline edits from multiple devices merge cleanly
 * into ONE single `db_sync.json`!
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
    // Drop any item that was deleted at or after its last update!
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

  const newerSettings = localTime >= remoteTime ? local.settings : remote.settings;
  const merged: PersistedData = {
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion),
    updatedAt: new Date(Math.max(localTime, remoteTime, Date.now())).toISOString(),
    settings: newerSettings,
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
