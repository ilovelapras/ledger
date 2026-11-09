// Google sign-in for Drive sync, using Google's native sign-in (Google no longer allows browser redirects into
// Android apps). Needs a native build (not Expo Go) and, in Google Cloud, an Android OAuth client
// (package + signing SHA-1) plus a Web client whose id goes in app.json -> expo.extra.google.webClientId.
// The web build uses googleAuth.web.ts instead.

import Constants from 'expo-constants';
import { Platform, TurboModuleRegistry } from 'react-native';
import type * as GoogleSignInModule from '@react-native-google-signin/google-signin';

// Expo Go and APKs built before this library was added have no native sign-in module, and importing the
// library there throws at startup. Load it only when the module exists.
const hasNativeModule = TurboModuleRegistry.get('RNGoogleSignin') != null;
const lib = (): typeof GoogleSignInModule =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-google-signin/google-signin') as typeof GoogleSignInModule;

/** drive.appdata = a hidden folder only this app can see. Sign-in itself provides the email. */
const SCOPES = ['https://www.googleapis.com/auth/drive.appdata'];

function clientIds(): { web: string | null; ios: string | null } {
  const g = (Constants.expoConfig?.extra as { google?: { webClientId?: string; iosClientId?: string } } | undefined)?.google;
  return { web: g?.webClientId || null, ios: g?.iosClientId || null };
}

// iOS also needs an iOS client (and its URL scheme built into the app); without one, sign-in would crash.
export const isGoogleConfigured = (): boolean => {
  const ids = clientIds();
  return hasNativeModule && ids.web != null && (Platform.OS !== 'ios' || ids.ios != null);
};

let configured = false;
function configure(): void {
  if (configured) return;
  const ids = clientIds();
  if (!ids.web) throw new Error('Google sign-in is not set up yet (add the web client id to app.json).');
  if (Platform.OS === 'ios' && !ids.ios) throw new Error('Google sign-in is not set up for iPhone yet (add the iOS client id to app.json).');
  lib().GoogleSignin.configure({ webClientId: ids.web, iosClientId: ids.ios ?? undefined, scopes: SCOPES });
  configured = true;
}

/** Opens Google's account chooser. Returns the account's email, or null if the user cancelled. */
export async function signInWithGoogle(): Promise<string | null> {
  if (!hasNativeModule) throw new Error('Google sign-in needs the installed app (it does not work in Expo Go).');
  configure();
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = lib();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Sign out first so the chooser appears and a different account can be picked.
  if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
  try {
    const r = await GoogleSignin.signIn();
    return isSuccessResponse(r) ? r.data.user.email : null;
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return null;
    throw e;
  }
}

/** A valid access token (refreshed by Google Play services); null when signed out or access was revoked. */
export async function getAccessToken(): Promise<string | null> {
  if (!isGoogleConfigured()) return null;
  configure();
  const { GoogleSignin, isErrorWithCode, statusCodes } = lib();
  if (!GoogleSignin.hasPreviousSignIn()) return null;
  try {
    if (!GoogleSignin.getCurrentUser()) {
      const r = await GoogleSignin.signInSilently();
      if (r.type !== 'success') return null;
    }
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    // Only "sign in again" means signed out; a network failure is reported by the caller.
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_REQUIRED) return null;
    throw e;
  }
}

/** Drive rejected the token (expired or revoked): drop it so the next getAccessToken fetches a fresh one. */
export async function forgetAccessToken(token: string): Promise<void> {
  if (!hasNativeModule) return;
  await lib().GoogleSignin.clearCachedAccessToken(token).catch(() => undefined);
}

/** Web only (googleAuth.web.ts): the web sign-in leaves the page and Google redirects back. Native sign-in finishes in place. */
export const isCompletingSignIn = (): boolean => false;
export async function takeRedirectSignIn(): Promise<string | null> {
  return null;
}

export async function signOutOfGoogle(): Promise<void> {
  if (!isGoogleConfigured()) return;
  configure();
  const { GoogleSignin } = lib();
  await GoogleSignin.revokeAccess().catch(() => undefined);
  await GoogleSignin.signOut().catch(() => undefined);
}
