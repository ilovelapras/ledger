// Minimal Google Drive REST client for one JSON file in the app's hidden appDataFolder.

import * as Crypto from 'expo-crypto';
import { driveError } from '../domain/driveErrors';
import type { CloudHead } from '../domain/sync';
import type { Snapshot } from '../db/sync';
import { forgetAccessToken } from './googleAuth';

const FILE_NAME = 'ledger-sync.json';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

interface DriveFile {
  id: string;
  appProperties?: { version?: string; deviceId?: string; updatedAt?: string };
}

const TIMEOUT_MS = 30_000;

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  // Without a timeout a hung request would keep the sync "running" forever and block every later one.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: controller.signal, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  } catch (e) {
    throw controller.signal.aborted ? new Error('Google Drive did not respond. Check your connection.') : e;
  } finally {
    clearTimeout(timer);
  }
  // An expired or revoked token: forget it so the next sync asks Google for a fresh one.
  if (res.status === 401) await forgetAccessToken(token);
  if (!res.ok) throw driveError(res.status, await res.text().catch(() => ''));
  return res;
}

async function findFile(token: string): Promise<DriveFile | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await call(token, `${API}?spaces=appDataFolder&q=${q}&fields=files(id,appProperties)&orderBy=createdTime&pageSize=1`);
  return ((await res.json()) as { files: DriveFile[] }).files[0] ?? null;
}

/** Version info of the cloud copy, without downloading it. */
export async function getCloudHead(token: string): Promise<(CloudHead & { fileId: string }) | null> {
  const f = await findFile(token);
  if (!f) return null;
  const p = f.appProperties ?? {};
  return { fileId: f.id, version: Number(p.version ?? 0), deviceId: p.deviceId ?? '', updatedAt: p.updatedAt ?? '' };
}

export async function downloadSnapshot(token: string, fileId: string): Promise<unknown> {
  return (await call(token, `${API}/${fileId}?alt=media`)).json();
}

/** Create or replace the cloud copy. */
export async function uploadSnapshot(token: string, fileId: string | null, snap: Snapshot): Promise<void> {
  // Random per upload: a fixed boundary typed into a note would cut the upload short.
  const boundary = `ledger_${Crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = {
    name: FILE_NAME,
    ...(fileId ? {} : { parents: ['appDataFolder'] }),
    appProperties: { version: String(snap.version), deviceId: snap.deviceId, updatedAt: snap.updatedAt },
  };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(snap)}\r\n--${boundary}--`;
  await call(token, fileId ? `${UPLOAD}/${fileId}?uploadType=multipart` : `${UPLOAD}?uploadType=multipart`, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}
