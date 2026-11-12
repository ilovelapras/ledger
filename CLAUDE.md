# Ledger - Personal Expense Tracker (Money Manager style, double-entry underneath)

## Project Context
- **Platform**: iOS app developed on Windows 11 (also tested on Android via Expo Go)
- **Target**: Personal use only (no App Store submission)
- **Cost constraint**: Free development and ongoing usage
- **Distribution**: Android = APK from EAS Build (`preview` profile, free); iPhone = sideloaded native app (being set up
  2026-10-23, see "iPhone native app (free)"), with the installable web app (PWA) on Cloudflare kept as a fallback
  (Workers static assets, `wrangler.jsonc`, SPA fallback; a small Worker `worker/index.ts` on `/api/*` finishes Google sign-in)
  at https://ledger-aerodactyl21.looiskylar.workers.dev (free, no 7-day re-signing; Safari → Share → Add to Home Screen; on a Mac,
  Safari → File → Add to Dock). `npm run deploy:web` builds + deploys. Expo project: @aerodactyl21/ledger. Code-only Android
  changes ship with `eas update` (expo-updates) and the user applies them with More → Check for updates (see Shipping updates);
  native changes need a new APK

## User Requirements
- **What it is**: A personal expense tracker that works like **Money Manager (Realbyte)**
  (https://play.google.com/store/apps/details?id=com.realbyteapps.moneymanagerfree). Follow its screens and flows.
- **Who uses it**: An accountant, so sound accounting principles apply *inside* a good expense tracker — but don't expose
  accountant tooling (journals, trial balance, reconciliation) in the UI unless asked.
- **Accounting model**: Double-entry under the hood (every entry balances; income/expense = P&L, accounts = balance sheet)
- **Currency**: Main currency chosen at first launch; accounts may be held in other currencies (sub-currencies) with a rate
- **Tax**: None
- **Database**: Local-first, offline (SQLite via expo-sqlite); optional Google Drive sync (user's choice, see Cloud storage)
- **React/TS experience**: Some experience

## Technical Stack
| Layer | Choice |
|-------|--------|
| Framework | Expo + TypeScript (SDK 58, React Native 0.88, React 19.3) |
| Navigation | Expo Router (file-based); tabs from `expo-router/js-tabs` |
| Database | expo-sqlite (synchronous API via `SQLiteProvider`) |
| State | Zustand (`version` counter bumped after writes) |
| Forms | React Hook Form + Zod |
| Styling | NativeWind 4 (Tailwind CSS v3); colours in `components/mm/theme.ts` |
| Icons | `@expo/vector-icons` Ionicons (iOS + Android); emoji for categories/accounts |
| Charts | react-native-svg, hand-drawn (`components/mm/Charts.tsx`) — no chart library |
| Photos / secrets | expo-image-picker, expo-file-system, expo-secure-store (sync state, Google tokens) |
| Cloud sync | @react-native-google-signin/google-signin (native sign-in); web: OAuth code + PKCE by redirect, code/refresh via the Worker; Drive REST via `fetch` (no SDK) |
| Tests | Jest + Node's built-in `node:sqlite` (real SQL, no device needed); roots `domain/`, `db/`, `worker/` |
| Build | EAS Build (free tier: 30 min/mo) |
| Install | Android: APK; iPhone: unsigned `.ipa` from GitHub Actions, signed + refreshed by SideStore (free Apple ID) |

Read AGENTS.md: check the versioned Expo docs (https://docs.expo.dev/versions/v58.0.0/) before using an Expo API.

## Money rules (important)
- **All amounts are integers in minor units** (cents). Never store or add floats. `domain/money.ts` parses text → cents without floating point.
- `entries.debit/credit` are in the **main currency**. `entries.fx_amount` is the amount in the account's own currency,
  `fx_rate` = main-currency units per 1 foreign unit (TEXT).
- Income/expense categories are always in the main currency.

## How Money Manager concepts map to the engine
| Money Manager | Engine |
|---|---|
| Expense / Income / Transfer | transaction `kind` payment / receipt / transfer (builders in `domain/posting.ts`) |
| Category › subcategory | income/expense accounts, 2 levels, `icon` emoji, `sort_order` |
| Accounts tab groups (Cash, Personal Account, Joint Account, Credit Card, Debit Card, Savings, Top-Up/Prepaid, Investments, Overdrafts, Loan, Insurance, People, Others) | asset/liability accounts with `grp` (`db/seed.ts` `ACCOUNT_GROUPS`; group key `accounts` = "Personal Account", `card` = "Credit Card", `joint` = "Joint Account"; Credit Card/Overdrafts/Loan are liabilities; `people` = friends, see People / split bills) |
| Account initial balance | `opening` transaction dated 1970-01-01 vs 3000 Opening Balance Equity (never income) |
| Note / Description | `transactions.description` / `memo` |
| Delete | soft delete = `voidTransaction` (hidden everywhere, kept in `audit_log`) |
| Repeat | `recurrences` + `postDueRecurrences()` on every launch (catch-up, idempotent); More → Repeat transaction setting → + opens the entry form with `purpose=repeat` (Repeat can't be Off, date = Starts) |
| Instalments (card) | N monthly payment transactions, `installment` = "k/N" |
| Favourites | starred past transactions (`transactions.starred`, ☆ on the transaction page and in the new-entry header (starred on save), ★ in lists; More → Favourites lists them, its + opens `settings/favorites-add` to star past transactions from a searchable list; `db/favorites.ts`). Not templates: the v2 `favorites` template table is unused (rows kept in backups) |
| Budget | `budgets` (month '' = every month, 'YYYY-MM' = override) per main expense category |
| Banks & multi-currency accounts (v5) | `banks` table (name, `logo` key from `domain/banks.ts` `SG_BANKS`, PNGs in `assets/banks/`, rendered by `components/mm/AccountIcon.tsx`). A bank account (group in `BANK_GROUPS` = Personal Account/Joint Account/Savings) is a **header row** (`is_placeholder = 1`, `bank_id`) with one postable **currency row** per currency (`parent_id` = header, same name/grp/bank_id). Entries only ever hit currency rows; `listMoneyAccounts` = postable rows, `listBankAccounts` = headers, `listCurrencyRows`, `postingAccount(id, currency)` resolves a header to a row, `setAccountCurrencies` adds/removes currencies (removing: deleted if unused, hidden if emptied, refused while it holds money). Non-bank groups stay single rows; an existing account can't switch between bank and non-bank groups |
| Credit card / loan → bank | Credit Card, Debit Card and Loan accounts (`BANK_LINKED_GROUPS`) must be mapped to a bank account header (`payment_account_id`; a currency row passed in is normalised to its header). The Accounts tab lists them **only** under their bank account (collapsible "Cards" / "Loans" / "Investments" / "Linked" when mixed; open by default); bank-linked investments also keep their Investments group. A bank's + offers Bank account / Credit card / Debit card / Loan. Cards and loans without a visible bank (e.g. loans saved before loans required a bank) fall back to their own group; editing one then asks for a bank. A loan keeps its own currency and amount owed (unlike a debit card). Listing only: a bank account's balance never includes its card bills or investments. A debit card has no balance of its own: it mirrors its bank account's row in the card's currency (else the main one) (`moneyAccountBalances().mirrorOf` = header id), is left out of Assets, and picking it in the entry form posts to that row |
| Pay card | Card page → round **Pay** button (bottom left) → `card/pay`: transfer bank row → card, with the card's expenses in the viewed period as a tick list; the amount is the ticked total (not an expense: the spending was recorded when charged) |
| Investments | optional platform (`accounts.brand`, key in `SG_INVESTMENTS`: CDP, Coinhako, Chocolate Finance, GXS, Syfe, StashAway, Endowus, brokers, crypto exchanges…; logo instead of the emoji), optional bank link (`payment_account_id`, `OPTIONAL_BANK_GROUPS`) and optional `maturity_date`; the initial balance is labelled "Initial balance / Principal amount"; the Accounts tab shows "Matures <date>" between name and amount only when a date is set (credit cards show "Due <date>" there: from the statement cycle, or the next `payment_day`) |
| Household / Personal (v6) | `transactions.scope` on expenses only (`personal` default, `household`); toggle "For" in the expense form (and on refunds); kept by repeats, instalments, copies; filter All / Household / Personal (`ScopeFilterBar` in `components/mm/Common.tsx`, `ScopeFilter` in `db/stats.ts`) on the Trans. tab and the Stats tab (Stats, Budget, Note; carried into the category drill-down as the `scope` param): filtered views show only those expenses, so income is 0; Budget keeps the budget amounts and counts only that scope's spending; expense rows carry an amber Household / blue Personal tag (`ScopeTag`) under All, in search, the category drill-down and account pages |
| Refund / paid back (Income screen) | Income has three kinds (`IncomeKind`, `domain/split.ts`): **Income** (income category); **Refund** = receipt into an **expense** category (Dr bank / Cr Food: nets that spending, never income; keeps Household/Personal scope, `isRefund` in `db/transactions.ts`, counted by the scope filters); **Paid back** = transfer from a friend's People account into yours (`postingValues`) |
| People / split bills | account group `people` (asset, subtype receivable; `db/people.ts`, `components/mm/People.tsx`): one account per friend, balance > 0 "owes you", < 0 "you owe". Expense → **Split** sheet (pick/add people, split equally or custom): payment lines = your share → category + each friend's share → their People account, so Stats count only your share (`postingValues`; editing restores the split in `transactionEntryValues`). Paying with a friend's account = they paid for you. Person page → **Settle up** (paid back, or transfer to them). Lists: "Refund" / "Split · bill $X" tags, split rows show your share (`TxRow.category_amount`, `category_type`). Import inbox suggests "paid back" (transfer from the person) when a person's name is in a money-in alert or `import_rules.other_account_id` was learned; Type chip has **Refund** |
| Monthly start date | setting `month_start_day` (1–28); `domain/periods.ts` |
System accounts (`SYSTEM_CODES`): 3000 Opening Balance Equity, 3100 Retained Earnings, 4900 Exchange Gain, 5810 Fees, 5900 Exchange Loss — hidden from category/account lists.

## Data Model (`db/schema.ts`, versioned with `PRAGMA user_version`; currently v9)
```
settings        key/value: base_currency, onboarded, month_start_day, week_start, last_money_account, seq_<kind>, capture_*, hint_import
                (passcode_enabled / biometric_enabled are retired: deleted on launch and after restore/pull, see "Passcode removed")
banks           name, logo (catalogue key or null), sort_order
accounts        code (internal, auto), name, type, subtype, parent_id, currency, is_placeholder, icon, grp, sort_order,
                statement_day, payment_day, payment_account_id, maturity_date, include_in_totals, notes, is_active, bank_id, brand
transactions    date, time, kind, reference, description, memo, status (posted|void), recurrence_id, installment, scope, starred (v8), …
entries         transaction_id, line_no, account_id, debit, credit (INTEGER main-currency cents, one-sided CHECK),
                currency, fx_amount, fx_rate, memo, cleared
budgets         account_id, month ('' | 'YYYY-MM'), amount
recurrences     kind, template_json, freq (daily|weekly|biweekly|monthly|month_end|yearly), start_date, end_date, posted_count, active
favorites       name, kind, template_json, sort_order — v2 entry templates, no longer used by the app (kept in backups)
attachments     transaction_id, uri (photo file in documents/receipts)
import_items    import inbox: source (pdf|notification|email|shortcut), bank, account_hint, date, time, amount (own currency),
                currency, direction (out|in), description, raw (cleared once handled), fingerprint UNIQUE, status, transaction_id
import_rules    merchant_key + direction → category_id or other_account_id (a friend paying back), scope (learned when an item is added)
import_links    bank + account_hint → account_id (learned)
payees, reconciliations, audit_log   (v1 engine tables; not shown in the UI)
```
v2 migration: fresh books get Money Manager's default categories + Cash / Bank Account / Joint Account / Debit Card
(the debit card linked to Bank Account; **no default credit card** since 2026-10-21 — cards are added under a bank); books with transactions keep their chart.
v3 migration: indexes only (`entries(transaction_id, line_no)` unique, `entries(account_id, transaction_id)`, `transactions(status, date)`, `audit_log(ts)`).
v4 migration: `accounts.maturity_date`; Utilities, Insurance, Praying as main expense categories (Utilities promoted from
Household if present; "Other" kept last) — also applied when restoring an older backup (`addMainExpenseCategories`).
v5 migration: `banks`, `accounts.bank_id`; `groupBankAccounts` turns each single-row bank account into header + currency row
(keeping the row's id), under a bank recognised from the name (`brandForName`, e.g. "DBS Multiplier" → DBS) or "My Bank";
same-named accounts in different currencies are merged; card/investment links move to the header. Also run on restoring a < v5 backup.
v6 migration: `accounts.brand` (existing investments recognised by name), `transactions.scope` (existing expenses → personal,
`tagExpenses`, also on restoring a < v6 backup).
v7 migration: `removeUnusedDefaultCard` deletes the old seeded "Credit Card" (code 2010) with its initial balance, unless it has other
transactions (then it stays). Not run on restore: a backup's card is the user's data. Tests that need a card call `addCreditCard`
(`db/__tests__/testDb.ts`, re-creates it as code 2010).
v8 migration: `import_items`, `import_rules`, `import_links` (import inbox, see "Automatic capture"); `transactions.starred` (Favourites).
v9 migration: `repairEarlyV8` — databases that ran the first development v8 (Expo Go on the user's Android, 2026-11-01) get
`transactions.starred` (stars carried over from `favorites.transaction_id`) and `import_rules` rebuilt with `other_account_id` and an
optional `category_id`; no-op for the final v8. Restore also turns a backup's `favorites.transaction_id` into stars.
A database newer than the app refuses to open. Backups from older versions get the derived v2 data (`grp`) on restore; restore rejects unbalanced transactions.
`attachments.uri` holds just the file name (`utils/photos.ts` `receiptUri` resolves it; old rows with full URIs still work).
Multi-step writes use `inTransaction` (`db/client.ts`), which joins an outer transaction instead of nesting BEGIN.
Unversioned prototype databases are set aside as `legacy_*` tables.

## App Structure (Expo Router)
```
app/
├── _layout.tsx                 clearExports() + SQLiteProvider(onInit: migrate + removeRetiredSettings + delete old PIN + postDueRecurrences
│                               + purgeOldImports) → Stack (no lock screen since 2026-11-07)
├── onboarding.tsx              Main currency → step 2 `setup/import` (only if this phone has import features) → Accounts tab
├── (tabs)/index.tsx            Trans.: header tray icon → Import transactions (`import/setup`); "N transactions to review" bar
│                               (when the inbox has items), else a one-time import hint (× or opening it sets setting `hint_import`), All / Household / Personal
│                               filter, month switcher, Income/Exp/Total, Daily | Calendar | Weekly | Monthly | Summary, + button,
│                               search (text + filter chips: Household or Personal, Favourites, Repeat (`recurrence_id`), Split (a debit to a People account), and a date range in a sheet
│                               (`components/mm/DateRangePicker`, shared with Export); a filter alone lists matches; the list shows the latest 300,
│                               the totals cover every match (`txRowTotals`), with "Showing the latest 300 of N"); Summary → Export this period
│                               = `transactionsCsv` (same format as More → Export)
├── (tabs)/stats.tsx            Stats: All / Household / Personal filter, Weekly/Monthly/Annually, Stats (pie + list) | Budget (progress bars) | Note
├── (tabs)/accounts.tsx         Assets / Liabilities / Total; Cash, one section per bank (logo, + → account/card), other groups
│                               (+ each), People ("owes you" / "you owe" / "settled"), "add" chips for empty groups and a new
│                               bank; hold to edit, tap a bank to edit it
├── (tabs)/more.tsx             Categories, budgets, Repeat transaction setting, Favourites (no Accounts row: it's a tab), main currency,
│                               month/week start, Data storage, Backup & restore (Import transactions moved to the Trans. tab),
│                               Export to spreadsheet (`settings/export`: date range → `transactionsCsv`), erase,
│                               Check for updates + version line (`utils/appUpdates.ts` / `.web.ts`; web too since 2026-11-10)
├── transaction/new.tsx         ?mode=&date=&accountId=&toId=&amount=&copy=&note=&income=&fromId=&importId=&choice=&purpose=
│                               (income=refund|payback + fromId = person: Settle up; purpose=repeat: + on Repeat transaction setting;
│                               importId + choice: an inbox item, marked added on save)
├── transaction/[id].tsx        Edit in place, ☆ favourite toggle (yellow ★ = starred, `setStarred`), Copy, Delete, photo viewer
├── account/[id].tsx            Monthly list with running balance; ?cur= currency tabs for bank accounts; card statement + Pay button;
│                               a person: Settle up (they owe you → Paid back; you owe → transfer to them)
├── account/edit.tsx            ?id=&grp=&bankId=&linkTo= Group, bank, name, icon, currency(ies) + initial balance (+rate), card days/bank;
│                               a person's initial balance = "Already owes you (− if you owe)"
├── bank/edit.tsx               Add/edit a bank (SG bank logos or other name); a new bank goes straight on to its first account
├── card/pay.tsx                ?id=&from=&to= Pay a credit card (EntryForm locked to transfer + charges tick list)
├── stats/[id].tsx              Category drill-down: subcategories, 6-month bars, transactions
├── import/index.tsx            Import inbox (?text=&sender=&source= deep link ledger://import from iPhone Shortcuts): tick list,
│                               chips for type/category/account/scope, Add N / Dismiss, "Already in your books?" (Same / Add anyway)
├── import/setup.tsx            Import transactions (Trans. tab tray icon): inbox link, a switch per feature on this phone (guide under it), paste a message
├── setup/import.tsx            "Save typing" opt-in: step 2 of onboarding (?next=accounts), and shown once to existing books by
│                               the tabs layout for each feature this phone hasn't been offered (`unofferedCapture`)
└── settings/                   budgets, categories, repeat (+ adds one), favorites (starred transactions, newest first; + → favorites-add picker),
                                storage (device vs Google Drive; `useGoogleConnect`; the web sign-in returns here, `resumeRedirect`),
                                backup (Back up now / Restore; restore keeps this phone's import choices, `restoreBackupOnDevice`),
                                export (Export to spreadsheet: This month … All time or From/To, `countTransactions`, CSV share)
```

## Code layout
- `domain/` — pure TypeScript, unit-tested: `money`, `posting` (balanced lines), `txForm` (form ⇄ lines), `reports`,
  `periods`, `recurrence` (+ instalment split), `card` (statement cycle), `budget`, `calc` (keypad), `accounting`, `dates`, `types`, `sync` (push/pull/conflict decision, `prefer` = user's chosen copy),
  `driveErrors` (Drive HTTP errors → plain sentences: storage full, busy, signed out, no access, not found, Google down),
  `split` (`IncomeKind`, `SplitShare`, `equalShare`, `myShare`, `postingValues`: splits → extra lines, payback → transfer)
- `domain/importing/` — `alerts` (`parseAlert`: any bank's SMS/push/email alert → `Candidate`), `dates` (bank date formats),
  `merchant` (`merchantKey`, `merchantLabel`, `knownCategory`, `looksLikeTransfer`), `match` (fingerprints, ±3-day window)
- `db/` — repositories taking a `Db` interface (`db/client.ts`): `transactions`, `moneyAccounts`, `categories`, `stats`,
  `budgets`, `recurrences`, `favorites`, `attachments`, `backup`, `formContext`, plus v1 `reports`/`reconcile`/`payees`/`audit`;
  `schema` (migrations), `seed` (default chart, `ACCOUNT_GROUPS`, `SYSTEM_CODES`), `settings` (key/value helpers), `accounts`,
  `sync` (snapshot build/apply, `startEmptyBooks`), `imports` (inbox), `capture` (per-phone import choices), `people`
  (`listPeople`, `addPerson`, `personInText`), `favorites` (`setStarred`, `listStarred`). `backup`: `exportBackup`/`restoreBackup`, `parseBackupFile` (checks a picked
  file), `restoreBackupOnDevice` + `keepingDeviceSettings` (`capture_*` stay per phone; retired passcode keys are dropped), `toCsv`
  (cells starting with `= + - @` kept as text), `journalCsv` (not in the UI). `stats`: `transactionsCsv` (Export to spreadsheet)
- `components/mm/` — Money Manager UI: `EntryForm` (Income [Income / Refund / Paid back] / Expense [Split] / Transfer, keypad,
  category grid, repeat, instalments, photos), `People` (`SplitSheet`, `PersonSheet`, `owesLabel`), `Sheets`, `Keypad`, `Charts`, `Common` (period header, totals bar, list row with Refund / Split / ★ tags, `STAR`, FAB), `PromptModal`, `entryValues` (form defaults), `theme`; `components/Providers.tsx` wraps the app, `components/SyncRunner.tsx` triggers sync
- `hooks/useLedger.ts` — `useDb`, `useLedgerQuery(fn, deps)`, `useMutation()`, `useSettings`; `hooks/useSync.ts` — `useSync()` (+ conflict prompt), `useSyncStatus`;
  `hooks/useGoogleConnect.ts` — connect / switch Google account (`connect`, web `resumeRedirect`, account-switch prompts)
- `utils/` — `share.ts` (file in `cache/exports`, emptied by `clearExports` + share sheet), `photos.ts` (pick/copy/delete receipt photos), `capture.ts` (`CAPTURE_FEATURES`),
  `sync.ts` (sync service), `syncState.ts` (per-device mode/version in SecureStore), `googleAuth.ts` (native Google sign-in, tokens), `googleDrive.ts` (appDataFolder file),
  `appUpdates.ts` (Check for updates + version line), `webAlerts.ts` (web Alert queue). Web versions: see "Web app (iPhone / iPad / Mac)"
- `worker/index.ts` — Cloudflare Worker for `/api/google/{token,refresh,revoke}`: adds the Web client secret (Worker secret
  `GOOGLE_CLIENT_SECRET`, client id in `wrangler.jsonc` vars), checks `Origin`, stores nothing; `domain/googleOAuth.ts` — shared pure
  helpers (consent URL, redirect parsing, ID-token email, error sentences, `REDIRECT_PATH` = `/settings/storage`)
- `scripts/build-web.mjs` — `npm run build:web`: expo export → build id in `index.html` (`<meta name="ledger-build">`) and
  `dist/version.json` → workbox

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
      and UI bugs. **Passcode / Face ID removed** at the user's request (see "Passcode removed"). Fixes: backup/CSV exports go to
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
- [x] Session 2026-11-10 (branch `web-parity`): web app brought level with the Android app, see "Web app (iPhone / iPad / Mac)":
      Google Drive sync on the web (redirect sign-in + Worker), receipt photos (IndexedDB), share sheet for backup/CSV on phones,
      Check for updates + version line, in-app dialogs instead of `confirm()`, app-feel CSS; 167 tests; checked in headless Chrome
      (onboarding, dialogs, update check + restart, photo pick/save/reload/cleanup, backup download, sign-in redirect + resume +
      cancel + stray return, back arrow). **Web sign-in needs the user's one-time Google Cloud + Worker secret steps.**
      Web deployed 2026-11-10 (Worker version 86f98362, build 2026-11-09T16:48:46Z); no `eas update` (no Android-visible change).
- [x] Session 2026-11-12: one-command shipping, `npm run release` / `npm run build:apk` (`scripts/release.mjs`, see Shipping updates);
      tag `apk-1.2.0` on 80029ab (the commit APK 1.2.0 and the `.ipa` were built from)
- [ ] Manual pass of the iPhone web app (Safari → Add to Home Screen): Drive sign-in from the home-screen app, Android ↔ iPhone sync,
      receipt photo, Back up now → Files, keyboard + keypad bottom row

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

## Web app (iPhone / iPad / Mac) — same features as the Android app since 2026-11-10
Platform files (`*.web.ts(x)`) replace the native pieces; everything else is shared code.
- **Google Drive sync**: `utils/googleAuth.web.ts`. Full-page redirect to Google (popups can't work: COOP `same-origin`, needed by
  SQLite, cuts a popup off from its opener), authorization code + PKCE, `access_type=offline`, `prompt=select_account consent`,
  scopes `openid email drive.appdata`. Google returns to `/settings/storage?code=&state=` (SPA fallback; `unstable_settings`
  `initialRouteName: '(tabs)'` on web only, so the back arrow works); the screen calls `resumeRedirect` → `takeRedirectSignIn`
  (state checked against `ledger.google.pending`, code → `/api/google/token`, Drive scope must be granted) → the same `finish` as
  native. Refresh + access token in localStorage (`ledger.google`, per home-screen app); access tokens refreshed via
  `/api/google/refresh`; `invalid_grant` = signed out. `isCompletingSignIn()` makes `utils/sync.ts` skip syncs until the redirect is
  finished (else a sync of the previous account could land under the new one). A sign-in that returns into Safari instead of the
  home-screen app lands in other storage: "Open Ledger from its home-screen icon and try again".
- **One-time setup (done 2026-11-10; secret verified: Google answers invalid_grant, not invalid_client, to a fake code)**: Google Cloud → Google Auth Platform → Clients → the **Web** client →
  Authorised redirect URIs: add `https://ledger-aerodactyl21.looiskylar.workers.dev/settings/storage` (and
  `http://127.0.0.1:8787/settings/storage` for local `wrangler dev`); copy (or "Add secret") the client secret →
  `npx wrangler secret put GOOGLE_CLIENT_SECRET` in a real terminal (via Claude's `!` it can't prompt and stores an **empty** secret →
  503 `not_configured`), or Cloudflare dashboard → Worker → Settings → Variables and Secrets. Secret rotation: same command.
- **Receipt photos**: `utils/photos.web.ts`, IndexedDB `ledger-receipts` / store `photos` (key = file name, value = JPEG Blob,
  longest side ≤ 2000 px, quality 0.7); object URLs made at start-up (`loadReceiptPhotos` in `_layout` `onInit`) so `receiptUri`
  stays synchronous. Picker = `<input type=file accept=image/*>` (+ `capture` for the camera), opened straight from the tap.
  Not in backups or sync (as native).
- **Share**: `utils/share.web.ts`: touch devices use the Web Share API with the file (Save to Files, Drive, AirDrop…), else download.
- **Updates**: service worker (`skipWaiting`/`clientsClaim`); More → Check for updates fetches `/version.json` (not precached) and
  compares it with the page's `ledger-build` meta; if newer, `reg.update()` + wait for the new worker, then Restart = reload.
- **Dialogs**: `Alert.alert` → `useWebAlerts` queue → `components/AlertHost.web.tsx` (iPhone-style dialog; Escape/backdrop only with
  a Cancel button or `cancelable`). The native `AlertHost.tsx` renders nothing.
- **App feel** (`public/index.html` `#ledger-app-feel`): no tap highlight, no double-tap zoom, no page bounce, no text selection or
  copy menu on long-press (inputs and `selectable` Text excepted). Text fields are ≥ 16 px (iOS zooms into smaller ones).
- Native only: iPhone Shortcuts import (`ledger://` deep links can't open a home-screen web app; Android doesn't have it either).

## Automatic capture (import inbox) — plan `~/.claude/plans/twinkly-humming-cocoa.md`
Every source → `Candidate` → `addCandidates` (`db/imports.ts`; dedupe below) → inbox → `confirmItems` (form values → `formToEntries` → `createTransaction`) or the entry form
(`transaction/new?importId=&choice=`, `markAdded` on save). Nothing is booked without the user. Suggestions: account from
`import_links`, category from `import_rules`, else `knownCategory`; card "PAYMENT - THANK YOU" → transfer from the card's bank.
`listPending` flags a posted transaction on the same account/amount within ±3 days (`matchId`). Old handled items purged after 90 days.
**Dedupe (2026-11-13; rule: when unsure keep both, never drop silently):**
- Exact repeat: `fingerprint` (bank, card digits, date, **time**, direction, currency, amount, merchant key, batch occurrence).
- Same purchase reported another way: `nearTwin` merges into the existing item (fills blanks) when it comes from another
  source, or another app (`bank IS NOT ?`: a Google Wallet tap has no bank), with the same amount/currency/direction and a
  compatible bank/card. The window is ±1 day (`LIVE_MATCH_DAYS`), or ±3 (`MATCH_DAYS`) when a PDF statement line is involved.
  The merchants must look alike (`sameMerchant` in `domain/importing/match.ts`).
- Known residual (would need a "sources seen" column): two same-merchant, same-amount, same-day spends where the email
  arrives for both but the push for only one → the 2nd email merges into the 1st item.
- Opt-in: features live in `utils/capture.ts` `CAPTURE_FEATURES` (key, title, description, needs, `available()`, `enable()`);
  per-phone `capture_<key>` + `capture_offered` settings (`db/capture.ts`), kept across restore/pull (`DEVICE_SETTING_PREFIX`).
  A new feature added there is offered once (setup screen), then lives under the Trans. tab's tray icon (Import transactions). Paste needs no opt-in.
- [x] Phase 1 (JS only): inbox, alert parser (DBS/POSB, OCBC, UOB, Citi, HSBC, SC wording), paste a message, iPhone Shortcuts deep link,
      Trans. banner + More → Import transactions, opt-in at setup, Refund type, friend paybacks; 147 tests (all suites). Alert wording is from typical alerts: check against the user's real ones.
- [x] 2026-11-13: parser checked against the user's real Android notifications (`fixtures-private/notifications-2026-11-13.json`,
      git-ignored; anonymised copies in `domain/__tests__/importing.test.ts`): DBS Funds Transfer / PayNow, OCBC NETS QR, SC debit card,
      Google Wallet tap, IBKR trade. Fixed: DBS transfer-limit notices were read as S$10,000 spending (now ignored), payee after
      "payment/PayNow … to", "at 01:30pm" taken as the merchant, OCBC "Account (-123456)" hint, SC "12-Nov-2601:49 AM" glued time,
      "Cashback debit card" read as money in, Google Wallet merchant = title (`WALLET_APP` sender). Inbox: "PayNow/transfer … to
      MariBank / ibkr" suggests a transfer to the user's only account at that bank (`banks.logo`) or platform (`accounts.brand`)
      (`ownAccountNamed` in `db/imports.ts`, transfer wording required); insurers → Insurance. 170 tests.
- [ ] Phase 2 (native, new APK 1.3.0): Android notification listener (local Expo module) + PDF statements (pdf.js; per-bank parsers
      from the user's real statements in git-ignored `fixtures-private/`, anonymised fixtures committed). Listener: pass
      `title + '\n' + text` with `sender` = package name; when the text has no time (Google Wallet) pass the notification's own
      time (`when`) as `time`, so two same-amount taps on one day stay two; skip re-posted notifications by Android's key.
      Samples still missing: MariBank, money received (PayNow in, salary), DBS card spend.
      Each new feature goes in `CAPTURE_FEATURES` so it is offered once.
- [ ] Phase 3: Gmail bank alert emails (`gmail.readonly`, unverified-app warning is fine for personal use)

## Next: automatic balances from bank / investment app APIs (requested 2026-11-02)
Goal: accounts linked to a bank or investment platform update their balance automatically, on top of the import
inbox (which brings in individual transactions). Not started; plan before building. Points to work out:
- Which providers have an API the user can use for free as an individual: Singapore banks (DBS/POSB, OCBC, UOB… mostly
  partner-only APIs; SGFinDex is consent-based via Singpass but aimed at licensed institutions), investment platforms
  (`SG_INVESTMENTS`: e.g. brokers/crypto exchanges with personal read-only API keys such as Coinhako, IBKR, Tiger/Moomoo;
  robo-advisors usually none). Record per provider: API exists, auth (API key / OAuth), cost, terms for personal use.
- Link: an account (`accounts.bank_id` / `accounts.brand`) ↔ a provider connection; credentials in SecureStore, never
  in the database, backups or Drive snapshots.
- Booking: a fetched balance differs from the books → post the difference as a balancing transaction the user approves
  (investments: unrealised gain/loss to an income/expense category such as "Investment gain"; banks: send it to the import inbox to
  explain), never overwrite balances silently; keep double entry.
- Where it runs: on launch / pull-to-refresh on the phone (no server, stays free); some APIs need CORS-free native fetch (no web).
- Fallback where no API exists: statement/alert import (Phase 2) or a quick "Update balance" entry on the account page.

**Research 2026-11-12** (web sources; re-check before building). An app can't read another app's data (Android/iOS sandbox); the
routes are: their notifications, their emails, or the provider's own API with a key the user creates.
| Provider | Route for a personal app | Notes |
|---|---|---|
| DBS/POSB, OCBC, UOB (banks) | none (APIs are corporate: DBS RAPID, OCBC, UOB Infinity) | use notifications / email / PDF statements |
| SGFinDex (banks, CDP, CPF, HDB, insurers) | not possible | consumer must integrate Singpass (ACRA-registered entity + GovTech approval); month-end balances only, no transactions |
| Aggregators (Finverse etc.) | not free | business contract, per-connection/transaction fees |
| IBKR | Flex Web Service: token (6 h–1 y expiry) + query id; SendRequest → GetStatement | read-only by design; positions, trades, cash; best fit |
| Tiger Brokers | OpenAPI: funded account → activate in Developer Center → tiger_id + private key (or OAuth2) | key can trade: store with care |
| moomoo | OpenAPI: complete API questionnaire + agreements; REST or the OpenD gateway | positions, funds, cash logs, deals; check auth details |
| Coinhako | public API in beta; key by emailing hello@coinhako.com; ECDSA-signed requests | balances, wallets, deposits/withdrawals |
| Other crypto exchanges | read-only API keys are common | read-only scope only, never withdrawal |
| Syfe, StashAway, Endowus, Chocolate Finance, GXS | no public API found | "Update balance" or statement/email import |
| Apple FinanceKit | not possible | Apple Card (US) only, needs the paid account + entitlement |
Permissions/requirements per route: **Android notifications** = Ledger needs Notification access (Settings toggle; a sideloaded APK
first needs App info → ⋮ → Allow restricted settings, Android 13+), battery optimisation off for Ledger, and each bank app's
transaction push alerts on (Android 15 hides OTP notifications from untrusted listeners: fine, we don't want them). **Gmail** (works
on the iPhone web app too) = `gmail.readonly` consent (restricted scope: unverified-app warning, ≤ 100 users, fine) + the bank's
email alerts on. **Broker/exchange APIs** = the user creates a read-only key/token in the provider's portal and pastes it in;
SecureStore only. **iPhone native only**: Shortcuts automations (Message / Wallet transaction triggers; not verified yet) → `ledger://import`.

**The user's providers (2026-11-12)** and the route for each:
- Banks (no API; Android notification listener + email alerts; PDF statements as backup). The user must lower the alert thresholds:
  **DBS/POSB** digibank → More → App & Security Settings → Manage Notifications (card alerts default S$500, transfers S$100;
  push/email/SMS). **OCBC** app → More → Profile & app settings → Manage notifications → Card transactions → threshold (can be
  S$0.01; push + email once push is registered). **Standard Chartered**: no SMS since 2021, email and/or push via SC Mobile
  (enable Inbox Notifications in SC Mobile); card threshold default S$500, changed in Online Banking. **MariBank** app → Me →
  General Settings → Personal Banking Notifications → Product Transaction Alerts (card ≥ S$100, savings outgoing ≥ S$0.01 by
  default). Unknown until samples: whether pushes carry amount + merchant (some "secure" pushes may not) and whether money *in* is alerted.
- Brokers with an API: **moomoo** (OAuth 2.1 + PKCE, scope `trade:read` = assets, positions, orders, fills: read-only, browser
  consent like Google; or AppKey + private key), **Longbridge** (OAuth 2.0, or legacy app key/secret + access token that expires
  after 90 days; positions, balance, cash flow; free), **IBKR** (Flex Web Service token + query id, read-only), **uSmart** (Open API
  for customers with assets, apply on their site; SG endpoints e.g. `/asset-center-sg/open-api/stock-holding`), **IG** (REST API key
  from a live account; login needs username + password + key, i.e. Ledger would hold the IG password: ask first; IG Markets is a
  separate mobile-only platform from IG Trading, API access likely IG Trading only — confirm with IG).
- No API: **Syfe** (monthly PDF statement in the app: month-end holdings + all executed transactions → PDF import),
  **Chocolate Finance** (nothing found → "Update balance").
- **Google Wallet**: no API to read a user's payments (the Wallet API issues passes; transaction APIs are for payment partners).
  But after each phone tap it posts a notification with merchant, amount and card (a few minutes later, silent) → the same
  notification listener, one parser for every card in Wallet; card → account via `import_links`; the bank's own alert for the same
  spend is merged (`nearTwin`, ±1 day). Only phone taps (not physical card, online, PayNow); may show a pre-auth amount (hotel, fuel).
  Wallet's detail screen (exact time, Google's virtual card number, transaction ID) can't be read: app sandbox. **Never use an
  Accessibility service** to read other apps: OCBC, DBS and UOB block their apps while a sideloaded app holds Accessibility
  (anti-malware since 2023). Use the notification's own time; the listener should log all notification extras once, in case
  Wallet puts the transaction ID there (a perfect dedupe key).
- Only one device needs to fetch: results are transactions in the books, which reach the other phone through Drive sync.

## Next Steps
**Shipped (2026-11-07): the review fixes** — `eas update` group 95c8bb47-9ca4-4aa2-a3a9-31b078142e2d (runtime 1.2.0, Android + iOS),
web deployed (version c4737f17), `main` pushed. The user applies it with More → Check for updates → Restart; after that the
Passcode row is gone from More and Ledger opens without a PIN. If it seems missing, check the More footer line (update date).

**Next (2026-11-01):** release 1.2.0 (see Progress), together with automatic capture Phase 2 if the user's samples arrive first.
Then: automatic balances from bank / investment app APIs (see "Next: automatic balances…" under Automatic capture).
Still open from before: native iPhone app (see "iPhone native app (free)"): user installs the `.ipa` via SideStore → note the
bundle id SideStore shows → iOS OAuth client → build with Drive sync. (On hold since web parity: it only adds Shortcuts import.)

**Decision (2026-10-22): free / most economical for both platforms — personal app.** No Apple Developer Program ($99/yr), no
paid services. Android = APK + `eas update`; iPhone = the web app (PWA). Status found on 2026-10-22: Google Drive sync is **off**
(`webClientId` is `""`, so Data storage shows "not set up"; never tested against real Google) and absent from the web app; the
manual More → Backup works on both (Android share sheet → Drive app; iPhone download → Files / iCloud Drive). The phone was on
APK 1.0.0 (runtime 1.0.0), so 1.1.0 updates never reached it; now on 1.1.0 and updates work. (Drive is now on: see Round 5.)

1. **Easy, frequent updates (free) — done 2026-11-12:** More → Check for updates, and `npm run release` / `npm run build:apk`
   (see Shipping updates).
   - Optional: GitHub Actions on push to `main` running the same (secrets `EXPO_TOKEN`, `CLOUDFLARE_API_TOKEN`; free).
2. **Google Drive sync on Android — done 2026-10-23** (steps kept for reference, e.g. a new keystore or a native iOS client):
   1. expo.dev → project ledger → Credentials → Android → `com.ilovelapras.ledger` → copy the keystore **SHA-1**.
      (Owner account aerodactyl21 = ok559260@gmail.com; SHA-1 `FB:72:BF:D0:E2:56:0E:0E:34:69:02:9C:BC:96:07:E1:B4:4C:1F:09`.)
   2. console.cloud.google.com: new project "Ledger" → APIs & Services → Library → enable **Google Drive API**.
   3. Google Auth Platform → Get started: app name Ledger, External, support/contact email; Data Access → add scope
      `.../auth/drive.appdata` manually (non-sensitive, no review); Branding: home page = the workers.dev URL, privacy + terms =
      `/privacy.html`, authorised domain `looiskylar.workers.dev`; Audience → **Publish app** (Testing mode signs out every 7 days).
      The "requires verification" banner / brand-verification issues can be ignored (only for sensitive scopes / logo).
   4. Clients → create **Android** client (package `com.ilovelapras.ledger` + SHA-1) and **Web application** client.
   5. Put the Web client id in `app.json` `expo.extra.google.webClientId`. APK 1.1.0 already has the native sign-in module and
      `extra` ships inside OTA updates, so try `eas update` first (no new APK); only if sign-in fails, bump the version + new APK.
   6. Test: More → Data storage → Google Drive; conflict prompt, switching accounts, offline then online.
3. **Done 2026-11-10 (the web app is now a full alternative to the sideloaded iPhone app):** browser Google sign-in by redirect +
   Worker (not the GIS token client: popups break under COOP, and its tokens can't refresh in the background). Receipt photos
   work too. Waiting on the user's one-time setup (see "Web app (iPhone / iPad / Mac)").
4. **iCloud:** no automatic iCloud on the free plan (needs a native app or CloudKit JS, both need the paid Apple account; Android
   can't use it anyway). Keep the manual way: More → Backup & restore → Back up now on the iPhone → save to iCloud Drive in Files. Google Drive is the sync
   between the two phones. Revisit only if the user later decides to pay for the Apple Developer Program.
5. Still to do from testing: check the keypad bottom row on a real Android phone and iPhone (only verified in code + web);
   manual pass of the iPhone web app.
6. Security fixes from the review: done 2026-11-07 (see Progress; the screen-cover and PIN-delay items went away with the passcode).
   Later: encrypted backups/snapshots.
7. Code-health phases 3–6 (plan in `~/.claude/plans/can-you-read-my-fizzy-lecun.md` history): semantic theme tokens + shared UI
   primitives (prerequisite for dark mode), split `EntryForm` (763 lines) and `(tabs)/index.tsx`, move form/aggregation rules into
   `domain/`, data-driven account-group capabilities instead of `'card'`/`'debit_card'` checks, per-table query invalidation,
   quarantine unused v1 modules (reconcile, payees, reversals, formal reports, lock date), exact integer FX math, ESLint + `@types/node`.
8. Dark mode (after step 7's theme tokens)
9. Bank statement / CSV import → PDF statements are automatic capture Phase 2; CSV still open
10. Receipt OCR (deferred); sync receipt photos (deferred)

## Cloud storage (More → Data storage)
- The user chooses **On this device** (default) or **Google Drive**; Drive can be switched to another Google account.
  Each account has its own books. Switching first pushes unsynced changes to the current account (refused if that fails),
  then asks: account with data → Load its data / Overwrite it with this phone's data (confirmed); never-used account →
  Start empty (`startEmptyBooks`, keeps this phone's import choices, → onboarding) / Copy this phone's data. The first connection from
  "On this device" uploads, or shows the conflict prompt if the account has data. `decideSync(…, prefer)` applies the choice.
- Whole-database snapshot (`db/sync.ts`, same data as a backup + version) in the account's hidden `appDataFolder` as `ledger-sync.json`;
  version/device id are in the Drive file's `appProperties`, so checking for changes needs no download.
- `domain/sync.ts` `decideSync` (tested) → none / push / pull / conflict (both sides changed: user picks a copy).
  `utils/sync.ts` runs it; `components/SyncRunner.tsx` syncs on launch, on foreground and ~4 s after each write.
- Device-only state lives in SecureStore (`utils/syncState.ts`, `googleAuth.ts` tokens), never in the database;
  `capture_*` import choices are kept across a pull (`keepingDeviceSettings`). Receipt photos are not synced; snapshots are not encrypted.
- Sign-in: `@react-native-google-signin/google-signin` (native Google sign-in; Google blocks browser redirects into Android apps).
  Not in Expo Go. Google Cloud: Drive API enabled; consent screen "In production" (`drive.appdata` is non-sensitive, no review);
  OAuth clients: **Android** (package `com.ilovelapras.ledger` + SHA-1 of the EAS keystore, from expo.dev → Credentials) and **Web**
  (its id goes in `app.json` `expo.extra.google.webClientId`). iPhone: add an **iOS** client (bundle id as installed by SideStore),
  put its id in `expo.extra.google.iosClientId` and add the `@react-native-google-signin/google-signin` config plugin with
  `iosUrlScheme` (= reversed iOS client id), then rebuild the `.ipa`; until then `isGoogleConfigured()` is false on iOS. The web build
  signs in with the **Web** client by redirect (see "Web app"), so the iPhone/iPad/Mac web apps and Android share one Drive copy.
- Google Cloud set up 2026-10-23 (project "Ledger", published "In production", brand verification not done and not
  needed). Web client id is in `app.json`; privacy/terms page `public/privacy.html` for the consent screen.
  Sign-in verified on Android; account switching not yet tested on a phone.

## Shipping updates (how the user gets changes)
**The user updates the Android app themselves: More → Check for updates → Restart.**
**Claude: ship every finished change with `npm run release`, never by running the steps by hand** (user's request, 2026-11-12).
1. Commit on `main` (merge the branch first), then `npm run release -- "what changed"` (`scripts/release.mjs`). It stops if:
   not on `main`, uncommitted changes, behind `origin/main`, not signed in (Expo → user runs `! npx eas-cli login`; Cloudflare →
   `! npx wrangler login`), `npm test` / `tsc` fail, or a change needs a new APK (step 2). Then it runs `npm run deploy:web` →
   `eas update` (channel `preview`, runtime = `expo.version`, Android + sideloaded iPhone) → annotated tag `release-YYYYMMDD-HHMM`
   (message, web version id, update group: no need to note those ids here by hand) → pushes `main` + tags.
   `--dry-run` = checks only. `--web-only` / `--app-only` = one side (a web-only fix needs no `eas update`).
2. Native check: compares HEAD with tag `apk-<expo.version>`, the commit the installed APK was built from (`apk-1.2.0` = 80029ab).
   Flags: new/changed packages with native code (lockfile versions; `node_modules/<pkg>` has android/ios, a podspec or
   expo-module.config.json), new/changed `app.json` settings outside `extra`/`web` (removals are fine), changed icon/splash files,
   patches touching android/ios. An update needing native code the APK lacks can crash it on open. If flagged: bump
   `expo.version`, commit, `npm run build:apk` (EAS build `--wait`, then tags `apk-<version>` + pushes it) and the iOS workflow,
   then release. Pass `--native-ok` only after checking every flagged item is JS-only.
3. Tell the user: "Update ready: More → Check for updates → Restart" (and to reopen the iPhone web app).
- Check for updates (`app/(tabs)/more.tsx`, expo-updates `checkForUpdateAsync` / `fetchUpdateAsync` / `reloadAsync`) says
  "Up to date" or offers Restart; the line under More shows "Ledger 1.1.0 · update <date>" or "· built-in" (the APK's own code).
  Without the button an update only applies on the second launch after it was downloaded (force stop → open, twice).
- Updates only reach an APK with the same runtime (= `expo.version`: 1.2.0 since 2026-11-02, SDK 58). Native changes (new module/plugin, icon, splash,
  permissions) → bump `expo.version`, build a new APK (`npm run build:apk`), user installs it **over**
  the old one (never uninstall: that erases the data). An APK at an older version gets no updates at all.
- If the user says an update "isn't there": check Settings → Apps → Ledger version / the More footer line, not the features
  (OTA features look the same on old and new APKs).

## Free Tier Constraints
- EAS Build free plan: up to 15 Android (and 15 iOS) builds, low priority, 45-min timeout. Code-only changes: `eas update`
  (unlimited) to channel `preview`; runtime = app version, so **bump `expo.version` whenever native code/plugins change**.
- Cloudflare Workers static assets: free; deployed with `npm run deploy:web` (`wrangler.jsonc`). Only `/api/*` runs the Worker
  script (`run_worker_first`), well inside the free 100,000 requests/day.
- Apple: no paid account, so no EAS iOS build/TestFlight. The `.ipa` is built unsigned on GitHub Actions (`macos-26`): private repo
  free plan = 2,000 min/month with macOS counted ×10 → ~200 macOS min; a build takes ~7 min (first run 2026-10-23, Xcode 26.6, 17 MB .ipa) ≈ 25 builds/month. Only native changes need a build.
- With "On this device" storage the data is only on the phone: back up from More → Backup & restore regularly (photos are not in backups, nor in Drive sync).

## Known Issues
- Web build: `expo-sqlite` web is alpha. `patches/expo-sqlite+58.0.15.patch` (applied by `postinstall`) retries opening the OPFS
  files while a closing page still holds them (a reload or quick relaunch otherwise fails to open the database). The SDK 57
  one-byte result-length bug is fixed upstream in 58. Only one tab/window can have the database open. Each sync result is capped at 1 MB, so whole-table reads
  use `getAllPaged` (`db/client.ts`). Re-check the patch whenever expo-sqlite is upgraded.
- `public/_headers` must send `Cross-Origin-Embedder-Policy: require-corp` (not `credentialless`: Safari ignores it, so the
  iPhone gets no SharedArrayBuffer and the database never opens). It also sends `frame-ancestors 'none'` / `X-Frame-Options: DENY`,
  `nosniff` and `no-referrer` (2026-11-07; no script CSP: inline service-worker script + wasm). Bump `cacheId` in `workbox-config.js`
  when headers change (now `ledger-v3`).
- Web build stand-ins (`*.web.ts`): `utils/secureStorage` (localStorage), `share` (share sheet / download), `readPicked` (fetch),
  `photos` (IndexedDB), `googleAuth` (redirect sign-in), `appUpdates` (service worker), `webSetup` (Alert → in-app dialogs,
  `navigator.storage.persist()`). See "Web app (iPhone / iPad / Mac)".
- Workbox `navigateFallbackDenylist` keeps `/api/*` away from the cached `index.html`; `version.json` is in `globIgnores`.
- Windows PowerShell 5.1 does not support `&&`; chain with `;`. For commit messages with quotes use `git commit -F file`.
- Google sign-in needs an APK built with
  `@react-native-google-signin` (`utils/googleAuth.ts` loads it only if the native module exists, so Expo Go and older APKs don't crash).
- Existing debit cards that already have their own transactions/initial balance now show their bank's balance instead (their old entries remain in the database, not migrated).
- jest-expo is not used (peer-dep conflict with React Native); tests cover `domain/` and `db/` only.
- `.npmrc` sets `legacy-peer-deps=true`: `@react-native-community/datetimepicker` lists `react-native-windows` (pinned to an older
  React Native) as an optional peer, which otherwise stops `npm install` and EAS Build.
- SDK 58 upgrade (2026-11-01, branch `sdk-58`): `File.write()` is async (awaited in `utils/share.ts`); strict React Native types.
  Native change: needs `expo.version` 1.2.0 + new APK and `.ipa` (the 1.1.0 APK gets no OTA updates built on SDK 58).
  The store Expo Go now only runs SDK 58 projects.
- Lesson from v8 (2026-11-01): a migration that has run anywhere, including Expo Go or a local web build, must never be edited;
  add a new one. Editing v8 after Expo Go had run it gave "no such column: t.starred" until v9 repaired it.
- Web dev server (`npx expo start` → web) does not send the COOP/COEP headers (seen in SDK 57) (`enhanceMiddleware` in `metro.config.js` is
  ignored), so SQLite fails there; test the web app with `npm run build:web` + a static server that sends `public/_headers`.
- This PC has a virtual adapter (192.168.56.1); start Expo with `REACT_NATIVE_PACKAGER_HOSTNAME=<Wi-Fi IP>` (or enter
  `exp://<Wi-Fi IP>:8081` in Expo Go) if the phone can't connect.
- Expo Go's floating "Tools" button can cover the top-right header buttons while developing.
- Android launchers may keep showing the old app icon after a new APK is installed over the old one: remove and re-add the
  home-screen shortcut, or restart the phone (never uninstall the app: that erases the data).
- The icon files are generated from `assets/app-logo.png` (crop 170..854 of the 1024 image, the red tile without its grey border);
  regenerate all of them together if the logo changes (icon change = new APK).

## iPhone native app (free)
- Build: GitHub → Actions → "iOS build" → Run workflow (`.github/workflows/ios-build.yml`: `expo prebuild` → `pod install` →
  unsigned Release `xcodebuild` → `Ledger.ipa` artifact, kept 30 days). Or `gh workflow run ios-build.yml --ref main`.
- Install: iPhone Settings → Privacy & Security → Developer Mode on; SideStore set up once from the Windows PC (pairing file, free
  Apple ID, LocalDevVPN on the phone); open `Ledger.ipa` in SideStore. Install new builds **over** the old one (data kept).
- 7-day signature: refreshed **on the phone** (can't be done from the PC/GitHub). Shortcuts → Automation → Time of Day (daily) →
  SideStore "Refresh All" → Run Immediately. After a big iOS update / phone reset SideStore may need its pairing file redone (PC).
  If the app ever won't open, open SideStore → Refresh; data is kept. Free Apple ID: max 3 sideloaded apps.
- Updates: `app.json` `updates.requestHeaders.expo-channel-name = preview` (a non-EAS build has no channel), runtime = app version,
  so the same `eas update` reaches Android and iPhone; More → Check for updates.
- Move data from the web app: web app More → Backup & restore → Back up now → Files; native app → Restore (or Drive sync).

## How to Run
```powershell
cd C:\Users\loois\ledger
npm test                 # domain + database tests
npx tsc --noEmit         # type-check
npx expo start --clear   # scan the QR code with Expo Go (iPhone camera / Android Expo Go app)
npm run release -- "what changed"   # ship: checks + web deploy + eas update + tag (see Shipping updates)
npm run build:apk        # new APK after a native change (bump expo.version first; free tier: 15 Android builds)
npm run deploy:web       # web/PWA build (service worker for offline) → Cloudflare (wrangler deploy); release runs it
```
