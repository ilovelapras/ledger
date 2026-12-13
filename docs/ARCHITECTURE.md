# Architecture

How the app is put together: what each Money Manager concept is in the engine, the database, the screens, the code layout, the web build and Drive sync.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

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
| Banks & multi-currency accounts (v5) | `banks` table (name, `logo` key from `domain/banks.ts` `SG_BANKS`, PNGs in `assets/banks/`, rendered by `components/accounts/AccountIcon.tsx`). A bank account (group in `BANK_GROUPS` = Personal Account/Joint Account/Savings) is a **header row** (`is_placeholder = 1`, `bank_id`) with one postable **currency row** per currency (`parent_id` = header, same name/grp/bank_id). Entries only ever hit currency rows; `listMoneyAccounts` = postable rows, `listBankAccounts` = headers, `listCurrencyRows`, `postingAccount(id, currency)` resolves a header to a row, `setAccountCurrencies` adds/removes currencies (removing: deleted if unused, hidden if emptied, refused while it holds money). Non-bank groups stay single rows; an existing account can't switch between bank and non-bank groups |
| Credit card / loan → bank | Credit Card, Debit Card and Loan accounts (`BANK_LINKED_GROUPS`) must be mapped to a bank account header (`payment_account_id`; a currency row passed in is normalised to its header). The Accounts tab lists them **only** under their bank account (collapsible "Cards" / "Loans" / "Investments" / "Linked" when mixed; open by default); bank-linked investments also keep their Investments group. A bank's + offers Bank account / Credit card / Debit card / Loan. Cards and loans without a visible bank (e.g. loans saved before loans required a bank) fall back to their own group; editing one then asks for a bank. A loan keeps its own currency and amount owed (unlike a debit card). Listing only: a bank account's balance never includes its card bills or investments. A debit card has no balance of its own: it mirrors its bank account's row in the card's currency (else the main one) (`moneyAccountBalances().mirrorOf` = header id), is left out of Assets, and picking it in the entry form posts to that row |
| Pay card | Card page → round **Pay** button (bottom left) → `card/pay`: transfer bank row → card, with the card's expenses in the viewed period as a tick list; the amount is the ticked total (not an expense: the spending was recorded when charged) |
| Investments | optional platform (`accounts.brand`, key in `SG_INVESTMENTS`: CDP, Coinhako, Chocolate Finance, GXS, Syfe, StashAway, Endowus, brokers, crypto exchanges…; logo instead of the emoji), optional bank link (`payment_account_id`, `OPTIONAL_BANK_GROUPS`) and optional `maturity_date`; the initial balance is labelled "Initial balance / Principal amount"; the Accounts tab shows "Matures <date>" between name and amount only when a date is set (credit cards show "Due <date>" there: from the statement cycle, or the next `payment_day`) |
| Household / Personal (v6) | `transactions.scope` on expenses only (`personal` default, `household`); toggle "For" in the expense form (and on refunds); kept by repeats, instalments, copies; filter All / Household / Personal (`ScopeFilterBar` in `components/mm/Common.tsx`, `ScopeFilter` in `db/stats.ts`) on the Trans. tab and the Stats tab (Stats, Budget, Note; carried into the category drill-down as the `scope` param): filtered views show only those expenses, so income is 0; Budget keeps the budget amounts and counts only that scope's spending; expense rows carry an amber Household / blue Personal tag (`ScopeTag`) under All, in search, the category drill-down and account pages |
| Refund / paid back (Income screen) | Income has three kinds (`IncomeKind`, `domain/split.ts`): **Income** (income category); **Refund** = receipt into an **expense** category (Dr bank / Cr Food: nets that spending, never income; keeps Household/Personal scope, `isRefund` in `db/transactions.ts`, counted by the scope filters); **Paid back** = transfer from a friend's People account into yours (`postingValues`) |
| People / split bills | account group `people` (asset, subtype receivable; `db/people.ts`, `components/sheets/PeopleSheets.tsx`): one account per friend, balance > 0 "owes you", < 0 "you owe". Expense → **Split** sheet (pick/add people, split equally or custom): payment lines = your share → category + each friend's share → their People account, so Stats count only your share (`postingValues`; editing restores the split in `transactionEntryValues`). Paying with a friend's account = they paid for you. Person page → **Settle up** (paid back, or transfer to them). Lists: "Refund" / "Split · bill $X" tags, split rows show your share (`TxRow.category_amount`, `category_type`). Import inbox suggests "paid back" (transfer from the person) when a person's name is in a money-in alert or `import_rules.other_account_id` was learned; Type chip has **Refund** |
| Monthly start date | setting `month_start_day` (1–28); `domain/periods.ts` |
| Investment value / gains (v10) | Account page → **Update value** (or, later, a connected broker) records what an investment is worth that day (`investment_values`). The difference from the books, less money moved at the broker that isn't recorded yet, is that day's market gain/loss: one `journal` posting per account per day, investment ↔ **Investment gains** (3200, equity), updated in place when the value changes again that day (`recordValuation`, `db/investments.ts`; `buildRevaluation`, `domain/posting.ts`). Equity, so it never counts as income or spending (Stats / Trans. totals filter income/expense accounts); net worth moves with it. The first value asks: market gain/loss, or the starting balance was off (`firstAs: 'opening'` → `setInitialBalance`). Lists, counts and the CSV export leave valuation postings out (`NOT_VALUATION` in `db/stats.ts`); the account's own page shows them (`includeValuations`). Foreign investments post at their book rate |
| With / without investments | setting `include_investments` (default on, shared through the books): `accountsView(…, { investments })` / `netWorthOn(…, { investments })` leave investment accounts out of Assets / Net worth (still listed, "Not in totals"); the Trans. tab's Daily view shows one **Investments ±x** line per day with market moves (`investmentTotalsByDay`) only when on. `components/accounts/InvestmentsSwitch.tsx` on the Accounts tab and the Net worth screen |
| Modify balance (other accounts) | Account page → **Update balance** (assets other than cards, debit cards, people): type what the bank shows → the entry form opens with the difference as income/expense, note "Balance update" (`components/accounts/UpdateBalance.tsx`) |
System accounts (`SYSTEM_CODES`): 3000 Opening Balance Equity, 3100 Retained Earnings, 3200 Investment gains (v10), 4900 Exchange Gain, 5810 Fees, 5900 Exchange Loss — hidden from category/account lists.

## Data Model (`db/schema.ts`, versioned with `PRAGMA user_version`; currently v10)
```
settings        key/value: base_currency, onboarded, month_start_day, week_start, last_money_account, seq_<kind>, capture_*, sync_* (this device's Drive sync state), hint_import
                (passcode_enabled / biometric_enabled are retired: deleted on launch and after restore/pull, see [Passcode removed](CHANGELOG.md#passcode-removed-2026-11-07))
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
investment_values  account_id + date (PK), value (account currency, minor units), source (manual|moomoo|longbridge|ibkr),
                transaction_id (that day's gain/loss posting, NULL if none), fetched_at (v10)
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
v8 migration: `import_items`, `import_rules`, `import_links` (import inbox, see [Automatic capture](CAPTURE.md)); `transactions.starred` (Favourites).
v9 migration: `repairEarlyV8` — databases that ran the first development v8 (Expo Go on the user's Android, 2026-11-01) get
`transactions.starred` (stars carried over from `favorites.transaction_id`) and `import_rules` rebuilt with `other_account_id` and an
optional `category_id`; no-op for the final v8. Restore also turns a backup's `favorites.transaction_id` into stars.
v10 migration: `investment_values` + the hidden equity account 3200 "Investment gains" (`addInvestmentGainsAccount`, also run on
restoring a < v10 backup). Deleting a never-used investment deletes its `investment_values` rows.
A database newer than the app refuses to open. Backups from older versions get the derived v2 data (`grp`) on restore; restore rejects unbalanced transactions.
`attachments.uri` holds just the file name (`services/photos.ts` `receiptUri` resolves it; old rows with full URIs still work).
Multi-step writes use `inTransaction` (`db/client.ts`), which joins an outer transaction instead of nesting BEGIN.
Unversioned prototype databases are set aside as `legacy_*` tables.

## App Structure (Expo Router)
```
app/
├── _layout.tsx                 clearExports() + SQLiteProvider(onInit: migrate + removeRetiredSettings + delete old PIN + postDueRecurrences
│                               + purgeOldImports) → Stack (no lock screen since 2026-11-07)
├── onboarding.tsx              Main currency → step 2 `onboarding/import` (only if this phone has import features) → Accounts tab
├── (tabs)/index.tsx            Trans.: header tray icon → Import transactions (`import/setup`); "N transactions to review" bar
│                               (when the inbox has items), else a one-time import hint (× or opening it sets setting `hint_import`), All / Household / Personal
│                               filter, month switcher, Income/Exp/Total, Daily | Calendar | Weekly | Monthly | Summary, + button,
│                               search (text + filter chips: Household or Personal, Favourites, Repeat (`recurrence_id`), Split (a debit to a People account), and a date range in a sheet
│                               (`components/period/DateRangePicker`, shared with Export); a filter alone lists matches; the list shows the latest 300,
│                               the totals cover every match (`txRowTotals`), with "Showing the latest 300 of N"); Summary → Export this period
│                               = `transactionsCsv` (same format as More → Export). The screen keeps the header, filter, period
│                               and tab state; each view is a file in `components/transactions/` (since 2026-11-13)
├── (tabs)/stats.tsx            Stats: All / Household / Personal filter, Weekly/Monthly/Annually, Stats (pie + list) | Budget (progress bars) | Note
├── (tabs)/accounts.tsx         Assets / Liabilities / Net worth › (→ `net-worth`; data shaped by `db/accountsView.ts`); Cash, one section per bank (logo, + → account/card), other groups
│                               (+ each), People ("owes you" / "you owe" / "settled"), "add" chips for empty groups and a new
│                               bank; hold to edit (the account page's Edit does the same), tap a bank to edit it
├── (tabs)/more.tsx             Categories, budgets, Repeat transaction setting, Favourites (`favorites/`; no Accounts row: it's a tab), main currency,
│                               month/week start, Data storage, Backup & restore (`data/backup`; Import transactions moved to the Trans. tab),
│                               Export to spreadsheet (`data/export`: date range → `transactionsCsv`), Erase (own section at the bottom),
│                               Check for updates + version line (`services/appUpdates.ts` / `.web.ts`; web too since 2026-11-10)
├── transaction/new.tsx         ?mode=&date=&accountId=&toId=&amount=&copy=&note=&income=&fromId=&importId=&choice=&purpose=
│                               (income=refund|payback + fromId = person: Settle up; purpose=repeat: + on Repeat transaction setting;
│                               importId + choice: an inbox item, marked added on save)
├── transaction/[id].tsx        Edit in place, ☆ favourite toggle (yellow ★ = starred, `setStarred`), Copy, Delete, photo viewer
├── account/[id].tsx            Monthly list with running balance; ?cur= currency tabs for bank accounts; card statement + Pay button;
│                               a person: Settle up (they owe you → Paid back; you owe → transfer to them); an investment: Update value
│                               (its daily gain/loss postings are listed here); other assets: Update balance
├── account/edit.tsx            ?id=&grp=&bankId=&linkTo= Group, bank, name, icon, currency(ies) + initial balance (+rate), card days/bank;
│                               a person's initial balance = "Already owes you (− if you owe)"
├── bank/edit.tsx               Add/edit a bank (SG bank logos or other name); a new bank goes straight on to its first account
├── card/pay.tsx                ?id=&from=&to= Pay a credit card (EntryForm locked to transfer + charges tick list)
├── stats/[id].tsx              Category drill-down: subcategories, 6-month bars, transactions (a FlatList)
├── net-worth.tsx               Net worth at the end of each of the last 12 months (this month to date): bars (below zero in red) and a
│                               list with the change on the month before (`db/netWorth.ts` `netWorthOn`, the Accounts tab's own rules);
│                               With / Without investments switch
├── investments.tsx             Investments (Accounts tab → "Investments ›", or the Trans. tab's daily Investments line): worth today,
│                               gain/loss per day for a month (bars), each platform (value, month's change, last updated), day by day
├── import/index.tsx            Import inbox (?text=&sender= deep link ledger://import from iPhone Shortcuts, always stored as source
│                               'shortcut'): tick list (a SectionList), chips for type/category/account/scope, Add N / Dismiss,
│                               "Already in your books?" (Same / Add anyway); 'shortcut' items start unticked, tagged "Link or paste"
├── import/setup.tsx            Import transactions (Trans. tab tray icon): inbox link, a switch per feature on this phone (guide under it), paste a message
├── onboarding/import.tsx       "Save typing" opt-in: step 2 of onboarding (?next=accounts), and shown once to existing books by
│                               the tabs layout for each feature this phone hasn't been offered (`unofferedCapture`)
├── favorites/                  index (starred transactions, newest first; + → add picker), add
├── data/                       backup (Back up now / Restore; restore keeps this phone's import choices, `restoreBackupOnDevice`),
│                               export (Export to spreadsheet: This month … All time or From/To, `countTransactions`, CSV share)
└── settings/                   budgets (× on "this month" clears a one-month budget), categories, repeat (+ adds one),
                                storage (device vs Google Drive; `useGoogleConnect`; the web sign-in returns here, `resumeRedirect`:
                                keep this path, it is the redirect URI registered with Google), storage-log (web only, from
                                Data storage → Diagnostics: the storage log, Share as JSON; temporary)
```

## Code layout
`README.md` is the short overview (features, architecture, setup, releasing); keep it in step when those change.
- `domain/` — pure TypeScript, unit-tested: `money` (`formatOut`: the one "money out" sign rule, spending "-12.00" and a
  net refund "12.00"), `posting` (balanced lines), `txForm` (form ⇄ lines), `reports`,
  `periods` (`lastMonths` + `shortMonthLabel` for chart bars), `recurrence` (+ instalment split), `card` (statement cycle), `budget`, `calc` (keypad), `accounting`, `dates`, `types`, `sync` (push/pull/conflict decision, `prefer` = user's chosen copy),
  `driveErrors` (Drive HTTP errors → plain sentences: storage full, busy, signed out, no access, not found, Google down),
  `split` (`IncomeKind`, `SplitShare`, `equalShare`, `myShare`, `postingValues`: splits → extra lines, payback → transfer),
  `accountGroups` (`ACCOUNT_GROUPS` with capability flags `holdsBank` / `needsBank` / `mayLinkBank` / `mirrorsBank` /
  `hasStatement` / `hasMaturity` / `isPerson`; `groupInfo(grp)`; ask the flags, don't compare group keys),
  `entryValues` (`EntryValues`, `newEntryValues`, `switchMode`, `resetForNext`), `entryCheck` (`entryProblem`: what an entry still
  needs), `accountForm` (`parseOpening`: initial balance + rate as typed)
- `domain/importing/` — `alerts` (`parseAlert`: any bank's SMS/push/email alert → `Candidate`), `dates` (bank date formats),
  `merchant` (`merchantKey`, `merchantLabel`, `knownCategory`, `looksLikeTransfer`), `match` (fingerprints, ±3-day window)
- `db/` — repositories taking a `Db` interface (`db/client.ts`): `transactions`, `moneyAccounts`, `categories`, `stats`,
  `budgets`, `recurrences`, `favorites`, `attachments`, `backup`, `formContext`, `entryForm` (`saveEntry`, `transactionEntryValues`),
  `accountsView` (the Accounts tab as data: totals, banks, groups, what is listed under each bank account), `netWorth` (`netWorthOn`: the
  same totals on past dates, hidden accounts included before today; one read for all dates via `reports.accountTotalsAt` and
  `moneyAccounts.balancesFrom`), plus v1 `reports`/`audit` (`payees` removed 2026-11-15: no screen set a payee);
  `moneyAccounts.removeMoneyAccount` deletes an unused account and hides a used one only once `balanceLeft` is zero
  (`hideBlocker` says why not, and the edit screen shows it instead of the Hide dialog);
  `schema` (migrations), `seed` (default chart, `SYSTEM_CODES`), `settings` (key/value helpers), `accounts`,
  `sync` (snapshot build/apply, `startEmptyBooks`), `deviceSync` (`readDeviceSync`/`writeDeviceSync`: this device's Drive
  sync state, `sync_*`), `imports` (inbox), `capture` (per-phone import choices), `investments`
  (`previewValuation`, `recordValuation`, `investmentDays`, `investmentTotalsByDay`, `latestValue`, `hasInvestmentAccounts`), `people`
  (`listPeople`, `addPerson`, `personInText`), `favorites` (`setStarred`, `listStarred`). `backup`: `exportBackup`/`restoreBackup`, `parseBackupFile` (checks a picked
  file), `restoreBackupOnDevice` + `keepingDeviceSettings` (`capture_*` and `sync_*` stay per device, and `sync_*` is left out of
  backups and snapshots; retired passcode keys are dropped), `toCsv`
  (cells starting with `= + - @` kept as text). `stats`: `transactionsCsv` (Export to spreadsheet)
- `components/ui/` — small building blocks every screen shares (import from `components/ui`). Use these before writing the
  markup again in a screen:
  - rows and forms: `ListItem` (settings-style row: icon, label, sub, value, chevron, spinner, or a radio with `selected`),
    `FormRow` (label left, field right), `PickRow` (a form row that opens a sheet: value or "Choose", `missing`, a logo in
    `leading`), `PickerField` (date / time), `Toggle` (on/off in the brand yellow), `EmojiGrid` (icon picker), `SectionLabel`
  - choices: `Segmented` (two or three choices on a grey track: Every month / One month only, Income / Refund / Paid back,
    Personal / Household), `UnderlineTabs` (Money Manager's tabs under a header: Daily…, Stats / Budget / Note, Income / Exp.),
    `Chip` (a pill: switch, `menu` ▾ with a `missing` state, or `action`), `GridTile` (three-column emoji / logo grid)
  - money: `Amount` (tones; `out` adds the minus of money that went out, `outText` = `domain/money` `formatOut`), `TotalsBar` /
    `PeriodTotals` (Income | Exp. | Total; Assets | Liabilities | Net worth ›; a cell is a button only with `onPress`), `Tag` / `ScopeTag`
  - boxes and buttons: `Card` + `CardRow` (Summary cards; `inset`: a card's statement; a plain View without `onPress`, so
    a screen reader reaches each row), `PrimaryButton`, `DangerButton`,
    `FooterBar` (a form's Save clear of the phone's bottom bar), `HeaderAction` (an icon or word at the right of a header; the
    header's right margin is set once in `app/_layout.tsx` (web) and `app/(tabs)/_layout.tsx`), `FloatingButton` / `Fab` (round
    + / Pay / Settle up over a list), `EmptyState`, `EmptyText`, `Chevron`, `Toast` (`showToast`)
  - `theme` + `colors.json`: the colour tokens (the coin theme: warm neutrals, ink, yellow accent; what each is for is in
    `theme.ts`), `chartColors` / `onChartColors` (category palette and the text on it), `onFill` (text colour on a fill).
- `db/moneyAccounts.ts` `pickedAccountId(db, picked)` — the account an entry posts to when an account is picked in a sheet
  (a debit card resolves to its bank account's row); used by the entry form and the import inbox.
- `components/entry/` — the entry screen: `EntryForm` (state, rules, layout: Income [Income / Refund / Paid back] / Expense
  [Split] / Transfer), `ModeTabs` (+ `IncomeKindTabs`), `AmountRows` (amount, rate), `NoteField` (note + suggestions),
  `RepeatFields` (repeat, until, instalments), `PhotoStrip`, `EntrySheets` (every sheet it opens), `Keypad`
- `components/sheets/` — bottom sheets: `BottomSheet` (the frame), `ChoiceSheet`, `CategorySheet` (Money Manager's grid, most
  used first), `AccountSheet`, `BankSheets` (`BankSheet`, `BrandSheet`, `LogoTile`), `PeopleSheets` (`PersonSheet`, `SplitSheet`,
  `owesLabel`), `PromptModal`
- `components/transactions/` — the Trans. tab's views (`DailyView`, `CalendarView`, `PeriodViews`, `SummaryView`, `SearchView`,
  `DayHeader`) and `TxListItem` (one transaction in any list, with Refund / Split / ★ tags); `components/period/` — `PeriodHeader`
  (‹ Oct 2026 ›), `ScopeChip` (All / Household / Personal), `DateRangePicker`; `components/accounts/` — `AccountIcon` / `BankLogo`,
  `AccountFields` (the account form's schema and field groups), `UpdateBalanceButton` (Update value / Update balance),
  `InvestmentsSwitch` (With / Without investments); `components/charts/Charts.tsx` — donut, bars (below zero too),
  `PercentBadge`, `compact`; `components/Providers.tsx` wraps the app, `components/SyncRunner.tsx` triggers sync
- `hooks/useLedger.ts` — `useDb`, `useLedgerQuery(fn, deps)`, `useMutation()`, `useSettings`, `usePeriodPrefs`; `hooks/useEnterKey.ts` — web: Enter saves the entry form; `hooks/useSync.ts` — `useSync()` (+ conflict prompt), `useSyncStatus`;
  `hooks/useGoogleConnect.ts` — connect / switch Google account (`connect`, web `resumeRedirect`, account-switch prompts)
- `services/` — `share.ts` (file in `cache/exports`, emptied by `clearExports` + share sheet), `photos.ts` (pick/copy/delete receipt photos), `capture.ts` (`CAPTURE_FEATURES`),
  `sync.ts` (sync service), `syncState.ts` (per-device sync state: mode/account/device id in SecureStore, version/unsent changes in the books), `googleAuth.ts` (native Google sign-in, tokens), `googleDrive.ts` (appDataFolder file),
  `appUpdates.ts` (Check for updates + version line), `webAlerts.ts` (web Alert queue), `ledgerDb.ts` (`openLedgerDb`, `ledgerDb`;
  web: the in-memory database) + `deviceSave.ts`, `storageLog.ts` (web diagnostic log, no-op on the phones). Web versions: see [Web app](#web-app-iphone--ipad--mac--same-features-as-the-android-app-since-2026-11-10)
- `worker/index.ts` — Cloudflare Worker for `/api/google/{token,refresh,revoke}`: adds the Web client secret (Worker secret
  `GOOGLE_CLIENT_SECRET`, client id in `wrangler.jsonc` vars), checks `Origin`, stores nothing; `domain/googleOAuth.ts` — shared pure
  helpers (consent URL, redirect parsing, ID-token email, error sentences, `REDIRECT_PATH` = `/settings/storage`)
- `scripts/build-web.mjs` — `npm run build:web`: expo export → build id in `index.html` (`<meta name="ledger-build">`) and
  `dist/version.json` → workbox

## Web app (iPhone / iPad / Mac) — same features as the Android app since 2026-11-10
Platform files (`*.web.ts(x)`) replace the native pieces; everything else is shared code.
- **Database (since 2026-11-24)**: `services/ledgerDb.web.ts`. The app works on a copy in memory on the page (sql.js, through
  `db/sqljs.ts`), so every `Db` call is an ordinary synchronous call. `SQLiteProvider` still opens expo-sqlite's OPFS file;
  `onInit` reads it once (`serializeAsync`) and `openLedgerDb` loads it into sql.js; `useDb()` returns that copy
  (`ledgerDb()`, null on the phones). After each change (`onWrite`, next tick) `storeNow` exports the copy and writes it back
  to the file in the worker with `deserializeDatabaseAsync` + `backupDatabaseAsync` (one transaction), and again when the page
  is hidden. Only async calls reach the worker, so the page never waits on storage. A failed store sets `useDeviceSave`
  (`services/deviceSave.ts`) → `components/DeviceSaveBanner.tsx` at the top, retried every 3 s. Closing the app in the instant
  after a save can lose that save (measured: a reload right after Save kept it in Edge). The phones use the file directly
  (`services/ledgerDb.ts`). Why: docs/KNOWN_ISSUES.md. **Leaving for Google** (`signInWithGoogle`) first calls
  `releaseDatabase()`: store, then terminate expo-sqlite's worker (caught as it is made by a `Worker` subclass, since
  expo-sqlite doesn't expose it) so the browser frees the OPFS files even if Safari keeps the page frozen; refuses if the store
  failed. A page Safari shows again from its back/forward cache (`pageshow` `persisted`) reloads.
  **Storage check (2026-12, temporary)**: each store sets the next save number in the file's SQLite header
  (`PRAGMA application_id`) and, once written, notes it in localStorage (`ledger.storagelog.saved`). At start-up
  `checkLastSave` compares: a file older than the last finished store shows "Some changes may be missing". (Until 2026-12-13
  it also set `lastVersion` 0 with Drive on; the file now carries its own sync state, so the sync handles it as it is.)
  `services/storageLog.web.ts` (`logStorage`, `readStorageLog`; no-ops on the phones) records stores, hide/show, start-ups and
  sync decisions/pushes/pulls (`services/sync.ts`), counts and versions only, in localStorage and IndexedDB
  (`ledger-diagnostics`) both, to see which of them loses writes when the app is killed.
- **Start-up screen**: `components/StartupScreen.tsx` (`useStartup`) covers the app until `initLedger` (`app/_layout.tsx`)
  finishes: "Opening…" after 0.7 s, or, via SQLiteProvider's `onError`, "Couldn't open your data" with the error and Reload.
  Without it a slow or failed open was a blank white page (the provider renders nothing, and throws on an error).
- **Google Drive sync**: `services/googleAuth.web.ts`. Full-page redirect to Google (popups can't work: COOP `same-origin`, needed by
  SQLite, cuts a popup off from its opener), authorization code + PKCE, `access_type=offline`, `prompt=select_account consent`,
  scopes `openid email drive.appdata`. Google returns to `/settings/storage?code=&state=` (SPA fallback; `unstable_settings`
  `initialRouteName: '(tabs)'` on web only, so the back arrow works); the screen calls `resumeRedirect` → `takeRedirectSignIn`
  (state checked against `ledger.google.pending`, code → `/api/google/token`, Drive scope must be granted) → the same `finish` as
  native. Refresh + access token in localStorage (`ledger.google`, per home-screen app); access tokens refreshed via
  `/api/google/refresh`; `invalid_grant` = signed out. `isCompletingSignIn()` makes `services/sync.ts` skip syncs until the redirect is
  finished (else a sync of the previous account could land under the new one). A sign-in that returns into Safari instead of the
  home-screen app lands in other storage: "Open Ledger from its home-screen icon and try again".
- **One-time setup (done 2026-11-10; secret verified: Google answers invalid_grant, not invalid_client, to a fake code)**: Google Cloud → Google Auth Platform → Clients → the **Web** client →
  Authorised redirect URIs: add `https://ledger-aerodactyl21.looiskylar.workers.dev/settings/storage` (and
  `http://127.0.0.1:8787/settings/storage` for local `wrangler dev`); copy (or "Add secret") the client secret →
  `npx wrangler secret put GOOGLE_CLIENT_SECRET` in a real terminal (via Claude's `!` it can't prompt and stores an **empty** secret →
  503 `not_configured`), or Cloudflare dashboard → Worker → Settings → Variables and Secrets. Secret rotation: same command.
- **Receipt photos**: `services/photos.web.ts`, IndexedDB `ledger-receipts` / store `photos` (key = file name, value = JPEG Blob,
  longest side ≤ 2000 px, quality 0.7); object URLs made at start-up (`loadReceiptPhotos` in `_layout` `onInit`) so `receiptUri`
  stays synchronous. Picker = `<input type=file accept=image/*>` (+ `capture` for the camera), opened straight from the tap.
  Not in backups or sync (as native).
- **Share**: `services/share.web.ts`: touch devices use the Web Share API with the file (Save to Files, Drive, AirDrop…), else download.
- **Updates**: service worker (`skipWaiting`/`clientsClaim`); More → Check for updates fetches `/version.json` (not precached) and
  compares it with the page's `ledger-build` meta; if newer, `reg.update()` + wait for the new worker, then Restart = reload.
- **Dialogs**: `Alert.alert` → `useWebAlerts` queue → `components/AlertHost.web.tsx` (iPhone-style dialog; Escape/backdrop only with
  a Cancel button or `cancelable`). The native `AlertHost.tsx` renders nothing.
- **App feel** (`public/index.html` `#ledger-app-feel`): no tap highlight, no double-tap zoom, no page bounce, no text selection or
  copy menu on long-press (inputs and `selectable` Text excepted). Text fields are ≥ 16 px (iOS zooms into smaller ones).
- Native only: iPhone Shortcuts import (`ledger://` deep links can't open a home-screen web app; Android doesn't have it either).

## Cloud storage (More → Data storage)
- The user chooses **On this device** (default) or **Google Drive**; Drive can be switched to another Google account.
  Each account has its own books. Switching first pushes unsynced changes to the current account (refused if that fails),
  then asks: account with data → Load its data / Overwrite it with this phone's data (confirmed); never-used account →
  Start empty (`startEmptyBooks`, keeps this phone's import choices, → onboarding) / Copy this phone's data. The first connection from
  "On this device" uploads, or shows the conflict prompt if the account has data. `decideSync(…, prefer)` applies the choice.
- Whole-database snapshot (`db/sync.ts`, same data as a backup + version) in the account's hidden `appDataFolder` as `ledger-sync.json`;
  version/device id are in the Drive file's `appProperties`, so checking for changes needs no download.
- `domain/sync.ts` `decideSync` (tested) → none / push / pull / conflict (both sides changed: user picks a copy).
  `services/sync.ts` runs it; `components/SyncRunner.tsx` syncs on launch, on foreground, ~4 s after each write, and at once
  when the app is left (background / hidden) with changes not uploaded yet.
- Device-only state (`services/syncState.ts`): mode, account and device id in SecureStore, Google tokens too (`googleAuth.ts`);
  **where the books stand with Drive** (`lastVersion`, `dirty` = changes not uploaded, `pushing` = an upload under way) in
  the books themselves, settings `sync_*` (`db/deviceSync.ts`, since 2026-12-13), so it is always stored together with the
  data it describes: on the web, localStorage could lose the "not uploaded" note while the database kept the transaction, and
  the next start-up pulled Drive's older copy over it. `bindSyncState(db)` (`initLedger`) switches to the books and carries
  over what SecureStore held the first time. A push notes `pushing` before uploading; if the app is closed during it, the next
  sync checks whether Drive has exactly that upload from this device (`settleInterruptedPush`, `domain/sync.ts`): yes →
  counted as sent; no → still unsent, so a newer Drive copy makes it ask instead of pulling. `sync_*` and `capture_*` are
  kept across a pull/restore (`keepingDeviceSettings`); `sync_*` never goes into a backup or snapshot.
  The Trans. tab's cloud icon says **"Not synced yet"** while changes are not in Drive (`useSyncIndicator`: uploading /
  pending / unsent-failed). Receipt photos are not synced; snapshots are not encrypted.
- Sign-in: `@react-native-google-signin/google-signin` (native Google sign-in; Google blocks browser redirects into Android apps).
  Not in Expo Go. Google Cloud: Drive API enabled; consent screen "In production" (`drive.appdata` is non-sensitive, no review);
  OAuth clients: **Android** (package `com.ilovelapras.ledger` + SHA-1 of the EAS keystore, from expo.dev → Credentials) and **Web**
  (its id goes in `app.json` `expo.extra.google.webClientId`). iPhone: add an **iOS** client (bundle id as installed by SideStore),
  put its id in `expo.extra.google.iosClientId` and add the `@react-native-google-signin/google-signin` config plugin with
  `iosUrlScheme` (= reversed iOS client id), then rebuild the `.ipa`; until then `isGoogleConfigured()` is false on iOS. The web build
  signs in with the **Web** client by redirect (see [Web app](#web-app-iphone--ipad--mac--same-features-as-the-android-app-since-2026-11-10)), so the iPhone/iPad/Mac web apps and Android share one Drive copy.
- Google Cloud set up 2026-10-23 (project "Ledger", published "In production", brand verification not done and not
  needed). Web client id is in `app.json`; privacy/terms page `public/privacy.html` for the consent screen.
  Sign-in verified on Android; account switching not yet tested on a phone.
