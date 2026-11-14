# Backlog

Code-health and UI items from the repo review of 2026-11-13, with their status. Feature work (capture Phase 2,
automatic balances, dark mode…) is in [ROADMAP.md](ROADMAP.md); what was done, and when, is in [CHANGELOG.md](CHANGELOG.md).

Status: **done**, **part** (started; what remains is stated), **open**, **decide** (needs the user's call).

Re-checked against the code on 2026-11-13 (second pass). Several items were already done in the code although this file
still listed them as open (marked "found done" below); the rest was done in that pass or is listed as still open.

## Start here (next session)

Where things stand (2026-11-15): the second pass of 2026-11-13 was installed, checked, looked at screen by screen in the
web build (headless Edge at phone size, Playwright) and **released**; what the look found was fixed first (see the
changelog, session 2026-11-15). The stale branches `web-parity` and `origin/ledger-app` (both fully merged) are deleted.

Still to look at on a phone (the web build can't show them): pull-to-refresh on Daily, the onboarding import step
(Android only), "Same" in the inbox (needs an alert that matches an entry), "Last synced" with Google Drive on.

Then (same day, also released) every remaining item was worked through: S3, S4, S5, S6, U3, U11, U13 are done (see each
below and the changelog). **Nothing in this file is open any more** except S8 + U8, which the user chose to keep for the
notification capture work (ROADMAP "Next": it needs a new APK). Next session: start from `docs/ROADMAP.md`.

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

### S3. Unused v1 engine code — done
Done on 2026-11-13: unreferenced code removed (see the changelog).
- done: `db/reconcile.ts` and its test deleted at the user's request (statement import will go through the import inbox).
  The `reconciliations` table and the `cleared = 'reconciled'` status stay (migrations are never edited; old backups may
  have them), and `updateTransaction` / `voidTransaction` still refuse to touch a reconciled entry.
- done (2026-11-15, the user's call): removed `reverseTransaction` (+ `domain/posting.ts` `buildReversal`, the
  `reversesId` option), `journalCsv`, `deleteAccount` (the app uses `removeMoneyAccount`) and `ensurePayee` (`db/payees.ts`
  deleted, with the "remember a payee's category" path in `createTransaction` / `updateTransaction`), and their tests.
  Kept: `createAccount` and `listTransactions`, which the engine tests use to set up and check the books.
- kept on purpose: `getTrialBalance` / `getBalanceSheet` / `getProfitAndLoss` (tests prove the books balance), `getAudit`;
  tables `payees`, `reconciliations`, `audit_log`, v2 `favorites`, column `reverses_id` and old `payee_id` values (migrations
  are never edited; old backups have them; editing an old entry keeps its payee).

### S4. Large screens mix data shaping with rendering — done
1. done: Accounts tab view model → `db/accountsView.ts` `accountsView(balances, headers, banks)`, 5 tests (debit card counted
   once, cards and loans only under their bank, an investment in both places, liabilities positive, empty groups).
2. done: Trans. tab views → `components/transactions/` (`DailyView`, `CalendarView`, `PeriodViews`, `SummaryView`,
   `SearchView`, `DayHeader`); `app/(tabs)/index.tsx` 552 → 148 lines.
3. done: the rules are out of `EntryForm.tsx` and tested: `domain/entryCheck.ts` `entryProblem` (found done),
   `db/entryForm.ts` `saveEntry` (update / instalments / repeat / create, photos, star, last account) and
   `transactionEntryValues`, `domain/entryValues.ts` `switchMode` / `resetForNext` / `newEntryValues`; 10 tests.
   2026-11-15: the JSX is split into `components/entry/` (`ModeTabs` + `IncomeKindTabs`, `AmountRows`, `NoteField`,
   `RepeatFields`, `PhotoStrip`, `EntrySheets`); `EntryForm.tsx` 802 → 439 lines. Looked at in the web build.
4. done: `domain/accountForm.ts` `parseOpening(text, rate, currency, base)` replaces the two copies; 3 tests.
   2026-11-15: `components/accounts/AccountFields.tsx` holds the form's schema and `BankAccountFields`, `BalanceFields`,
   `CardFields`, `InvestmentFields`; `app/account/edit.tsx` 584 → 412 lines. Looked at in the web build.
5. done: `domain/accountGroups.ts`: `ACCOUNT_GROUPS` with flags (`holdsBank`, `needsBank`, `mayLinkBank`, `mirrorsBank`,
   `hasStatement`, `hasMaturity`, `isPerson`), `groupInfo`, the bank lists derived from the flags; screens and
   `db/moneyAccounts.ts` ask the flags instead of comparing keys (SQL `WHERE grp = …` stays). 3 tests.

### S5. No shared UI primitives — done
- done (2026-11-13): `components/ui/` `SectionLabel`, `ListItem`, `FormRow`, `PrimaryButton`, `FooterBar`, `EmptyText`,
  `Chevron`; `pickedAccountId`.
- found done: `Chip` (Trans. search and Stats use it), `EmptyState`, `Toast`, `theme.ts` + `colors.json` moved to
  `components/ui/`.
- done (second pass): `DangerButton` now used by Delete/Hide account and Delete bank (it existed, unused).
- done (2026-11-15, from the screen check): `HeaderAction` for every header button (the web had them flush with the
  edge), `Toggle` for every switch (two were the web's teal).
- done (2026-11-15; each looked at in the web build):
  - `Segmented`: budgets "Every month / One month only", the entry form's Income / Refund / Paid back and Personal /
    Household. `UnderlineTabs` (full-width line, as Money Manager): Daily…, Stats / Budget / Note, Stats Income / Exp. The
    entry form's Income / Expense / Transfer keep Money Manager's outlined look (`ModeTabs`).
  - `PickRow`: the entry form's rows and the account form's (`AccountPick`, with a logo for bank / platform).
  - `GridTile`: the category grid, the bank and platform sheets and the bank screen (`LogoTile`).
  - `TotalsBar`: Trans. / search (`PeriodTotals`) and the Accounts header; `Card` + `CardRow`: Summary and the card
    statement box.
  - `Chip`: the inbox's chips (`menu`, `missing`) and the Accounts tab's "+ group" chips (`action`).
  - `FloatingButton` / `Fab`: Trans. +, and the account page's +, Pay and Settle up.
  - `ListItem` with `selected`: Data storage's two choices.
  - Also: `Amount` / `outText`, `Tag` / `ScopeTag` moved to `components/ui`; the account page's last `'#fff'` is a token.

### S6. Naming and placement — done
- done: `utils/` → `services/` (sync, Google auth, Drive, photos, updates, share, capture, platform stand-ins).
- done: `app/setup/import.tsx` → `app/onboarding/import.tsx`; Favourites → `app/favorites/`; Backup and Export →
  `app/data/`. Data storage stays at `app/settings/storage.tsx`: it is the Google sign-in redirect URI.
- done: `components/mm/` no longer holds non-components: `entryValues` → `domain/entryValues.ts` + `db/entryForm.ts`,
  `usePeriodPrefs` → `hooks/useLedger.ts`, `categoryLabel` → `db/stats.ts` (theme was found moved already).
- done: `transactions.description` / `memo` carry comments: shown as "Note" / "Description".
- done (2026-11-15): `components/mm/` is gone. `Common.tsx` → `components/ui` (Amount, totals, tags, floating button,
  tabs), `transactions/TxListItem`, `period/PeriodHeader` + `ScopeChip`; `Sheets.tsx` → `components/sheets/` (one file
  per sheet); the rest → `entry/`, `sheets/`, `period/`, `accounts/`, `charts/`, `ui/` (`docs/ARCHITECTURE.md` "Code layout").
- done (2026-11-15): stale branches `web-parity` (local) and `origin/ledger-app` deleted (both fully merged into `main`).

### S7. Tests — done
`db/__tests__/tracker.test.ts` is split by subject: `schema`, `accounts`, `banks`, `cards`, `recurrences`, `favorites`,
`stats` (incl. Household / Personal), `budgets`, `categories`, `backup`, `sync`; shared `setup()` / `expense()` are in
`testDb.ts`. `ledger.test.ts` → `engine.test.ts`. Component tests stay out (`jest-expo` conflicts with this React Native);
S4 moved the rules to where they are tested.

### S8. Groundwork before the notification and API capture work — parked (user, 2026-11-15)
Do this together with the notification listener; none of it has anything to act on before then. The user chose (2026-11-15)
to leave it for that work, which needs a new APK.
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

### U3. Contrast and text size — done
- found done: `muted` (`#636b78`) is the lightest informative text; `PercentBadge` uses dark text.
- done: no text under 12 px left (seven 10–11 px labels and a chart label raised).
- done (2026-11-15): calendar cells were already `min-h`; the boxes that hold text and had a fixed height (keypad Clear /
  Done / Save, note suggestions, chips, header and floating buttons, the emoji grid, Back / Clear / "Not now") now have a
  minimum height instead, so larger text grows them rather than being cut. Icon-only buttons and bars stay fixed.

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

### U8. Import is two screens that link to each other — parked (with S8)
One **Connections** screen per source (status, switch, "what this reads", test button), the inbox as the review list, and
"Balance from <provider> · updated <time> · Refresh" on a linked account. Build it with S8, when the sources exist.

### U9. Sync is invisible outside More → Data storage — found done
Cloud icon in the Trans. header (`useSyncIndicator`), pull-to-refresh on Daily.

### U10. Entry speed — found done
Most-used categories at the top of the category sheet, note suggestions, the account sheet grouped by section
(`accountPickSections`). The emoji grid (`EmojiGrid`) existed but nothing used it; since 2026-11-15 it is in the category editor.

### U11. Accessibility — done
- found done: `TxListItem` has one composed label; `ListItem` and `PrimaryButton` set roles.
- done: account rows, bank account rows, Stats category rows and the Income / Exp. tabs read as one label with a role
  (liabilities say "owed").
- done (2026-11-15, the user's call): money that went out shows a minus as well as red: expense rows in every list, the
  Exp. totals (totals bar, day headers, calendar, weekly / monthly, Summary, the Stats Exp. tab, a drill-down's total),
  money-out items in the inbox, expenses in Repeat transaction setting (`components/ui/Amount.tsx` `out` / `outText`).
  Breakdowns where everything is spending stay unsigned (Stats categories and donut, budgets, chart labels), and the card
  Pay screen's charge list (refunds can be in it).

### U12. Wide screens — done
Found done: a centred column on the web, Escape closes sheets. Done: Enter saves the entry form on the web
(`hooks/useEnterKey.ts`; ignored in multi-line boxes, on buttons and while a sheet or dialog is open). Not tried in a
browser yet.

### U13. Smaller items — done
- found done: donut with the total in the middle and slices under 3% as "Other"; display date formats in
  `domain/dates.ts`; empty states (`EmptyState`); a "Saved" bar after saving.
- done: the category drill-down is a `FlatList`; "this phone" → "this device" in copy the web also shows; Data storage's
  "Last synced" uses `displayDateTime`; Erase all data has its own section at the bottom of More; the Accounts tab says
  "Net worth".
- done (2026-11-15): the import inbox is a `SectionList` with the shared `EmptyState`; a net-worth trend: tap Net worth ›
  on the Accounts tab (`app/net-worth.tsx`, `db/netWorth.ts`, 2 tests).
