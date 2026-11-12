# Backlog

Open code-health and UI items from the repo review of 2026-11-13, with what was done that day and what is left.
Feature work (capture Phase 2, automatic balances, dark mode…) is in `docs/ROADMAP.md`.

Status: **done**, **part** (started; what remains is stated), **open**, **decide** (needs the user's call).

## Start here (next session)

The work of 2026-11-13 is in the working tree: **not committed, not pushed, not released.**

1. Look over the changes: `git status`, `git diff --stat`.
2. Check the screens that now use `components/ui/` on a phone or in the web build (`npm run preview`). The change
   was meant to look identical; it was verified by type-check, tests and a web export, **not by eye**. Screens to open:
   More, Data storage, Backup & restore, Add/Edit account, Add bank, new entry (Save button and footer), onboarding,
   import setup and inbox, Stats (empty states), a category drill-down, Favourites, Repeat.
3. Commit on a branch, merge to `main`, push. The first push runs the new CI workflow: confirm it goes green on
   GitHub → Actions → "CI" (it has never run yet).
4. `npm run release -- "shared UI primitives, cleanup"` ships it (no native change: no new APK needed).
5. Then pick the next item below. Suggested order: S2 lint → U1/U2/U3 colour tokens → S4 split the big screens →
   U5/U8 import inbox and Connections screen.

## Structure

### S1. `CLAUDE.md` was five documents in one — done
Split into `docs/ARCHITECTURE.md`, `CAPTURE.md`, `RELEASING.md`, `KNOWN_ISSUES.md`, `CHANGELOG.md`, `ROADMAP.md`;
`CLAUDE.md` keeps the rules and a map (558 → 114 lines). Sections were moved verbatim and a script confirmed every
line of the old file is present in the new set.
- open: the moved text still says "see Shipping updates" etc. by section name; `CLAUDE.md` → "Where things are" maps
  each name to its doc. Turn them into links when a doc is next edited.
- open: `docs/ROADMAP.md` still carries finished items and old dates (kept verbatim); prune it.

### S2. No lint, no CI — part
- done: `.github/workflows/ci.yml` runs `npm run typecheck` and `npm test` on push to `main` and on pull requests
  (Linux runner, about 2 minutes). Not yet seen running: it starts with the first push.
- open: ESLint. There are 11 `eslint-disable` comments but ESLint is not installed, so `react-hooks/exhaustive-deps`
  is never checked. Add `eslint` + `eslint-config-expo`, an `npm run lint` script, and a lint step in CI.
- open: `@types/node` is named in `tsconfig.json` `types` but is only installed as a dependency of another package.
  Add it to `devDependencies`.
- open: optional release workflow on push to `main` (needs `EXPO_TOKEN`, `CLOUDFLARE_API_TOKEN` secrets).

### S3. Unused v1 engine code — part
Checked with a script that lists every export in `db/` and `domain/` and where it is used.
- done (nothing referenced them, tests included): `db/index.ts`; `updateAccount`, `setAccountActive`, `suggestCode`
  (`db/accounts.ts`); `monthlyIncomeExpense` (`db/reports.ts`); `peekReference` (`db/settings.ts`); `getReversals`
  (`db/transactions.ts`); `listPayees`, `getPayee`, `updatePayee`, `deletePayee` (`db/payees.ts`); `getNormalBalance`,
  `naturalSign`, `isMoneyAccount`, `ACCOUNT_TYPES`, `SUBTYPE_LABELS`, `SUBTYPES_BY_TYPE`, `accountPath`
  (`domain/accounting.ts`).
- correction to the first review: `db/payees.ts` and `db/reports.ts` are **not** dead. `createTransaction` calls
  `setPayeeDefaultAccount`; `bookRate`, `accountTotals` and `getAccountLedger` are used by screens.
- kept, with the reason:
  - `getTrialBalance`, `getBalanceSheet`, `getProfitAndLoss`: no screen, but the tests use them to prove the books
    balance after every kind of posting.
  - `getAudit` (`db/audit.ts`): the only reader of `audit_log`, which the app writes on every change.
- decide: `db/reconcile.ts` (bank reconciliation: 116 lines, tested, no screen, not in the app bundle because nothing
  imports it). It is close to what PDF statement import will need (matching statement lines to entries), so it was
  left. Delete it with its test in `db/__tests__/ledger.test.ts` if statement import will go through the import inbox
  instead. `updateTransaction` / `voidTransaction` refuse to touch a reconciled entry either way.
- decide: engine functions only the tests call: `reverseTransaction`, `listTransactions`, `journalCsv`,
  `createAccount`, `deleteAccount`, `ensurePayee` (and the payee path in `createTransaction`: no screen sets
  `payee_id`, so `learnPayee` never does anything in the app). Remove with their tests, or keep as the engine's
  reference behaviour.
- tables `payees`, `reconciliations`, `audit_log` and the v2 `favorites` stay: migrations are never edited and old
  backups contain them.

### S4. Large screens mix data shaping with rendering — open (proposal)
`components/mm/EntryForm.tsx` (about 770 lines), `app/account/edit.tsx` (about 590), `app/(tabs)/index.tsx` (about 515),
`app/(tabs)/accounts.tsx` (about 380). The rules inside them cannot be tested, because tests cover only `domain/`,
`db/` and `worker/`. Proposed order, smallest risk first; each step is one commit with no visible change:
1. **Accounts tab view model.** Move the `useMemo` that builds assets / liabilities / banks / groups / linked /
   empty groups out of `app/(tabs)/accounts.tsx` into a pure `accountsView(balances, headers, banks)` in
   `db/moneyAccounts.ts` (or `domain/accountsView.ts`), with tests: a debit card is not counted twice, cards and
   loans appear only under their bank, an investment appears in both places, liabilities are signed.
2. **Trans. tab into files.** `app/(tabs)/index.tsx` holds five views and search. Move each to
   `components/transactions/` (`DailyView`, `CalendarView`, `PeriodViews` for weekly + monthly, `SummaryView`,
   `SearchView`, `DayHeader`); the screen keeps the header, filter, period and tab state. Pure file moves.
3. **Entry form rules.** Out of `EntryForm.tsx` into tested functions:
   - `domain/entryCheck.ts` `entryProblem(values, ctx, currency)`: the "what is still missing" message (the `check` memo).
   - `db/saveEntry.ts` `saveEntry(db, values, { editId, photos, starred })`: update / instalments / repeat / plain
     create, attachments, star, `last_money_account` (the body of `save`).
   - `domain/txForm.ts` `switchMode(values, mode)` and `resetForNext(values)`: the two `reset(...)` blocks.
   Then split the JSX into `components/entry/`: `ModeTabs`, `IncomeKindTabs`, `AmountRows`, `RepeatFields`,
   `PhotoStrip`, and the sheets block.
4. **Account form rules.** `app/account/edit.tsx` validates the initial balance and rate twice (single account and
   each currency of a bank account). One `domain/accountForm.ts` `parseOpening(text, rateText, currency, base)`
   returning the amount, the rate or the message; then split the JSX into `BankAccountFields`, `CardFields`,
   `InvestmentFields`.
5. **Group capabilities as data.** `grp === 'card'` / `'debit_card'` / `'people'` / `'investments'` checks are spread
   over screens. Give each entry of `ACCOUNT_GROUPS` flags (`needsBank`, `mayLinkBank`, `mirrorsBank`, `hasStatement`,
   `hasMaturity`, `isPerson`) and move `ACCOUNT_GROUPS`, `BANK_GROUPS`, `BANK_LINKED_GROUPS`, `OPTIONAL_BANK_GROUPS`,
   `groupInfo` from `db/seed.ts` to `domain/accountGroups.ts` (five UI files import them from `db/seed`).

### S5. No shared UI primitives — part
- done: `components/ui/` with `SectionLabel`, `ListItem`, `FormRow`, `PrimaryButton`, `FooterBar`, `EmptyText`,
  `Chevron`; 19 files switched over. Local copies removed: `Item` (More), `Action` (Data storage, Backup),
  `Row` (entry form), `Empty` (Trans.); `Field` in `app/account/edit.tsx` now wraps `FormRow`.
- done: the debit-card rule duplicated in the entry form and the import inbox is `pickedAccountId`
  (`db/moneyAccounts.ts`), with a test.
- open, each needs a look on screen because the copies differ slightly today:
  - `SegmentedControl`: seven hand-rolled versions (`ScopeFilterBar`, `SubTabs`, entry-form mode tabs, income-kind
    tabs, `ScopeToggle`, budgets "Every month / One month only", Stats income / expense). Settle on two looks
    (underline tabs, filled segments) and one component with a `variant`.
  - `Chip`: `FilterChip` (Trans. search), `Chip` (import inbox), `AddChip` (Accounts), `Tag` / `ScopeTag` (`Common`),
    the linked-accounts chip (Accounts).
  - `PickRow`: `PickRow` (entry form) and `Pick` (account form) differ only in placeholder and disabled handling.
  - `Tile`: the 3-column grid cell is written four times (`Tile`, `BankTile`, the account sheet, `app/bank/edit.tsx`).
  - `TotalsHeader`: `TotalsBar` / `Cell` (`Common`) and `Head` (Accounts) are the same three-column summary.
  - `Card` + `Line` (Trans. summary) and the card statement box on the account page.
  - `DangerButton`: "Delete account" / "Delete bank" outline buttons.
  - Round floating buttons: `Fab` (`Common`) and three inline copies on the account page (+, Pay, Settle up).
  - `Option` (Data storage) could be `ListItem` with a `right` slot.
- open: move `components/mm/theme.ts` to `components/ui/theme.ts` when the colour tokens are done (U2).

### S6. Naming and placement — open
- `components/mm/` is an opaque name and holds non-components: `entryValues.ts` (form defaults → `domain/` or
  `components/entry/`), `theme.ts`, the `usePeriodPrefs` hook and `categoryLabel` in `Common.tsx`. `Common.tsx` and
  `Sheets.tsx` are grab-bags: split by what they are.
- `utils/` is really services (sync, Google auth, Drive, photos, updates, share) plus platform stand-ins; `capture.ts`
  is a feature registry. Rename to `services/` or split `services/` and `platform/`.
- `app/setup/import.tsx` and `app/import/setup.tsx` are two different screens. Rename the first (for example
  `app/onboarding/import.tsx`).
- `app/settings/` also holds Favourites, Export and Backup, which are not settings.
- In code, the form's "Note" is `transactions.description` and its "Description" is `memo`.
- Stale branches: local `web-parity`, `origin/ledger-app`.

### S7. Tests — open
- `db/__tests__/tracker.test.ts` is an 850-line catch-all; `tracker` and `ledger` say nothing. Split by subject:
  accounts, banks, cards, recurrences, budgets, backup, sync, schema.
- No component tests (`jest-expo` conflicts with the React Native version). S4 moves the rules into `domain/` and
  `db/` where they can be tested.

### S8. Groundwork before the notification and API capture work — open
- An allowlist of sender apps (package names); store nothing from any other notification.
- Each consent card says what is read, what is kept, and how to turn it off.
- A "delete imported messages" action (raw text is already cleared once an item is handled).
- Broker and exchange keys: read-only scope, SecureStore only (already the rule in `docs/CAPTURE.md`).
- A "sources seen" column on `import_items` would close the known dedupe gap noted in `docs/CAPTURE.md`.

### S9. Small leftovers — open
- `package.json` `version` is 1.0.0 while `app.json` is 1.2.0 (`app.json` is the real one).
- `metro.config.js` sets headers through `enhanceMiddleware`, which `docs/KNOWN_ISSUES.md` says the dev server
  ignores. Re-test on SDK 58, then fix or remove it.
- `eas.json` has `development` and `production` profiles that are never used.
- `.gitignore` ignores every `*.csv`, which would also block a CSV test fixture.
- `app/(tabs)/more.tsx` calls `loadSyncState()` (a SecureStore read) on every render.

## User interface

All from reading the code on 2026-11-13, not from looking at the running app. None of these is started.

### U1. The brand colour is the expense red — open
`MM.accent` and `MM.expense` are both `#e5484d` (`components/mm/theme.ts`). Selected filters, the + button, Save,
"missing" chips in the inbox, delete and errors all look the same. Pick a separate brand colour (the icon's maroon
`#5C0C12` family, or a dark neutral) and keep red for expense, over-budget, destructive and error.

### U2. No colour tokens — open
33 distinct hex values across 32 files (`#9ca3af` 34 times, `#111827` 25, `#374151` 14); `theme.ts` has 7 colours.
Define semantic tokens in `tailwind.config.js` (text, muted text, surface, border, brand, income, expense, danger,
warning) backed by CSS variables, and replace the literals. Prerequisite for dark mode (`docs/ROADMAP.md`).

### U3. Contrast and text size — open
- `text-gray-400` (`#9ca3af`, about 2.5:1 on white) carries information: "Debit card", "Not in totals",
  subcategory names, foreign-currency amounts, hints. Use `gray-500` (about 4.8:1) as the lightest informative text.
- `PercentBadge` (`components/mm/Charts.tsx`) puts white text on the yellow and orange palette colours.
- 17 uses of 10–11 px text (tags, calendar amounts, sub-labels). Make 12 px the minimum.
- Fixed heights (`h-12`, the `h-16` calendar cells) may clip with large system text: check with the phone's font
  size turned up.

### U4. Saving a new entry takes an extra tap — open
While the keypad is open it replaces the Save footer (`EntryForm.tsx`), so the path is Done, then Save. The reason
Save is disabled is a grey sentence at the bottom of the scroll. Proposal: the keypad's "Done" becomes "Save" when
the entry is complete; show the missing-field message beside the button; mark the missing row.

### U5. Import inbox touch targets and undo — open
`app/import/index.tsx`: chips are 11 px text with 2 px padding (about 20 px tall, side by side); the Household /
Personal tag is a toggle about 16 px tall; dismiss (×) sits under the amount and acts at once. Make the targets at
least 44 px, and show an "Undo" bar after Dismiss and after Add (items keep a `status`, so both can be reversed).
Deleting a transaction could offer the same Undo (delete is a soft delete).

### U6. Trans. tab chrome — open
Up to five bars stack above the first transaction: import banner, All / Household / Personal, period, five
sub-tabs, totals. Fold the scope filter into a chip on the period row (as Stats does for Weekly / Monthly).

### U7. Hidden long-press actions — open
Edit an account from the Accounts tab, add on a calendar day, remove a photo, clear a one-month budget override:
all long-press only, found through hint text. Add a visible control for each (swipe actions or a "⋯").

### U8. Import is two screens that link to each other — open
"Import transactions" (`import/setup`) and "Import inbox" (`import/index`); the inbox's header icon is a "+" that
opens setup. As sources grow (notifications, Gmail, PDF, brokers), use one **Connections** screen: a card per source
with status (On · last received · N to review / Needs permission / Error), a switch, "what this reads", and a test
button; the inbox stays the review list. A linked account page shows "Balance from <provider> · updated <time> ·
Refresh".

### U9. Sync is invisible outside More → Data storage — open
No indicator, no pull-to-refresh, and a failed sync shows nothing on the main tabs. Add a small cloud state icon in
the Trans. header (synced / syncing / failed, tap for detail) and pull-to-refresh that calls `sync()`.

### U10. Entry speed — open
- No recent or most-used categories at the top of the category sheet.
- No suggestions while typing a note (past notes exist: `noteTotals`; `import_rules` already maps merchant → category).
- The account sheet is an ungrouped 3-column grid; several currencies of one account differ only by a 10 px label.
  Group by bank and show balances.
- Account and category icons are typed as emoji into a text field. Offer an emoji grid.

### U11. Accessibility — open
138 `Pressable`s, 35 `accessibilityLabel`s, 10 roles. List rows are read as separate fragments: give `TxListItem`,
account rows and stat rows one composed label and `accessibilityRole="button"`. Amounts rely on blue / red alone:
add a sign or an arrow. (`PrimaryButton` and `ListItem` in `components/ui/` are the place to add roles once.)

### U12. Wide screens — open
On iPad and Mac the web app stretches to the full window. Wrap the app in a centred column (480–640 px) on the web.
Add Enter to save and Escape to close sheets.

### U13. Smaller items — open
- Pie chart: the 10-colour palette repeats from the 11th category; labels are cut at 9 characters; no total in the
  middle. A donut with the total in the centre and slices under 3% grouped as "Other" would read better.
- `app/stats/[id].tsx` and the import inbox render every row at once in a `ScrollView`; use `FlatList`.
- Empty states are a grey sentence. The first-run Trans. and Stats tabs should offer the next action.
- Date formats are mixed: `MM.yyyy` and `MM.dd ~ MM.dd` (Trans.), `EEE d/M/yy` (entry form), `d MMM` elsewhere,
  `toLocaleString()` (Data storage). Put the display formats in `domain/dates.ts`.
- Copy says "this phone" on the web (onboarding, Data storage).
- "Erase all data" sits directly under Export in More; move it to its own section at the bottom.
- The Accounts tab's "Total" is net worth: say so, and consider a net-worth trend.
- No feedback on save or delete beyond the screen closing.
