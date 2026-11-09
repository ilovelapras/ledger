// Web build: receipt photos live in this browser's IndexedDB (the home-screen app's own storage, kept with the
// database). Same interface as photos.ts: the attachments table stores just the file name. Images need a URL
// synchronously, so every stored photo gets an object URL when the app starts (loadReceiptPhotos, from _layout).

import { Alert } from 'react-native';
import { attachmentFileName } from '../db/attachments';

export const PHOTOS_SUPPORTED = typeof indexedDB !== 'undefined';

const DB_NAME = 'ledger-receipts';
const STORE = 'photos';
/** Longest side after shrinking (the phone app saves at quality 0.6 without resizing; this keeps storage small). */
const MAX_SIDE = 2000;
const QUALITY = 0.7;
/** Shown for a photo that isn't on this device (e.g. taken on another phone, synced rows only). */
const MISSING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const urls = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open photo storage.'));
  });
  return dbPromise;
}

async function request<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = make(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? req.error ?? new Error('Photo storage failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Photo storage failed (storage full?).'));
  });
}

/** Make every stored photo displayable. Called once at start-up, before the first screen renders. */
export async function loadReceiptPhotos(): Promise<void> {
  if (!PHOTOS_SUPPORTED) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const cursor = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return resolve();
        if (typeof c.key === 'string' && c.value instanceof Blob && !urls.has(c.key)) urls.set(c.key, URL.createObjectURL(c.value));
        c.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
  } catch {
    // Photos then show as missing; the books are unaffected.
  }
}

export function receiptUri(stored: string): string {
  const name = attachmentFileName(stored);
  return (name && urls.get(name)) || MISSING;
}

/** Shrink to at most MAX_SIDE and re-encode as JPEG (also turns an iPhone's HEIC into something every browser shows). */
async function shrink(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the photo.'))), 'image/jpeg', QUALITY)
    );
  } finally {
    URL.revokeObjectURL(src);
  }
}

async function save(file: File): Promise<string> {
  let blob: Blob;
  try {
    blob = await shrink(file);
  } catch {
    throw new Error("This photo couldn't be read. Try another one, or take it with the camera.");
  }
  const name = `receipt-${Date.now()}.jpg`;
  await request('readwrite', (s) => s.put(blob, name));
  urls.set(name, URL.createObjectURL(blob));
  return name;
}

/** Take or choose a photo (the browser's own picker: on an iPhone, Take Photo / Photo Library). Call it straight from
 *  the tap: browsers only open the picker during one. Resolves to the stored file name, or null if cancelled. */
export function pickReceiptPhoto(source: 'camera' | 'library'): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'camera') input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    document.body.appendChild(input);
    let settled = false;
    const done = (v: string | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(v);
    };
    input.addEventListener('cancel', () => done(null));
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (!f) return done(null);
      save(f).then(done, (e: unknown) => {
        Alert.alert('Could not save photo', e instanceof Error ? e.message : String(e));
        done(null);
      });
    });
    input.click();
  });
}

export function deletePhotoFile(uri: string): void {
  const name = attachmentFileName(uri);
  if (!name) return;
  const url = urls.get(name);
  if (url) URL.revokeObjectURL(url);
  urls.delete(name);
  void request('readwrite', (s) => s.delete(name)).catch(() => undefined);
}
