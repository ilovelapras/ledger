import { driveError, driveErrorKind } from '../driveErrors';

const body = (reason: string, message = '') => JSON.stringify({ error: { code: 403, message, errors: [{ reason, message }] } });

describe('driveError', () => {
  it('explains a full Google account in a sentence, without the JSON', () => {
    const e = driveError(403, body('storageQuotaExceeded', "The user's Drive storage quota has been exceeded."));
    expect(e.kind).toBe('storage-full');
    expect(e.message).toMatch(/storage is full/);
    expect(e.message).not.toMatch(/[{}]|403/);
  });

  it('recognises the other common failures', () => {
    expect(driveErrorKind(403, body('userRateLimitExceeded'))).toBe('busy');
    expect(driveErrorKind(429, '')).toBe('busy');
    expect(driveErrorKind(401, body('authError'))).toBe('signed-out');
    expect(driveErrorKind(403, body('insufficientPermissions'))).toBe('no-access');
    expect(driveErrorKind(404, body('notFound'))).toBe('not-found');
    expect(driveErrorKind(503, 'Service Unavailable')).toBe('google-down');
    expect(driveErrorKind(400, 'not json')).toBe('other');
  });
});
