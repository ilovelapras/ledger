// Web build: the service worker (workbox-config.js) keeps the app's files for offline use. `npm run deploy:web`
// publishes a new version with a new build id (scripts/build-web.mjs puts it in index.html and /version.json);
// Check for updates compares the two and has the service worker fetch the new files before restarting.

import Constants from 'expo-constants';

/** The build this page is running, from index.html (missing in `expo start` development). */
function runningBuild(): string | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector('meta[name="ledger-build"]')?.getAttribute('content') || null;
}

export const updatesEnabled = (): boolean =>
  runningBuild() != null && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

/** Wait until a new service worker has finished downloading the files (or a minute has passed). */
function settled(reg: ServiceWorkerRegistration): Promise<void> {
  const worker = reg.installing;
  if (!worker) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 60_000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

export async function checkForUpdate(): Promise<'up-to-date' | 'ready'> {
  let latest: unknown;
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    latest = ((await res.json()) as { build?: unknown }).build;
  } catch {
    throw new Error("Couldn't reach the server. Check your connection.");
  }
  if (typeof latest !== 'string' || latest === runningBuild()) return 'up-to-date';
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) {
    await reg.update();
    await settled(reg);
  }
  return 'ready';
}

export function restartApp(): void {
  window.location.reload();
}

/** "Ledger 1.2.0 · update 10 Nov 2026" (the date this web version was published). */
export function versionLabel(): string {
  const base = `Ledger ${Constants.expoConfig?.version ?? ''}`;
  const build = runningBuild();
  const d = build ? new Date(build) : null;
  return d && !Number.isNaN(d.getTime()) ? `${base} · update ${shortDate(d)}` : base;
}

export function shortDate(d: Date): string {
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${d.getFullYear()}`;
}
