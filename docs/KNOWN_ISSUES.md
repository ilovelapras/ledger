# Known issues

Platform quirks and the workaround for each.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

## Known Issues
- Web build: `expo-sqlite` web is alpha. `patches/expo-sqlite+58.0.15.patch` (applied by `postinstall`) retries opening the OPFS
  files while a closing page still holds them (a reload or quick relaunch otherwise fails to open the database). The app
  no longer uses expo-sqlite's synchronous calls on the web (2026-11-24): they spin the page until the worker answers and
  give up after 1,000,000 `Atomics.pause()` spins (a few ms on Safari), so saves showed "Sync operation timeout" although
  they went through, and a 30 s wait instead froze the page white for ~1 min on an iPhone reload (apparently Safari's worker
  needs the page's main thread for some OPFS work while that thread sits waiting). The web app now works on an in-memory
  copy and stores it with async calls only (ARCHITECTURE.md "Web app" → Database). Don't add a synchronous expo-sqlite call
  on the web. Only one page can hold the database files: a page Safari keeps frozen after leaving the app (back/forward
  cache) still holds them, so the page Google's sign-in returned to couldn't open the database and stayed white (iPhone,
  2026-11-24). Leaving for Google now releases them first (ARCHITECTURE.md "Web app" → Database); any other trip out of the
  app to another site would need the same. Patch files are LF (`.gitattributes`), or `patch-package` fails on Windows. Playwright's WebKit on Windows
  can't open the database at all ("Backend does not support this operation", also with older builds): test the web build
  in Edge, and Safari on the iPhone. The SDK 57
  one-byte result-length bug is fixed upstream in 58. Only one tab/window can have the database open. Each sync result is capped at 1 MB, so whole-table reads
  use `getAllPaged` (`db/client.ts`). Re-check the patch whenever expo-sqlite is upgraded.
- Web: localStorage loses its latest writes when the browser is killed (2026-12-06: headless Edge lost 8 s and more, Chrome
  on the Android emulator ~1–2 s), while the database file kept every store. Don't rely on localStorage and the database
  agreeing after a kill: the sync state there can be older than the data (BACKLOG "Start here", 2026-12-06). Since
  2026-12-13 the part of the sync state that must match the data is kept in the database (`db/deviceSync.ts`).
- `public/_headers` must send `Cross-Origin-Embedder-Policy: require-corp` (not `credentialless`: Safari ignores it, so the
  iPhone gets no SharedArrayBuffer and the database never opens). It also sends `frame-ancestors 'none'` / `X-Frame-Options: DENY`,
  `nosniff` and `no-referrer` (2026-11-07; no script CSP: inline service-worker script + wasm). Bump `cacheId` in `workbox-config.js`
  when headers change (now `ledger-v3`).
- Web build stand-ins (`*.web.ts`): `services/secureStorage` (localStorage), `share` (share sheet / download), `readPicked` (fetch),
  `photos` (IndexedDB), `googleAuth` (redirect sign-in), `appUpdates` (service worker), `webSetup` (Alert → in-app dialogs,
  `navigator.storage.persist()`). See "Web app (iPhone / iPad / Mac)".
- Workbox `navigateFallbackDenylist` keeps `/api/*` away from the cached `index.html`; `version.json` is in `globIgnores`.
- Windows PowerShell 5.1 does not support `&&`; chain with `;`. For commit messages with quotes use `git commit -F file`.
- Google sign-in needs an APK built with
  `@react-native-google-signin` (`services/googleAuth.ts` loads it only if the native module exists, so Expo Go and older APKs don't crash).
- Existing debit cards that already have their own transactions/initial balance now show their bank's balance instead (their old entries remain in the database, not migrated).
- jest-expo is not used (peer-dep conflict with React Native); tests cover `domain/` and `db/` only.
- `.npmrc` sets `legacy-peer-deps=true`: `@react-native-community/datetimepicker` lists `react-native-windows` (pinned to an older
  React Native) as an optional peer, which otherwise stops `npm install` and EAS Build.
- SDK 58 upgrade (2026-11-01, branch `sdk-58`): `File.write()` is async (awaited in `services/share.ts`); strict React Native types.
  Native change: needs `expo.version` 1.2.0 + new APK and `.ipa` (the 1.1.0 APK gets no OTA updates built on SDK 58).
  The store Expo Go now only runs SDK 58 projects.
- Lesson from v8 (2026-11-01): a migration that has run anywhere, including Expo Go or a local web build, must never be edited;
  add a new one. Editing v8 after Expo Go had run it gave "no such column: t.starred" until v9 repaired it.
- Web dev server (`npx expo start` → web) does not send the COOP/COEP headers on the HTML page, so SQLite fails there. Re-tested on
  SDK 58 (2026-11-13): Metro's `server.enhanceMiddleware` only reaches Metro's own responses (the JS bundle got the headers, the page
  didn't), so that hook was removed from `metro.config.js`. Test the web app with `npm run preview` (or `npm run build:web` + any
  static server that sends `public/_headers`).
- npm 11.18+ skips dependency install scripts until approved: `npm install-scripts ls`. `esbuild` and `workerd` (wrangler's
  runtime) are among them; they are approved in `package.json` → `allowScripts` (pinned to their versions, so approve again
  after either is upgraded: `npm install-scripts approve esbuild workerd`). `@parcel/watcher` is left unapproved (its
  prebuilt binary is used). The root `postinstall` (patch-package) still runs.
- Web tab bar: React Navigation keeps a 28 px box for the tab icon inside a 49 px bar, leaving the label 10 px, and the
  browser cuts off the lower half of the 10 px text. `app/(tabs)/_layout.tsx` gives the icon a 24 px box on the web.
- Web headers: React Navigation's header (the stack's on the web, the tabs' everywhere) puts `headerRight` flush with the
  edge, where the phones' native stack headers add their own margin. The margin is set once per navigator; screens use
  `HeaderAction` for their header buttons.
- This PC has a virtual adapter (192.168.56.1); start Expo with `REACT_NATIVE_PACKAGER_HOSTNAME=<Wi-Fi IP>` (or enter
  `exp://<Wi-Fi IP>:8081` in Expo Go) if the phone can't connect.
- Expo Go's floating "Tools" button can cover the top-right header buttons while developing.
- Android launchers may keep showing the old app icon after a new APK is installed over the old one: remove and re-add the
  home-screen shortcut, or restart the phone (never uninstall the app: that erases the data).
- The icon files are generated from `assets/app-logo.png` (the coin icon, full 1024 square; the Android foreground is the
  same drawn at 86% so the coin stays inside the launcher's round mask, on the `adaptiveIcon.backgroundColor` yellow);
  regenerate all of them together if the logo changes (icon change = new APK).
