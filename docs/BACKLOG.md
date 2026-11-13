# Backlog

Code-health and UI items from the repo review of 2026-11-13, with their status. Feature work (capture Phase 2,
automatic balances, dark mode…) is in [ROADMAP.md](ROADMAP.md); what was done, and when, is in [CHANGELOG.md](CHANGELOG.md).

Status: **done**, **part** (started; what remains is stated), **open**, **decide** (needs the user's call).

Re-checked against the code on 2026-11-13 (second pass). Several items were already done in the code although this file
still listed them as open (marked "found done" below); the rest was done in that pass or is listed as still open.

## Start here (next session)

Where things stand (end of 2026-11-13): the second pass is finished and checked (212 tests in 31 suites, `tsc`, lint,
web build all pass) but it was made in a **downloaded copy without `.git`**
(`C:\Users\sp16566\Documents\Projects\ledger-main\ledger-main`), so it is **not committed, pushed or released**, and
**no screen has been looked at** (the browser couldn't reach the local server). The user said the rest can wait.

Do these in order:

1. **Get the changes into the real repo.** Copy this folder over the real checkout (keep its `.git`; skip
   `node_modules/`), then `git status` / `git diff` to review. Expect:
   - moved: `utils/` → `services/`; `app/settings/backup.tsx`, `export.tsx` → `app/data/`; `app/settings/favorites.tsx`,
     `favorites-add.tsx` → `app/favorites/index.tsx`, `add.tsx`; `app/setup/import.tsx` → `app/onboarding/import.tsx`;
     `db/__tests__/ledger.test.ts` → `engine.test.ts`.
   - new: `components/transactions/`, `domain/accountGroups.ts`, `domain/entryValues.ts`, `domain/accountForm.ts`,
     `db/accountsView.ts`, `db/entryForm.ts`, `hooks/useEnterKey.ts`, `eslint.config.js`, the split `db/__tests__/*.test.ts`.
   - removed: `components/mm/entryValues.ts`, `db/__tests__/tracker.test.ts`, `db/reconcile.ts` (S3).
2. **Install and check.** `npm ci` (new dev packages `eslint`, `eslint-config-expo`, `@types/node`), then `npm test`,
   `npx tsc --noEmit`, `npm run lint`, `npm run build:web`. On npm 11.20+ approve install scripts first if `preview` /
   `deploy:web` complain (`docs/KNOWN_ISSUES.md`).
3. **Look at the changed screens** with `npm run preview` or on the phone (Expo Go):
   - Trans.: all five views, search, pull-to-refresh; Delete a transaction → "Transaction deleted · Undo".
   - Accounts: rows, "Net worth" header, add chips; Add / Edit account and bank (Delete is the shared red outline button).
   - Stats: category rows, Income / Exp. tabs; a category drill-down (now a scrolling list).
   - More: "Erase all data" in its own section at the bottom; Favourites, Backup & restore, Export still open.
   - Budget setting → One month only: × on "this month" clears the override.
   - Import inbox: bigger chips; Undo after Dismiss, Add and "Same".
   - Onboarding (incl. the import step), Data storage ("Last synced" date).
   - Web only: Enter saves a new entry; Escape closes a sheet.
4. **Commit and ship.** Commit (from the default branch, branch first if you prefer), push, check GitHub → Actions → CI is
   green (it now runs lint too), then `npm run release -- "lint, refactors, undo, accessibility"`. No native change, so no
   new APK. Delete the stale branches `web-parity` (local) and `origin/ledger-app`.
5. **Then, when there is time** (all optional, nothing is broken):
   - S3: decide about the test-only engine functions (below).
   - S4.3 / S4.4: split the entry-form and account-form JSX into smaller components.
   - S5: merge the look-alike controls (segmented tabs, pick rows, tiles, totals headers, round buttons).
   - S6: rename `components/mm/` and split `Common.tsx` / `Sheets.tsx` (with S5).
   - U3 / U11 / U13 leftovers; S8 + U8 when the notification capture work starts (ROADMAP "Next").

## Structure

### S1. `CLAUDE.md` was five documents in one — done
Split into `docs/` on 2026-11-13. Second pass: the "see <section name>" references are links now, and `docs/ROADMAP.md` is
pruned to what is still to come (finished items live in the changelog; the Google Cloud steps stay as reference).

### S2. No lint, no CI — done (one option left)
- done: `.github/workflows/ci.yml` runs type-check, **lint** and tests on push to `main` and on pull requests.
- done: ESLint 9 + `eslint-config-expo` (`eslint.config.js`), `npm run lint` (no warnings allowed), also run by
  `npm run release`. Fixed what it found: a hook-named function that wasn't a hook (`storage.tsx`), a ref written during
  render (`SyncRunner`), a recursive `useCallback` (`useSync`, now a plain `runSync`), state reset in effects
  (`PromptModal`, `People`), a variable reassigned inside `map` (`Charts`), duplicate and unused imports.
  `react/no-unescaped-entities` is off (an HTML rule; apostrophes in `<Text>` are fine).
- done: `@types/node` in `devDependencies`.
- option: a release workflow on push to `main` (needs the `EXPO_TOKEN` and `CLOUDFLARE_API_TOKEN` secrets): in ROADMAP.

### S3. Unused v1 engine code — part (one decision left)
Done on 2026-11-13: unreferenced code removed (see the changelog).
- done: `db/reconcile.ts` and its test deleted at the user's request (statement import will go through the import inbox).
  The `reconciliations` table and the `cleared = 'reconciled'` status stay (migrations are never edited; old backups may
  have them), and `updateTransaction` / `voidTransaction` still refuse to touch a reconciled entry.
- decide: engine functions only the tests call: `reverseTransaction`, `listTransactions`, `journalCsv`, `createAccount`,
  `deleteAccount`, `ensurePayee` (and the payee path in `createTransaction`: no screen sets `payee_id`). Remove with their
  tests, or keep as the engine's reference behaviour.
- kept on purpose: `getTrialBalance` / `getBalanceSheet` / `getProfitAndLoss` (tests prove the books balance), `getAudit`;
  tables `payees`, `reconciliations`, `audit_log`, v2 `favorites` (migrations are never edited; old backups have them).

### S4. Large screens mix data shaping with rendering — part
1. done: Accounts tab view model → `db/accountsView.ts` `accountsView(balances, headers, banks)`, 5 tests (debit card counted
   once, cards and loans only under their bank, an investment in both places, liabilities positive, empty groups).
2. done: Trans. tab views → `components/transactions/` (`DailyView`, `CalendarView`, `PeriodViews`, `SummaryView`,
   `SearchView`, `DayHeader`); `app/(tabs)/index.tsx` 552 → 148 lines.
3. part: the rules are out of `EntryForm.tsx` and tested: `domain/entryCheck.ts` `entryProblem` (found done),
   `db/entryForm.ts` `saveEntry` (update / instalments / repeat / create, photos, star, last account) and
   `transactionEntryValues`, `domain/entryValues.ts` `switchMode` / `resetForNext` / `newEntryValues`; 9 tests.
   open: split the JSX into `components/entry/` (`ModeTabs`, `IncomeKindTabs`, `AmountRows`, `RepeatFields`,
   `PhotoStrip`, the sheets block); `EntryForm.tsx` is still about 790 lines. Needs a look on screen after.
4. part: `domain/accountForm.ts` `parseOpening(text, rate, currency, base)` replaces the two copies; 3 tests.
   open: split the JSX of `app/account/edit.tsx` into `BankAccountFields`, `CardFields`, `InvestmentFields`.
5. done: `domain/accountGroups.ts`: `ACCOUNT_GROUPS` with flags (`holdsBank`, `needsBank`, `mayLinkBank`, `mirrorsBank`,
   `hasStatement`, `hasMaturity`, `isPerson`), `groupInfo`, the bank lists derived from the flags; screens and
   `db/moneyAccounts.ts` ask the flags instead of comparing keys (SQL `WHERE grp = …` stays). 3 tests.

### S5. No shared UI primitives — part
- done (2026-11-13): `components/ui/` `SectionLabel`, `ListItem`, `FormRow`, `PrimaryButton`, `FooterBar`, `EmptyText`,
  `Chevron`; `pickedAccountId`.
- found done: `Chip` (Trans. search and Stats use it), `EmptyState`, `Toast`, `theme.ts` + `colors.json` moved to
  `components/ui/`.
- done (second pass): `DangerButton` now used by Delete/Hide account and Delete bank (it existed, unused).
- open, each needs a look on screen because the copies differ slightly:
  - `SegmentedControl`: `SubTabs` (`Common`), entry-form mode tabs and income-kind tabs, `ScopeToggle` (entry form),
    budgets "Every month / One month only", Stats Income / Exp. Settle on underline tabs and filled segments.
  - `PickRow` (entry form) and `Pick` (account form).
  - The 3-column tile: `Tile`, `BankTile` (`Sheets`), `app/bank/edit.tsx`.
  - `TotalsBar` / `Cell` (`Common`) and `Head` (Accounts); `Card` + `Line` (`SummaryView`) and the card statement box.
  - The inbox's own small `Chip` (now 36 px) vs `components/ui` `Chip`; `AddChip` (Accounts).
  - Round floating buttons: `Fab` (`Common`) and the inline ones on the account page (+, Pay, Settle up).
  - `Option` (Data storage) could be `ListItem` with a `right` slot.

### S6. Naming and placement — part
- done: `utils/` → `services/` (sync, Google auth, Drive, photos, updates, share, capture, platform stand-ins).
- done: `app/setup/import.tsx` → `app/onboarding/import.tsx`; Favourites → `app/favorites/`; Backup and Export →
  `app/data/`. Data storage stays at `app/settings/storage.tsx`: it is the Google sign-in redirect URI.
- done: `components/mm/` no longer holds non-components: `entryValues` → `domain/entryValues.ts` + `db/entryForm.ts`,
  `usePeriodPrefs` → `hooks/useLedger.ts`, `categoryLabel` → `db/stats.ts` (theme was found moved already).
- done: `transactions.description` / `memo` carry comments: shown as "Note" / "Description".
- open: rename `components/mm/` (opaque) and split `Common.tsx` / `Sheets.tsx` by what they are; best done with S5.
- open: stale branches `web-parity` (local) and `origin/ledger-app`: delete in the real checkout.

### S7. Tests — done
`db/__tests__/tracker.test.ts` is split by subject: `schema`, `accounts`, `banks`, `cards`, `recurrences`, `favorites`,
`stats` (incl. Household / Personal), `budgets`, `categories`, `backup`, `sync`; shared `setup()` / `expense()` are in
`testDb.ts`. `ledger.test.ts` → `engine.test.ts`. Component tests stay out (`jest-expo` conflicts with this React Native);
S4 moved the rules to where they are tested.

### S8. Groundwork before the notification and API capture work — open
Do this together with the notification listener; none of it has anything to act on before then.
- An exact allowlist of sender app package names (the user's banks); store nothing from any other notification.
  `domain/importing/alerts.ts` `SENDERS` only recognises the bank from text today.
- Each consent card says what is read, what is kept, and how to turn it off.
- A "delete imported messages" action (raw text is already cleared once an item is handled, and on Dismiss).
- Broker and exchange keys: read-only scope, SecureStore only (already the rule in `docs/CAPTURE.md`).
- A "sources seen" column on `import_items` (new migration v10) for the dedupe gap noted in `docs/CAPTURE.md`.

### S9. Small leftovers — done
- `package.json` `version` = 1.2.0 (as `app.json`).
- `metro.config.js`: the header hook was re-tested on SDK 58 and still doesn't reach the page; removed
  (`docs/KNOWN_ISSUES.md`).
- `eas.json`: only the `preview` profile (the one every build uses).
- `.gitignore` lets CSV files under `__tests__/` and `__fixtures__/` through.
- More reads the sync state once and when the tab comes back into view, not on every render.

## User interface

### U1. The brand colour is the expense red — found done
`brand` is maroon `#7a1622`; `expense` red and `danger` are separate tokens.

### U2. No colour tokens — done
Found done: `components/ui/colors.json` → Tailwind classes and `theme.ts`; no `gray-…` classes left. Second pass: the last
four hex values in screens (disabled-button pink, budget toggle tint) are tokens now. Left on purpose: the chart palette
(`Charts.tsx`) and the iOS-style dialog colours (`AlertHost.web.tsx`).

### U3. Contrast and text size — part
- found done: `muted` (`#636b78`) is the lightest informative text; `PercentBadge` uses dark text.
- done: no text under 12 px left (seven 10–11 px labels and a chart label raised).
- open: check fixed heights (`h-12`, `h-16` calendar cells) with the phone's font size turned up.

### U4. Saving a new entry takes an extra tap — found done
The keypad shows Save once the entry is complete, and the missing-field hint.

### U5. Import inbox touch targets and undo — done
Undo logic was found in `db/` (`reopenItems`, `restoreTransaction`, tested) but unused. Now: Dismiss, Add and "Same" in
the inbox and Delete on a transaction show a bar with Undo. Inbox chips are 36 px tall (plus hit slop) and the per-row
dismiss is a 44 px target.

### U6. Trans. tab chrome — found done
The All / Household / Personal filter is a chip on the period row (`ScopeChip`).

### U7. Hidden long-press actions — done
Account edit (the account page has Edit), add on a calendar day (the day's list has an add button) and remove a photo
(× on the photo) were found visible already. Budget setting now shows × on "this month" to clear the override.

### U8. Import is two screens that link to each other — open
One **Connections** screen per source (status, switch, "what this reads", test button), the inbox as the review list, and
"Balance from <provider> · updated <time> · Refresh" on a linked account. Build it with S8, when the sources exist.

### U9. Sync is invisible outside More → Data storage — found done
Cloud icon in the Trans. header (`useSyncIndicator`), pull-to-refresh on Daily.

### U10. Entry speed — found done
Most-used categories at the top of the category sheet, note suggestions, the account sheet grouped by section
(`accountPickSections`), an emoji grid (`EmojiGrid`).

### U11. Accessibility — part
- found done: `TxListItem` has one composed label; `ListItem` and `PrimaryButton` set roles.
- done: account rows, bank account rows, Stats category rows and the Income / Exp. tabs read as one label with a role
  (liabilities say "owed").
- open: amounts still rely on blue / red on screen; a sign or arrow would need a look against Money Manager's style.

### U12. Wide screens — done
Found done: a centred column on the web, Escape closes sheets. Done: Enter saves the entry form on the web
(`hooks/useEnterKey.ts`; ignored in multi-line boxes, on buttons and while a sheet or dialog is open). Not tried in a
browser yet.

### U13. Smaller items — part
- found done: donut with the total in the middle and slices under 3% as "Other"; display date formats in
  `domain/dates.ts`; empty states (`EmptyState`); a "Saved" bar after saving.
- done: the category drill-down is a `FlatList`; "this phone" → "this device" in copy the web also shows; Data storage's
  "Last synced" uses `displayDateTime`; Erase all data has its own section at the bottom of More; the Accounts tab says
  "Net worth".
- open: the import inbox still renders in a `ScrollView` (usually a few items); a net-worth trend.
