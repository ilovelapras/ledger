import { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { startEmptyBooks } from '../db/sync';
import { isCompletingSignIn, signInWithGoogle, takeRedirectSignIn } from '../services/googleAuth';
import { cloudHasBooks, type Resolution } from '../services/sync';
import { loadSyncState, updateSyncState } from '../services/syncState';
import { errorMessage, useMutation } from './useLedger';
import { useSync, useSyncStatus } from './useSync';

/**
 * Connecting Data storage to a Google account. `connect` opens Google's account chooser (which can also pick a
 * different account) and starts syncing to it. The native sign-in finishes in place; the web app's leaves the page
 * for Google and comes back to Data storage, which calls `resumeRedirect` to carry on from the same point.
 */
export function useGoogleConnect(onChange: () => void) {
  const sync = useSync();
  const mutate = useMutation();
  const [signingIn, setSigningIn] = useState(isCompletingSignIn);

  const run = async (step: () => Promise<void>) => {
    setSigningIn(true);
    try {
      await step();
    } catch (e) {
      Alert.alert('Google sign-in failed', errorMessage(e));
    } finally {
      setSigningIn(false);
    }
  };

  /** Signed in to `email`: use that account's books (asking which ones when switching accounts). */
  const finish = async (email: string) => {
    const state = loadSyncState();
    const switching = state.mode === 'gdrive';
    if (email === state.email) {
      updateSyncState({ mode: 'gdrive' });
    } else if (!switching) {
      // First connection: this device's data goes to the account (or the user picks a copy if it has one).
      updateSyncState({ mode: 'gdrive', email, lastVersion: 0, dirty: true });
    } else {
      // Each account has its own books; the previous account's were saved to it before signing in. Ask which books to use.
      updateSyncState({ mode: 'gdrive', email, lastVersion: 0, dirty: false });
      onChange();
      const choice = await askSwitch(email, await cloudHasBooks());
      if (choice === 'empty') {
        if (mutate((d) => (startEmptyBooks(d), true))) router.replace('/onboarding');
        return;
      }
      await sync(choice);
      onChange();
      return;
    }
    onChange();
    await sync();
    onChange();
  };

  const connect = () =>
    run(async () => {
      const state = loadSyncState();
      // Switching accounts: first save unsynced changes to the current one, so they are not lost or carried over.
      if (state.mode === 'gdrive' && state.dirty) {
        const r = await sync();
        // A conflict shows its own "which copy" prompt: settle that first.
        if (r === 'conflict') return;
        if (r !== 'pushed' && r !== 'in-sync') {
          const why = useSyncStatus.getState().error ?? 'Check your connection.';
          if (!(await askSwitchUnsaved(state.email ?? 'Google Drive', why))) return;
        }
      }
      const email = await signInWithGoogle();
      if (email) await finish(email);
    });

  /** Web: Google has just sent the user back here from signing in. */
  const resumeRedirect = () =>
    isCompletingSignIn()
      ? run(async () => {
          const email = await takeRedirectSignIn();
          if (email) await finish(email);
        })
      : Promise.resolve();

  return { connect, resumeRedirect, signingIn };
}

/** The latest changes could not be saved to the current account (e.g. its storage is full): switch anyway? */
function askSwitchUnsaved(email: string, why: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      `Couldn't save to ${email}`,
      `${why}\n\nYour latest changes are not in ${email}. You can still switch: to keep them, choose "Copy this phone's data" ` +
        'for the new account, or make a backup first (More → Backup & restore).',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Switch anyway', onPress: () => resolve(true) },
      ],
      { cancelable: false }
    )
  );
}

/** Switching to another account: 'empty' = start new books, 'local' = this phone's books go to the account, 'cloud' = load the account's. */
function askSwitch(email: string, hasBooks: boolean): Promise<'empty' | Resolution> {
  return new Promise((resolve) => {
    const ask = () =>
      hasBooks
        ? Alert.alert(
            'Switch Google account',
            `${email} already has Ledger data.`,
            [
              { text: 'Load its data', onPress: () => resolve('cloud') },
              { text: "Overwrite it with this phone's data", style: 'destructive', onPress: confirmOverwrite },
            ],
            { cancelable: false }
          )
        : Alert.alert(
            'Switch Google account',
            `${email} has no Ledger data yet.`,
            [
              { text: 'Start empty', onPress: () => resolve('empty') },
              { text: "Copy this phone's data", onPress: () => resolve('local') },
            ],
            { cancelable: false }
          );
    const confirmOverwrite = () =>
      Alert.alert(
        'Are you sure?',
        `The data in ${email} is replaced by this phone's data. This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: ask },
          { text: 'Overwrite', style: 'destructive', onPress: () => resolve('local') },
        ],
        { cancelable: false }
      );
    ask();
  });
}
