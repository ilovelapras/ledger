// Turns a failed Google Drive request into a sentence for the user (Drive returns JSON like
// {"error":{"code":403,"errors":[{"reason":"storageQuotaExceeded"}],"message":"..."}}).

export type DriveErrorKind = 'storage-full' | 'busy' | 'signed-out' | 'no-access' | 'not-found' | 'google-down' | 'other';

export class DriveError extends Error {
  constructor(
    readonly kind: DriveErrorKind,
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

const MESSAGES: Record<DriveErrorKind, string> = {
  'storage-full': "Your Google account's storage is full. Free up space in Google Drive, Gmail or Photos, then try again.",
  busy: 'Google Drive is busy right now. Try again in a few minutes.',
  'signed-out': 'Signed out of Google. Sign in again under Data storage.',
  'no-access': 'Ledger no longer has access to this Google Drive. Sign in again or use a different Google account.',
  'not-found': 'The copy in Google Drive could not be found. Try again.',
  'google-down': 'Google Drive is having problems. Try again later.',
  other: 'Google Drive could not be reached. Try again later.',
};

function reasons(body: string): string[] {
  try {
    const e = (JSON.parse(body) as { error?: { errors?: { reason?: string }[]; status?: string } }).error;
    return [...(e?.errors ?? []).map((x) => x.reason ?? ''), e?.status ?? ''].filter(Boolean);
  } catch {
    return [];
  }
}

export function driveErrorKind(status: number, body: string): DriveErrorKind {
  const r = reasons(body);
  if (r.includes('storageQuotaExceeded') || /storage quota/i.test(body)) return 'storage-full';
  if (status === 429 || r.some((x) => /rateLimit|RESOURCE_EXHAUSTED/i.test(x))) return 'busy';
  if (status === 401) return 'signed-out';
  if (status === 403) return 'no-access';
  if (status === 404) return 'not-found';
  if (status >= 500) return 'google-down';
  return 'other';
}

export function driveError(status: number, body: string): DriveError {
  const kind = driveErrorKind(status, body);
  return new DriveError(kind, status, MESSAGES[kind]);
}
