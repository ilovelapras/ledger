// Web build: Google Drive sync is not available yet (it needs a separate web sign-in flow).

export const isGoogleConfigured = (): boolean => false;

export async function signInWithGoogle(): Promise<string | null> {
  throw new Error('Google Drive sync is not available in the web version yet.');
}

export async function getAccessToken(): Promise<string | null> {
  return null;
}

export async function forgetAccessToken(_token: string): Promise<void> {}

export async function signOutOfGoogle(): Promise<void> {}
