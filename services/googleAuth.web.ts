// Google sign-in for the web app (iPhone / iPad / Mac home-screen app). Same interface as googleAuth.ts.
// Sign-in leaves the page for Google's account chooser and comes back to Data storage (REDIRECT_PATH), which calls
// takeRedirectSignIn() to finish. The one-time code is exchanged by the Worker (worker/index.ts, it holds the client
// secret). The refresh token is kept in this browser's storage for this home-screen app only (like the native app's
// SecureStore), so syncing never asks to sign in again; access tokens (1 hour) are refreshed through the Worker.

import Constants from 'expo-constants';
import { authUrl, base64Url, emailFromIdToken, grantedDrive, readRedirect, REDIRECT_PATH, tokenErrorMessage } from '../domain/googleOAuth';
import { releaseDatabase } from './ledgerDb';
import { secureStorage } from './secureStorage';

interface Tokens {
  refreshToken: string;
  accessToken: string | null;
  /** ms since 1970 */
  expiresAt: number;
  email: string;
}

/** Saved before leaving for Google: proves the answer belongs to this sign-in, and holds the PKCE verifier. */
interface Pending {
  state: string;
  verifier: string;
  at: number;
}

const TOKENS_KEY = 'ledger.google';
const PENDING_KEY = 'ledger.google.pending';
const PENDING_MAX_AGE_MS = 30 * 60_000;
const TIMEOUT_MS = 30_000;

function clientId(): string | null {
  const g = (Constants.expoConfig?.extra as { google?: { webClientId?: string } } | undefined)?.google;
  return g?.webClientId || null;
}

export const isGoogleConfigured = (): boolean => clientId() != null && typeof crypto !== 'undefined' && crypto.subtle != null;

function load<T>(key: string): T | null {
  try {
    const raw = secureStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function randomText(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64Url(a);
}

async function post(path: string, body: object): Promise<{ status: number; ok: boolean; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, ok: res.ok, data };
  } catch {
    throw new Error("Couldn't reach Google. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
}

/** Leaves for Google's account chooser. The returned promise never settles: the page is replaced, and Google sends
 *  the user back to Data storage, which finishes the sign-in with takeRedirectSignIn(). */
export async function signInWithGoogle(): Promise<string | null> {
  const id = clientId();
  if (!id) throw new Error('Google sign-in is not set up yet (add the web client id to app.json).');
  const verifier = randomText(48);
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const state = randomText(16);
  // Free the database files first, or the page Google sends the user back to may not be able to open them.
  if (!(await releaseDatabase())) {
    throw new Error("Your latest changes aren't stored on this device yet, so Ledger can't leave for Google. Try again in a moment.");
  }
  secureStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier, at: Date.now() } satisfies Pending));
  window.location.assign(authUrl({ clientId: id, redirectUri: window.location.origin + REDIRECT_PATH, state, codeChallenge: challenge }));
  return new Promise<string | null>(() => undefined);
}

// Whether this page load is Google sending the user back. Read once, before Expo Router touches the address.
const redirect =
  typeof window !== 'undefined' && window.location.pathname === REDIRECT_PATH ? readRedirect(window.location.search) : null;
let completing = redirect != null;
let taken = false;

/** True from page load until the sign-in Google just returned with is finished: syncing waits, so a sync of the
 *  previous account can't run while the tokens change to the new one. */
export const isCompletingSignIn = (): boolean => completing;

/** Finishes a sign-in Google just redirected back with: the account's email, or null (none, or Cancel at Google).
 *  Only the first call gets it. */
export function takeRedirectSignIn(): Promise<string | null> {
  if (!redirect || taken) return Promise.resolve(null);
  taken = true;
  return finishRedirect(redirect).finally(() => {
    completing = false;
  });
}

async function finishRedirect(r: NonNullable<typeof redirect>): Promise<string | null> {
  // The code works once: a reload must not try it again.
  window.history.replaceState(window.history.state, '', REDIRECT_PATH);
  const pending = load<Pending>(PENDING_KEY);
  secureStorage.deleteItem(PENDING_KEY);
  if (!pending || pending.state !== r.state || Date.now() - pending.at > PENDING_MAX_AGE_MS) {
    throw new Error("Couldn't finish signing in to Google. Open Ledger from its home-screen icon and try again.");
  }
  if (r.error) {
    if (r.error === 'access_denied') return null;
    throw new Error(`Google sign-in failed (${r.error}).`);
  }
  const res = await post('/api/google/token', { code: r.code, codeVerifier: pending.verifier });
  const d = res.data;
  if (!res.ok || !d || typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string') {
    throw new Error(tokenErrorMessage(res.status, d));
  }
  if (!grantedDrive(d.scope)) {
    void post('/api/google/revoke', { token: d.refresh_token }).catch(() => undefined);
    throw new Error('Ledger needs permission to use its own hidden Google Drive folder. Sign in again and leave that box ticked.');
  }
  const email = emailFromIdToken(d.id_token);
  if (!email) throw new Error("Google didn't say which account signed in. Try again.");
  const tokens: Tokens = {
    refreshToken: d.refresh_token,
    accessToken: d.access_token,
    expiresAt: Date.now() + Number(d.expires_in ?? 3600) * 1000,
    email,
  };
  secureStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return email;
}

let refreshing: Promise<string | null> | null = null;

/** A valid access token (refreshed through the Worker when it is about to expire); null when signed out or access was revoked. */
export async function getAccessToken(): Promise<string | null> {
  if (!isGoogleConfigured()) return null;
  const t = load<Tokens>(TOKENS_KEY);
  if (!t?.refreshToken) return null;
  if (t.accessToken && Date.now() < t.expiresAt - 60_000) return t.accessToken;
  refreshing ??= refresh(t).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refresh(t: Tokens): Promise<string | null> {
  const res = await post('/api/google/refresh', { refreshToken: t.refreshToken });
  const d = res.data;
  // Revoked (e.g. removed under Google Account → Security) or unused for 6 months: signed out.
  if (d?.error === 'invalid_grant') {
    const cur = load<Tokens>(TOKENS_KEY);
    if (cur?.refreshToken === t.refreshToken) secureStorage.deleteItem(TOKENS_KEY);
    return null;
  }
  if (!res.ok || !d || typeof d.access_token !== 'string') throw new Error(tokenErrorMessage(res.status, d));
  const cur = load<Tokens>(TOKENS_KEY);
  // Signed in to another account meanwhile: that account's token is the one to use.
  if (cur?.refreshToken !== t.refreshToken) return cur?.accessToken ?? null;
  secureStorage.setItem(
    TOKENS_KEY,
    JSON.stringify({ ...cur, accessToken: d.access_token, expiresAt: Date.now() + Number(d.expires_in ?? 3600) * 1000 } satisfies Tokens)
  );
  return d.access_token;
}

/** Drive rejected the token (expired or revoked): drop it so the next getAccessToken refreshes it. */
export async function forgetAccessToken(token: string): Promise<void> {
  const t = load<Tokens>(TOKENS_KEY);
  if (t?.accessToken === token) secureStorage.setItem(TOKENS_KEY, JSON.stringify({ ...t, accessToken: null } satisfies Tokens));
}

export async function signOutOfGoogle(): Promise<void> {
  const t = load<Tokens>(TOKENS_KEY);
  secureStorage.deleteItem(TOKENS_KEY);
  if (t?.refreshToken) await post('/api/google/revoke', { token: t.refreshToken }).catch(() => undefined);
}
