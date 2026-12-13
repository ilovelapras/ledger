# Changelog

Every session and release, oldest first. Add a line when a change is finished.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

## Progress So Far
- [x] Double-entry engine with integer cents, multi-currency, audit trail, backup (v1)
- [x] Schema v2 + Money Manager features: categories with icons, account groups, initial balances, card cycle,
      repeat, instalments, favourites, budgets, photos, passcode/Face ID, month/week start
- [x] Screens: Trans. (5 views + search), Stats (pie/budget/note + drill-down), Accounts, More, entry form
- [x] Credit Card / Debit Card accounts mapped to a bank (mandatory), Cards dropdown on the Accounts tab, debit cards mirror their bank
- [x] Storage choice (device / Google Drive) and sync engine; sign-in moved to native Google sign-in; verified against real Google on Android 2026-10-23
- [x] Code-health phases 1–2: atomic multi-step writes (`inTransaction`), sync races/timeouts/signed-out error, safe restore
      (balance check, old-backup upgrade, newer-DB guard), receipt photos stored by file name, schema v3 indexes, paged whole-table reads
- [x] Restore from backup fixed (picked files outside the sandbox are read via legacy API / fetch)
- [x] Android APK 1.0.0 (EAS `preview`, build 5fca29e5…, 2026-10-20) — first APK, without the Google sign-in native module;
      superseded by 1.1.0 (see Release 1.1.0 below). `eas update` targets the app version (runtime 1.1.0 now)
- [x] iPhone web app (PWA) live at https://ledger-aerodactyl21.looiskylar.workers.dev (offline service worker, Add to Home Screen)
- [x] Repo private on GitHub; default branch `main` (renamed from `master` 2026-11-01); `ledger-app` = working branch
- [x] `npx tsc --noEmit` clean; Android + web bundles export
- [x] User-testing round 1 (2026-10-20) fixed: keypad/footer clear the phone's bottom bar (safe-area inset; the hidden bottom row
      held the decimal point), card due date + investment maturity shown mid-row on the Accounts tab, Utilities/Insurance/Praying
      main categories, Joint Account group, investments with optional bank + maturity date, date picker works on the web,
      web DB open retries while a closing page still holds the OPFS files (patch)
- [x] Round 1b: bank-linked investments listed under their bank, group "Accounts" renamed "Personal Account", default
      Joint Account + Debit Card in fresh books
- [x] Round 2 (2026-10-20): Singapore bank logos, banks with multi-currency accounts (schema v5), cards listed only under
      their bank, + beside every section, Pay button + Pay screen for credit cards
- [x] Round 3: investment platforms with logos (schema v6), "Initial balance / Principal amount", household/personal
      expenses + Trans. filter; 110 tests
- [x] Round 4 (2026-10-21): no default credit card (schema v7 removes an unused one), All / Household / Personal filter on
      Stats, Budget, Note and the category drill-down; 113 tests
- [x] Release 1.1.0 (2026-10-21): rounds 1–4 committed and pushed to `master`; new Android APK (app version 1.1.0, includes
      the Google sign-in native module — Drive stays off until `webClientId` is set); web app redeployed
- [x] iPhone web app fix (2026-10-22): COEP `require-corp` (Safari ignores `credentialless`); loans must be linked to a
      bank account and are listed under it with cards and investments; 114 tests
- [x] Round 5 (2026-10-22/23): Google Cloud set up (project "Ledger", in production, Web client id in `app.json`, privacy page
      `public/privacy.html`), Drive sign-in works on Android; new app icon (`assets/app-logo.png` cropped to the red tile:
      `assets/icon.png`, adaptive foreground on `#5C0C12`, favicon, `public/icon-*.png`; monochrome icon dropped); APK 1.1.0 rebuilt
      (build 93d9db48, icon + client id built in, https://expo.dev/artifacts/eas/vikyXRMZptxcfDLlfS0Z1y2Zx16P6lEMQyTu3Twt9wg.apk);
      More: version line + Check for updates; switching Google accounts (unsynced changes saved first, "Switch anyway" if that
      fails; then Load its data / Overwrite it, or Start empty / Copy this phone's data); Backup & restore screen (restore keeps
      this phone's passcode settings: fixed a lock-out); readable Drive errors; Export to spreadsheet (one row per transaction);
      120 tests; pushed to `master`
- [x] Round 5 tested on Android 2026-10-23 (account switching, storage-full message, backup round trip, export all work)
- [x] Export to spreadsheet asks for a date range (Money Manager style; default All time); 120 tests — user to try it on the phone
- [x] Session 2026-11-01 (branch `sdk-58`, not shipped; commits dacb515…dc8d86b): import inbox Phase 1 + opt-in at setup; More:
      Accounts row removed, "Repeat transaction setting" with +; Favourites = starred past transactions (template favourites
      removed); upgrade to **Expo SDK 58** (RN 0.88, React 19.3); refunds, People (split bills, owes you, Settle up, paid back);
      `master` renamed `main`; schema v8 + v9 repair; 149 tests; web build checked in Chrome (inbox, split → settle up, refund picker)
- [x] Session 2026-11-02 (merged into `main`, not shipped): Favourites + picker and ☆ on new entries; search filter chips (Household or
      Personal, Favourites, Repeat, date range via the shared `DateRangePicker`); search totals count refunds/splits like the
      Trans. totals (`rowTotals`); Import transactions moved from More to the Trans. tab (tray icon + one-time hint); 150 tests
- [x] Release 1.2.0 (2026-11-02): `main` pushed; APK build 243ea625 (https://expo.dev/artifacts/eas/wFF1CtZ7SQGYyQsBwDxV7kITnCzZ_07KfJwN5m9_PQc.apk),
      `.ipa` from GitHub Actions run 41336683467, web deployed. User installs the APK over 1.1.0 (iPhone: via SideStore, still pending)
- [x] Session 2026-11-07 (branch `review-fixes`, merged into `main`, shipped by `eas update` + web deploy): review of security risks
      and UI bugs. **Passcode / Face ID removed** at the user's request (see [Passcode removed](#passcode-removed-2026-11-07)). Fixes: backup/CSV exports go to
      `cache/exports/`, emptied before each export and on launch (`clearExports`, `utils/share.ts`; also old `ledger-*.json/csv` in the
      cache root); restore/pull keep receipt-photo rows only with plain file names (`attachmentFileName`, `db/attachments.ts`; also
      guards `receiptUri` / `deletePhotoFile`); `transaction/new` no longer crashes on a bad `choice` deep-link param (validated,
      falls back to `suggest()`); web security headers; random Drive multipart boundary; search totals cover every match, not just
      the 300 listed (`txRowTotals` in `db/stats.ts`, shares `txWhere`/`TX_FROM` with `listTxRows`); Summary export no longer
      includes deleted transactions (`transactionsCsv` instead of `journalCsv`); Erase all data warns that it also erases the Drive
      copy; iPhone keyboard no longer covers fields (`automaticallyAdjustKeyboardInsets` on form ScrollViews, `KeyboardAvoidingView`
      in `BottomSheet`, `PromptModal`, the category dialog; Android unchanged, check on the phone); Note / Description limited to
      200 / 2000 characters (`maxLength`); photos picked for an entry that is never saved are deleted when the form closes. 154 tests;
      web build checked locally (headers, database opens, no Passcode row)
- [x] Session 2026-11-10 (branch `web-parity`): web app brought level with the Android app, see [Web app](ARCHITECTURE.md#web-app-iphone--ipad--mac--same-features-as-the-android-app-since-2026-11-10):
      Google Drive sync on the web (redirect sign-in + Worker), receipt photos (IndexedDB), share sheet for backup/CSV on phones,
      Check for updates + version line, in-app dialogs instead of `confirm()`, app-feel CSS; 167 tests; checked in headless Chrome
      (onboarding, dialogs, update check + restart, photo pick/save/reload/cleanup, backup download, sign-in redirect + resume +
      cancel + stray return, back arrow). **Web sign-in needs the user's one-time Google Cloud + Worker secret steps.**
      Web deployed 2026-11-10 (Worker version 86f98362, build 2026-11-09T16:48:46Z); no `eas update` (no Android-visible change).
- [x] Session 2026-11-12: one-command shipping, `npm run release` / `npm run build:apk` (`scripts/release.mjs`, see [Shipping updates](RELEASING.md#shipping-updates-how-the-user-gets-changes));
      tag `apk-1.2.0` on 80029ab (the commit APK 1.2.0 and the `.ipa` were built from)
- [x] Session 2026-11-13 (repo review; pushed to `main` as c0f14c6, **not released**: see [Start here](BACKLOG.md)): `README.md`;
      `CLAUDE.md` split into `docs/` (rules and a map stay in `CLAUDE.md`); CI workflow `.github/workflows/ci.yml` (type-check +
      tests on push to `main` and on pull requests); shared UI primitives in `components/ui/` used by 19 files, no visual change
      intended; `pickedAccountId` replaces the debit-card rule duplicated in the entry form and the import inbox; unreferenced v1
      code removed (`db/index.ts` barrel, `updateAccount` / `setAccountActive` / `suggestCode`, `monthlyIncomeExpense`,
      `peekReference`, `getReversals`, four payee functions, seven `domain/accounting.ts` exports); cleanups (own `LICENSE`, unused
      Tailwind palettes and `@/*` alias removed, duplicate `deploy` script removed, `engines.node`). 174 tests; `tsc` clean; web
      build exports. Review findings and what is still open: `docs/BACKLOG.md`.
- [x] Session 2026-11-13, second pass (backlog worked through; pushed to `main` as c5cf9af, **not released**; made in a copy
      without `.git`, see [Start here](BACKLOG.md)). Found already done in the code but not recorded: colour tokens and the maroon
      brand colour, keypad Save, Undo logic in `db/`, sync icon + pull-to-refresh, scope chip on the period row, most-used
      categories, note suggestions, emoji grid, donut chart, centred web column, toasts. Done: ESLint (`npm run lint`, in CI and
      in `npm run release`) and the hook bugs it found; `@types/node`; `utils/` → `services/`; Favourites → `app/favorites/`,
      Backup / Export → `app/data/`, `setup/import` → `onboarding/import`; `db/accountsView.ts`, `db/entryForm.ts` (`saveEntry`),
      `domain/entryValues.ts`, `domain/accountForm.ts`, `domain/accountGroups.ts` (group capability flags); Trans. tab views
      in `components/transactions/`; the big test file split by subject; Undo after inbox Dismiss / Add / Same and after Delete;
      bigger inbox chips; × to clear a one-month budget; Enter saves on the web; composed screen-reader labels on account and
      stats rows; 12 px minimum text; Erase in its own section; "Net worth"; leftovers (`package.json` version, `eas.json`
      profiles, metro header hook removed after a re-test, CSV fixtures in `.gitignore`, More's sync-state read). Docs: links
      instead of section names, ROADMAP pruned, BACKLOG statuses re-checked. 213 tests (31 suites); `tsc`, lint clean; web build
      exports. Not looked at on a phone or in a browser.
      Then, at the user's request: `db/reconcile.ts` and its test deleted (S3); 212 tests.
- [x] Session 2026-11-15: every changed screen looked at in the web build (headless Edge at phone size, driven by Playwright):
      onboarding, all five Trans. views, search, Delete → Undo, Stats + drill-down, Accounts, account page and edit, bank edit,
      More (Erase at the bottom), Favourites, Backup, Export, Data storage, budgets (× on "this month"), import inbox
      (Dismiss / Add → Undo), Escape closes a sheet, Enter saves. Fixed what it found: the keypad kept typing into the expense
      amount after Income / Expense / Transfer was switched with it open (a transfer then showed 0 and lost the digits), and
      the switch now carries the account and amount in every direction (`switchMode`; Expense → Income and Transfer → Expense
      used to drop the amount); tab labels cut in half on the web (`tabBarIconStyle`); a negative group total on the Accounts
      tab was blue; header buttons flush with the right edge on the web: new `HeaderAction` (`components/ui`) on every
      screen plus a right margin set once in each navigator; switches were the web's teal: new `Toggle`; "More → Backup"
      wording. 213 tests. Not tried: "Same" in the inbox (no alert matched), pull-to-refresh, Drive's "Last synced".
- [x] Session 2026-11-15, the rest of the backlog (user's decisions in brackets): S3 [remove the four unused]:
      `reverseTransaction` (+ `buildReversal`), `journalCsv`, `deleteAccount`, `ensurePayee` (`db/payees.ts`, the payee-category
      path) and their tests removed. U11 [add a minus]: money that went out shows "-" as well as red (`Amount` `out`, `outText`).
      U13 [build it]: Net worth › on the Accounts tab opens `app/net-worth.tsx` (12 month-ends, bars below zero in red, change
      on the month before; `db/netWorth.ts` `netWorthOn`, 2 tests); the inbox is a `SectionList`. S5: `Segmented`,
      `UnderlineTabs`, `PickRow`, `GridTile`, `TotalsBar` / `PeriodTotals`, `Card` / `CardRow`, `FloatingButton` / `Fab`,
      `Amount`, `Tag` in `components/ui`; `Chip` gains `menu` + `missing` and `action`, `ListItem` a radio (`selected`). S6:
      `components/mm/` split into `entry/`, `sheets/`, `period/`, `accounts/`, `charts/`, `transactions/TxListItem`, `ui/`.
      S4.3 / S4.4: `EntryForm` 802 → 439 lines (parts in `components/entry/`), `account/edit.tsx` 584 → 412
      (`components/accounts/AccountFields.tsx`). U3: text boxes with a fixed height now have a minimum one. U10: the unused
      `EmojiGrid` is in the category editor. S8 + U8 parked [leave for the notification work]. 213 tests in 32 suites; `tsc`,
      lint, web build pass; every changed screen looked at in the web build.
- [x] Session 2026-11-15, review fixes: a code review of that release found 16 items (`docs/BACKLOG.md` R1–R16); each was
      checked first (code, base commit, temporary tests), then all fixed, tests first [user's decisions in brackets]. R1/R12:
      one sign rule `domain/money.ts` `formatOut` (a refund-only day read "-12.00" like spending; now "12.00"). R2 [past
      months count a hidden account; no hiding while it holds money]: `netWorthOn(db, dates, today)`, `balanceLeft` /
      `hideBlocker`, the edit screen says why. R3/R4: `TotalsBar` cells and `Card` without `onPress` are Views (screen
      readers read them as "disabled"). R5/R6: spoken labels on the inbox chips and the repeat end-date controls. R7 [drop
      it]: a category drill-down's total is unsigned. R8: the 12-bar chart labels only first / last / highest / lowest. R9:
      the repeat list formats its amount. R10: category dialog keyboard `padding` on Android too, card scrolls. R11:
      `lastMonths` / `shortMonthLabel`. R13: net-worth totals in one query (`accountTotalsAt`, `balancesFrom`; ~105 → ~14 ms
      on 15,000 transactions). R14: the void test checks the trial balance drop. R15: inbox memo. R16 [keep the link,
      unticked]: link items always source `shortcut`; `shortcut` items start unticked, tagged "Link or paste". 218 tests in
      32 suites; `tsc`, lint, web build pass; the changed screens looked at in the web build (Playwright, Edge, 360 px).
- [ ] Manual pass of the iPhone web app (Safari → Add to Home Screen): Drive sign-in from the home-screen app, Android ↔ iPhone sync,
      receipt photo, Back up now → Files, keyboard + keypad bottom row
- [x] Session 2026-11-16 — automatic balances, plan + steps 1–2 (schema v10). Provider research re-checked (moomoo and
      Longbridge: one-tap OAuth + PKCE with self-registered clients; IBKR: Flex token + query id; banks, Tiger, uSmart, IG,
      Syfe, Chocolate Finance: no free route); spike: moomoo needs an https return link, Longbridge takes `ledger://`
      (CAPTURE.md). User's decisions: moomoo + Longbridge + IBKR; market moves booked automatically; gains/losses apart from
      income/spending; a with/without-investments switch. Built: `investment_values` + hidden equity account 3200
      "Investment gains" (v10; restore of older backups adds it); `recordValuation` / `buildRevaluation` (one posting per
      account per day, updated in place; first value: market or starting balance); Update value (investments) / Update
      balance (other assets: entry form with the difference) on the account page; Investments screen (worth today, daily
      bars, per platform, day by day); With / Without investments on the Accounts tab and Net worth (setting
      `include_investments`); Trans. Daily shows one Investments line per day; valuation postings left out of lists, counts
      and the CSV export (shown on the account page). `PromptModal` keyboard padding on Android too. 234 tests; web build
      driven in headless Edge at phone size (onboarding → moomoo account → Update value → first-value question → gain on
      the account, Trans. line, Investments screen, switch on Accounts / Net worth, Update balance on Cash).
      Committed and pushed to `main`; **not released yet** (`npm run release` stopped: not signed in to Cloudflare; see
      CLAUDE.md "Next steps").
- [x] Session 2026-11-24 — fixed "Could not save — Sync operation timeout" on the web app on iPhone/iPad/Mac Safari. Cause:
      expo-sqlite's web `invokeWorkerSync` (`web/WorkerChannel.ts`) gave up after 1,000,000 `Atomics.pause()` spins, only
      a few milliseconds, whenever the browser has `Atomics.pause` (recent Safari, so every iOS browser); a write to slow
      iOS OPFS storage then threw while the worker carried on and often committed it (a retry could duplicate the entry).
      `patches/expo-sqlite+58.0.15.patch` now waits up to 30 s by the clock (`performance.now()`). Native apps unaffected.
- [x] Session 2026-11-24 (later) — **took the 30 s wait back out**: after that release, a reload of the web app on an iPhone
      showed a white page for about a minute (the page's main thread sat waiting, apparently while Safari's worker needed
      that same thread for OPFS work, so each wait ran the full 30 s). The patch keeps only the open retry; saves can again
      show "Sync operation timeout" now and then (and usually still went through) until the web app writes through the
      async API (`docs/BACKLOG.md`). Added `.gitattributes` (`*.patch` LF) so `patch-package` applies on Windows.
- [x] Session 2026-11-24 (later still) — **web app: the database now lives in memory on the page, stored in the background**
      (user's choice of fix). `db/sqljs.ts` (sql.js `Db` adapter; whole numbers beyond 32 bits bound as BigInt),
      `services/ledgerDb.web.ts` (load expo-sqlite's OPFS file once, store it back after each change with
      `deserializeDatabaseAsync` + `backupDatabaseAsync`, also when the page is hidden), `services/deviceSave.ts` +
      `components/DeviceSaveBanner.tsx` (banner while a store fails, retried every 3 s). Nothing moves: the same file,
      read and written. Phones unchanged (no sql.js in the Android bundle). `npm run test:sqljs` runs all 237 tests on
      sql.js too (pass). Checked in Edge at phone size against the released build's data: data created by the released build
      opens, entries (incl. 1,234,567.89) survive reloads (~1 s each), a reload right after Save keeps the entry, the
      released build still opens the file afterwards, and a forced store failure shows the banner, clears on retry and
      keeps the entry. Safari itself can only be checked on the iPhone (Playwright WebKit on Windows can't open OPFS).
      User checked it on the iPhone: works.
- [x] Session 2026-11-24/25 — **web app: white screen after Google sign-in on the iPhone.** Returning from Google left a
      blank page and Drive was not connected afterwards. Likely cause: Safari kept the page that left for Google frozen
      (back/forward cache) with the database files still held, so the returning page couldn't open the database
      (expo-sqlite retries ~10 s, then SQLiteProvider throws: blank page). Fixes: `releaseDatabase()` before leaving for
      Google (store, then end the database worker; refused if storing failed); reload a page Safari restores from that
      cache; `components/StartupScreen.tsx` ("Opening…", or "Couldn't open your data" + the error + Reload, never blank).
      Checked in Edge: a second tab while the first holds the database shows the error screen (the same "Access Handles
      cannot be created" error) after ~12 s; after Connect in tab 1 (trip to Google stubbed so the page stays), tab 2
      opens the database in ~1.3 s; save/reload and store-failure checks still pass. Safari not testable here.
- [x] Session 2026-12-06 — **web app: transactions gone after closing the iPhone app (Google Drive on).** Investigated in
      headless Edge and Chrome on the Android emulator, with Google Drive mocked: saves to the database file survived every
      kill, but localStorage (where the sync state lives, `services/syncState.ts`) lost its last writes (Edge: 8 s and more;
      Android Chrome: ~1–2 s). Reproduced a loss in Edge: A syncs, B is saved, the app is killed before B's upload; at
      start-up the sync state says "not changed, Drive is newer", so the sync pulls Drive's copy over the device's and B is
      gone. Android Chrome kept B but lost its "to upload" flag. Safari not testable here. Not fixed yet (BACKLOG "Start
      here"). Added a **storage log** to catch it on the iPhone: `services/storageLog(.web).ts` records stores, hide/show,
      sync decisions, pushes and pulls (counts and versions only) to localStorage and IndexedDB both; each store numbers the
      file (SQLite `application_id`) and notes the number once done; at start-up a file older than the last finished store
      shows "Some changes may be missing" and, with Drive on, sets `lastVersion` 0 so the sync loads Drive's copy or asks
      instead of uploading the older one. More → Data storage → Storage log (web only) lists it, Share sends it as JSON.
      Fixed a date-bound test (`imports.test.ts` purged with a fixed 2027-03-01, which stopped working in December 2026).
- [x] Session 2026-12-13 — **new app icon and colour theme** (branch `ui/coin-theme`, merged into `main`; not released yet: the icon needs an APK). Icon: the
      "coin list" (ink coin with a bulleted list on butter yellow); all icon files regenerated from `assets/app-logo.png`,
      Android adaptive background `#F6D365` (native: needs an APK). Theme: the red-and-white Money Manager look replaced by
      warm neutrals, ink and a yellow accent, by changing the values in `components/ui/colors.json` (brand `#F6D365`, new
      `brand-text` `#7A5E00` for the brand as text, `on-brand` ink, new `on-dark` and `scrim`, income green `#1F7A50`,
      expense coral `#B8502A`, danger `#B42318`, chart palette from the icon, 10 entries so "Other" stays index 9). Yellow
      buttons with ink text (Save in every mode); Pay / Settle up / Update balance ink; selected tab ink on a yellow tint;
      headers on the background colour; budget bars yellow; field errors in danger, links in brand-text (not the old
      blue income). Web theme colour, manifest and privacy page follow. No logic changed (diff reviewed); every text pair
      passes WCAG AA.
- [x] Session 2026-12-13 — **fix: transactions lost after closing the web app with Google Drive on** (branch
      `fix/web-sync-state`, merged into `main` with the coin theme; not released yet). (1) The sync state that must match the data (last Drive version, "changes not
      uploaded", an upload under way) moved from SecureStore/localStorage into the books as `sync_*` settings
      (`db/deviceSync.ts`), stored with the data in the same write; kept through pull/restore/new books, left out of backups and
      snapshots; carried over from SecureStore once (`bindSyncState`). (2) An upload is noted before it starts (`pushing`); a
      start-up after a kill checks whether it arrived (`settleInterruptedPush`, tested): arrived → counted as sent, else still
      unsent, so a newer Drive copy makes it ask instead of pulling over it. (3) Leaving the app (hidden / background) uploads
      unsent changes at once instead of after the 4 s delay. (4) The Trans. tab's cloud icon says "Not synced yet" while
      changes are not in Drive (also after a failed try, in red). The start-up "older file" check no longer sets `lastVersion`
      0 (the file has its own sync state now). Checked in headless Edge with Drive mocked and the browser killed: old code, a
      kill before the upload + localStorage losing its write + another device's newer copy → the transaction is pulled over
      (2 → 1); new code → kept, asks which copy; kill before the upload arrives → re-sent on start-up; upload arrived but
      killed before the reply → recognised, nothing asked; hidden 2 s after Save → uploaded 0.07 s later. Safari not testable here.
- [x] 2026-12-13 — **released** `release-20261213-1848` (coin theme + sync fix, `--native-ok`: only the icon was native).
      Then **1.3.0 for the coin icon**: `expo.version` 1.2.0 → 1.3.0, new APK (`apk-1.3.0`) and iOS `.ipa` workflow run. The
      user installs the APK over 1.2.0 (data kept); 1.2.0 gets no more updates.

### Passcode removed (2026-11-07)
The user found the passcode unnecessary (the phone's own lock is enough). It also had real problems: Android Auto Backup restores the
database (`passcode_enabled = 1`) but not SecureStore (the PIN), which locked the app for good on a new/reinstalled phone; no limit on
PIN tries; balances visible in the app switcher. Removed: `components/mm/LockGate.tsx`, `app/settings/passcode.tsx`, the More row,
`Settings.passcodeEnabled`, `DEVICE_SETTINGS`, `expo-local-authentication` (package + `app.json` plugin + biometric permissions).
On launch `_layout.tsx` runs `removeRetiredSettings(db)` (`db/settings.ts`, `RETIRED_SETTINGS`) **before** deleting the stored PIN
(`ledger_pin`), so if expo-updates ever falls back to the APK's built-in 1.2.0 code it finds no passcode setting and cannot lock out.
`keepingDeviceSettings` also drops the retired keys after a restore / pull / start-empty (older phones' backups still carry them).
The old v2 migration still seeds `passcode_enabled = '0'` (migrations are never edited); it is deleted on launch like the rest.
The 1.2.0 APK and `.ipa` still contain the unused Face ID native module until the next native build; no new build is needed for this.
