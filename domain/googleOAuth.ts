// Google sign-in for the web app (iPhone / iPad / Mac home-screen app): OAuth 2.0 authorization code flow with PKCE,
// by full-page redirect. Popups can't be used: the database needs cross-origin isolation (COOP same-origin), which
// cuts a popup off from the page that opened it. The code is exchanged by the Cloudflare Worker (worker/index.ts),
// which holds the Web client's secret. Pure helpers, shared by the app and the Worker, so they can be tested.

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
/** drive.appdata = a hidden folder only Ledger can see; openid + email name the account on the Data storage screen. */
export const WEB_SCOPES = ['openid', 'email', DRIVE_SCOPE];
/** Google sends the user back to this page (listed under the Web client's "Authorised redirect URIs"). */
export const REDIRECT_PATH = '/settings/storage';

export function base64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function authUrl(p: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'code',
    scope: WEB_SCOPES.join(' '),
    // offline + consent: Google returns a refresh token every time, so syncing never needs another sign-in.
    access_type: 'offline',
    prompt: 'select_account consent',
    code_challenge: p.codeChallenge,
    code_challenge_method: 'S256',
    state: p.state,
  });
  return `${GOOGLE_AUTH_URL}?${q.toString()}`;
}

export interface RedirectParams {
  state: string;
  code: string | null;
  /** e.g. access_denied when the user pressed Cancel at Google. */
  error: string | null;
}

/** The query Google sends back (?code=&state= or ?error=&state=), or null when the URL is not a sign-in redirect. */
export function readRedirect(search: string): RedirectParams | null {
  const q = new URLSearchParams(search);
  const state = q.get('state');
  const code = q.get('code');
  const error = q.get('error');
  if (!state || (!code && !error)) return null;
  return { state, code, error };
}

/** The account's email from the ID token Google returned with the tokens (straight from Google, so not re-verified). */
export function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null;
  const part = idToken.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { email?: unknown };
    return typeof payload.email === 'string' && payload.email.includes('@') ? payload.email : null;
  } catch {
    return null;
  }
}

/** Google lets the user untick a permission on its consent screen; sync needs the Drive one. */
export function grantedDrive(scope: unknown): boolean {
  return typeof scope === 'string' && scope.split(' ').includes(DRIVE_SCOPE);
}

/** A failed token request (from Google via the Worker, or the Worker itself) as a plain sentence. */
export function tokenErrorMessage(status: number, body: unknown): string {
  const b = (body && typeof body === 'object' ? body : {}) as { error?: unknown; error_description?: unknown };
  const error = typeof b.error === 'string' ? b.error : '';
  if (error === 'not_configured') {
    return "Google sign-in isn't finished setting up for the web app yet: the server is missing the Google client secret.";
  }
  if (error === 'invalid_grant') return 'The Google sign-in expired before it finished. Try again.';
  if (error === 'invalid_client' || error === 'unauthorized_client') {
    return 'Google rejected the web app\'s sign-in settings (client id or secret). Check them in Google Cloud and Cloudflare.';
  }
  if (error === 'redirect_uri_mismatch') return "This web address isn't registered for Google sign-in in Google Cloud.";
  if (status >= 500) return 'Google is not responding right now. Try again in a few minutes.';
  const detail = typeof b.error_description === 'string' ? b.error_description : error || `HTTP ${status}`;
  return `Google sign-in failed (${detail}).`;
}
