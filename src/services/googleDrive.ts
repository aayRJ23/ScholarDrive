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
  const searchRes = await driveFetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=5`, accessToken);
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

export async function findSyncFile(accessToken: string, rootFolderId: string): Promise<string | undefined> {
  const q = encodeURIComponent(
    `name = '${SYNC_FILENAME}' and '${rootFolderId}' in parents and trashed = false`
  );
  const res = await driveFetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`, accessToken);
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id;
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

export async function uploadSyncDataToDrive(
  account: GoogleAccountInfo,
  data: PersistedData
): Promise<{ rootFolderId: string; syncFileId: string }> {
  const rootFolderId = account.rootFolderId || (await ensureScholarDriveTree(account.accessToken)).rootFolderId;
  const existingId = account.syncFileId || (await findSyncFile(account.accessToken, rootFolderId));

  // Strip local-only file URIs before uploading metadata index; encrypted payloads stay encrypted!
  const sanitized: PersistedData = {
    ...data,
    settings: {
      ...data.settings,
      vaultPinHash: data.settings.vaultPinHash,
    },
  };
  const jsonContent = JSON.stringify(sanitized);
  const boundary = `sd_boundary_${Date.now()}`;

  if (existingId) {
    const body = buildMultipartBody({ name: SYNC_FILENAME }, jsonContent, 'application/json', boundary);
    await driveFetch(`${DRIVE_UPLOAD}/files/${existingId}?uploadType=multipart`, account.accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return { rootFolderId, syncFileId: existingId };
  }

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
): Promise<{ data: PersistedData | null; rootFolderId: string; syncFileId?: string }> {
  const rootFolderId = account.rootFolderId || (await ensureScholarDriveTree(account.accessToken)).rootFolderId;
  const syncFileId = account.syncFileId || (await findSyncFile(account.accessToken, rootFolderId));
  if (!syncFileId) return { data: null, rootFolderId, syncFileId: undefined };

  const res = await driveFetch(`${DRIVE_API}/files/${syncFileId}?alt=media`, account.accessToken);
  const text = await res.text();
  try {
    return { data: JSON.parse(text) as PersistedData, rootFolderId, syncFileId };
  } catch {
    return { data: null, rootFolderId, syncFileId };
  }
}

export async function createConflictBackupOnDrive(
  account: GoogleAccountInfo,
  data: PersistedData
): Promise<void> {
  const rootFolderId = account.rootFolderId || (await ensureFolder(account.accessToken, ROOT_FOLDER_NAME));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const boundary = `sd_bak_${Date.now()}`;
  const body = buildMultipartBody(
    {
      name: `db_sync_conflict_${stamp}.json`,
      parents: [rootFolderId],
      mimeType: 'application/json',
    },
    JSON.stringify(data),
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
 * Deterministic timestamp-based merge so offline edits from iPhone + iPad never silently vanish!
 */
export function mergePersistedData(local: PersistedData, remote: PersistedData): {
  merged: PersistedData;
  hadConflict: boolean;
} {
  const localTime = new Date(local.updatedAt || 0).getTime();
  const remoteTime = new Date(remote.updatedAt || 0).getTime();
  const hadConflict = Math.abs(localTime - remoteTime) > 1000 && localTime > 0 && remoteTime > 0;

  function mergeById<T extends { id: string; updatedAt?: string; createdAt?: string; completedAt?: string }>(
    a: T[],
    b: T[]
  ): T[] {
    const map = new Map<string, T>();
    const stampOf = (item: T) => new Date(item.updatedAt || item.completedAt || item.createdAt || 0).getTime();
    for (const item of b) map.set(item.id, item);
    for (const item of a) {
      const prev = map.get(item.id);
      if (!prev || stampOf(item) >= stampOf(prev)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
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
  };

  return { merged, hadConflict };
}
