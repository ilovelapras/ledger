import { authUrl, base64Url, emailFromIdToken, grantedDrive, readRedirect, tokenErrorMessage } from '../googleOAuth';

const jwt = (payload: object) => `eyJhbGciOiJSUzI1NiJ9.${base64Url(new TextEncoder().encode(JSON.stringify(payload)))}.sig`;

describe('web Google sign-in helpers', () => {
  it('encodes base64url without padding', () => {
    expect(base64Url(new Uint8Array([251, 255, 191]))).toBe('-_-_');
    expect(base64Url(new Uint8Array([1]))).toBe('AQ');
  });

  it('builds the consent URL with PKCE, offline access and the Drive scope', () => {
    const u = new URL(authUrl({ clientId: 'id.apps', redirectUri: 'https://x.dev/settings/storage', state: 's1', codeChallenge: 'ch' }));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const q = Object.fromEntries(u.searchParams);
    expect(q).toMatchObject({
      client_id: 'id.apps',
      redirect_uri: 'https://x.dev/settings/storage',
      response_type: 'code',
      access_type: 'offline',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      state: 's1',
    });
    expect(q.scope.split(' ')).toEqual(['openid', 'email', 'https://www.googleapis.com/auth/drive.appdata']);
    expect(q.prompt).toContain('consent');
  });

  it('recognises what Google sends back', () => {
    expect(readRedirect('?state=s&code=c&scope=x')).toEqual({ state: 's', code: 'c', error: null });
    expect(readRedirect('?error=access_denied&state=s')).toEqual({ state: 's', code: null, error: 'access_denied' });
    expect(readRedirect('')).toBeNull();
    expect(readRedirect('?code=c')).toBeNull();
    expect(readRedirect('?state=s')).toBeNull();
  });

  it('reads the email from the ID token', () => {
    expect(emailFromIdToken(jwt({ email: 'me@gmail.com', sub: '1' }))).toBe('me@gmail.com');
    expect(emailFromIdToken(jwt({ sub: '1' }))).toBeNull();
    expect(emailFromIdToken('garbage')).toBeNull();
    expect(emailFromIdToken('a.!!!.c')).toBeNull();
    expect(emailFromIdToken(undefined)).toBeNull();
  });

  it('checks that the Drive permission was granted', () => {
    expect(grantedDrive('openid https://www.googleapis.com/auth/drive.appdata email')).toBe(true);
    expect(grantedDrive('openid email')).toBe(false);
    expect(grantedDrive(undefined)).toBe(false);
  });

  it('explains token errors in plain words', () => {
    expect(tokenErrorMessage(503, { error: 'not_configured' })).toMatch(/client secret/);
    expect(tokenErrorMessage(400, { error: 'invalid_grant' })).toMatch(/expired/);
    expect(tokenErrorMessage(401, { error: 'invalid_client' })).toMatch(/client id or secret/);
    expect(tokenErrorMessage(400, { error: 'redirect_uri_mismatch' })).toMatch(/registered/);
    expect(tokenErrorMessage(502, { error: 'google_unreachable' })).toMatch(/not responding/);
    expect(tokenErrorMessage(400, { error: 'x', error_description: 'Bad thing' })).toBe('Google sign-in failed (Bad thing).');
    expect(tokenErrorMessage(418, null)).toBe('Google sign-in failed (HTTP 418).');
  });
});
