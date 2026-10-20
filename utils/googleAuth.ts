// Google sign-in (OAuth code flow with PKCE) for a native app, then token storage and refresh.
// Needs the OAuth client ids in app.json -> expo.extra.google; see CLAUDE.md "Cloud storage".

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';
import { secureStorage } from './secureStorage';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

const DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};
/** drive.appdata = a hidden folder only this app can see; email = to show which account is connected. */
const SCOPES = ['https://www.googleapis.com/auth/drive.appdata', 'email'];
const TOKENS_KEY = 'ledger.google.tokens';

interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

function clientId(): string | null {
  const g = (Constants.expoConfig?.extra as { google?: { iosClientId?: string; androidClientId?: string } } | undefined)?.google;
  // The web build has no OAuth client yet, so Drive sync shows as not set up there.
  return (Platform.OS === 'ios' ? g?.iosClientId : Platform.OS === 'android' ? g?.androidClientId : null) || null;
}

/** Google's native-app redirect: the reversed iOS client id, or the Android package name. */
function redirectUri(id: string): string {
  if (Platform.OS === 'ios') return `com.googleusercontent.apps.${id.replace('.apps.googleusercontent.com', '')}:/oauthredirect`;
  return `${Constants.expoConfig?.android?.package ?? ''}:/oauthredirect`;
}

export const isGoogleConfigured = (): boolean => clientId() != null;

function readTokens(): Tokens | null {
  try {
    const raw = secureStorage.getItem(TOKENS_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

/** Google refused the request (e.g. the refresh token was revoked), as opposed to a network failure. */
class AuthRejected extends Error {}

async function tokenRequest(body: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  const res = await fetch(DISCOVERY.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  const json = await res.json();
  if (!res.ok) throw new AuthRejected(json.error_description ?? json.error ?? `Google sign-in failed (${res.status})`);
  return json;
}

async function fetchEmail(accessToken: string): Promise<string | null> {
  const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } });
  return res.ok ? ((await res.json()) as { email?: string }).email ?? null : null;
}

/** Opens Google's account chooser. Returns the account's email, or null if the user cancelled. */
export async function signInWithGoogle(): Promise<string | null> {
  const id = clientId();
  if (!id) throw new Error('Google sign-in is not set up yet (add the OAuth client ids to app.json).');
  const uri = redirectUri(id);
  const request = new AuthSession.AuthRequest({
    clientId: id,
    redirectUri: uri,
    scopes: SCOPES,
    usePKCE: true,
    // select_account lets the user pick (or add) a different Google account each time.
    extraParams: { prompt: 'select_account' },
  });
  const result = await request.promptAsync(DISCOVERY);
  if (result.type !== 'success') return null;
  const t = await tokenRequest({
    client_id: id,
    code: result.params.code,
    code_verifier: request.codeVerifier ?? '',
    redirect_uri: uri,
    grant_type: 'authorization_code',
  });
  const tokens: Tokens = { accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiresAt: Date.now() + t.expires_in * 1000 };
  secureStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return fetchEmail(t.access_token);
}

/** A valid access token, refreshed if needed; null when signed out or the sign-in expired. */
export async function getAccessToken(): Promise<string | null> {
  const t = readTokens();
  const id = clientId();
  if (!t || !id) return null;
  if (t.expiresAt - 60_000 > Date.now()) return t.accessToken;
  if (!t.refreshToken) return null;
  try {
    const r = await tokenRequest({ client_id: id, refresh_token: t.refreshToken, grant_type: 'refresh_token' });
    const next: Tokens = { accessToken: r.access_token, refreshToken: r.refresh_token ?? t.refreshToken, expiresAt: Date.now() + r.expires_in * 1000 };
    secureStorage.setItem(TOKENS_KEY, JSON.stringify(next));
    return next.accessToken;
  } catch (e) {
    // A network failure is reported by the caller; only a refusal means the user has to sign in again.
    if (e instanceof AuthRejected) return null;
    throw e;
  }
}

export async function signOutOfGoogle(): Promise<void> {
  const t = readTokens();
  secureStorage.deleteItem(TOKENS_KEY);
  if (t) fetch(`${DISCOVERY.revocationEndpoint}?token=${encodeURIComponent(t.refreshToken ?? t.accessToken)}`, { method: 'POST' }).catch(() => {});
}
