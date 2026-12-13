# Backlog

Code-health and UI items from the repo review of 2026-11-13 and the code review of commit 6b3ff74 (2026-11-15), with
their status. Feature work (capture Phase 2, automatic balances, dark mode…) is in [ROADMAP.md](ROADMAP.md); what was
done, and when, is in [CHANGELOG.md](CHANGELOG.md).

Status: **done**, **part** (started; what remains is stated), **open**, **decide** (needs the user's call), **verify**
(reported by a review, not yet checked against the code and the screens), **confirmed** (checked: real, to fix),
**partly** (checked: smaller than reported), **phone** (can only be checked on the phone).

Re-checked against the code on 2026-11-13 (second pass). Several items were already done in the code although this file
still listed them as open (marked "found done" below); the rest was done in that pass or is listed as still open.

## Start here (next session)

**2026-12-13: fix built and merged into `main` (branch `fix/web-sync-state`, together with the coin theme); not released
yet.** The proposed fix below is done, plus upload-on-leave and a "Not synced yet" marker
(changelog, session 2026-12-13). The user reported it "suddenly works" before the fix: most likely the upload simply finished
before the app was killed. **To check on the iPhone after release:** save, see "Not synced yet" next to the cloud icon,
then the cloud icon alone; save and swipe the app away at once, reopen: the transaction is there and Drive gets it. Then the
storage log (and `application_id` numbering) can be removed.

**2026-12-06: iPhone web app loses transactions after it is closed (Google Drive on) — investigating.** Found and
reproduced in Edge (changelog, session 2026-12-06): the sync state (`ledger.sync`, localStorage) and the database file are
stored separately, and a kill can leave the sync state older than the data; the start-up sync then pulls Drive's copy over
newer local changes. **Proposed fix (user to decide):** keep the sync state (last version, unsent changes) in the database
as per-device settings (kept through restore/pull like `capture_*`), so both are stored together; and never pull over local
changes that were not uploaded (ask instead). **Waiting on the user:** (1) the plain-Safari test (device-only: save, wait
5 s, swipe Safari away, reopen; again 1 s after Save); (2) the storage log (More → Data storage → Storage log → Share) after
the next time it happens, and whether "Some changes may be missing" appeared. An older file than the last finished store
means Safari loses database writes too (device-only mode affected); entries marked (I) only show localStorage losing writes.
The storage log is temporary: remove it (and the `application_id` numbering) once this is settled.

Where things stand (2026-11-15): the second pass of 2026-11-13 was installed, checked, looked at screen by screen in the
web build (headless Edge at phone size, Playwright) and **released**; what the look found was fixed first (see the
changelog, session 2026-11-15). The stale branches `web-parity` and `origin/ledger-app` (both fully merged) are deleted.

Still to look at on a phone (the web build can't show them): pull-to-refresh on Daily, the onboarding import step
(Android only), "Same" in the inbox (needs an alert that matches an entry), "Last synced" with Google Drive on.

Then (same day, also released) every remaining item was worked through: S3, S4, S5, S6, U3, U11, U13 are done (see each
below and the changelog). S8 + U8 are kept for the notification capture work (the user's choice; ROADMAP "Next": it needs
a new APK).

Then a code review of that release (6b3ff74, `release-20261115-0242`) reported 16 problems, R1–R16 below. As the user
asked, each was **checked first** ("Checked" line under each), the user decided R2, R7 and R16, and then **all 16 were
fixed** the same day ("Fixed" line under each; changelog, session 2026-11-15 "review fixes"). Tests were written first
and failed before each fix.

**2026-11-16:** automatic balances, steps 1–2 (see ROADMAP "Next" 2 and CAPTURE.md), pushed but **not released yet**
(needs `npx wrangler login`, then `npm run release`; CLAUDE.md "Next steps" has the user's to-do list). `PromptModal` now uses
`behavior="padding"` on Android too (Update value opens it); `BottomSheet` still sets it on iOS only.

**Next session: start from `docs/ROADMAP.md`.** Still to look at on the phone after this release: the category dialog
with the keyboard up on Android (R10), the net-worth chart labels (R8), TalkBack on the totals bar (R3). Possible
follow-up (not done, not asked): `components/sheets/BottomSheet.tsx` and `PromptModal.tsx` still set the keyboard
`behavior` on iOS only, the cause of R10; if a sheet's search box or a prompt sits under the keyboard on Android, give
them `behavior="padding"` too (Expo's keyboard guide).

**2026-11-24: web saves on Safari — done (to check on the iPhone).** The web app's writes used expo-sqlite's synchronous
calls, which gave up after a few ms on Safari ("Could not save — Sync operation timeout", though the save usually went
through); a longer wait froze the page white on reload. Fixed by working on an in-memory copy on the web (sql.js) and storing
it in the background with async calls only (ARCHITECTURE.md "Web app" → Database). Still to check on the iPhone: reloads are
quick, saves never show the timeout, data from before is all there, and the "not stored on this device" banner never shows.
The user confirmed it works on the iPhone. Then (same night) the white screen after Google sign-in was fixed (changelog);
**to check on the iPhone:** More → Data storage → Google Drive → pick the account → Allow → back in Ledger, connected.
If it fails, the start-up screen now shows the error text: ask the user for it.

## Review of 6b3ff74 (2026-11-15) — done

Found by a code review on 2026-11-15 (base `HEAD~1`; type-check and 213 tests passed). Line numbers are as of 6b3ff74.
The review read the code but did not run the screens. Each item was then checked (2026-11-15): against the code, against
the base commit `807117a` for what changed, and with a temporary `node:sqlite` test for R1, R2 and R13 (deleted
afterwards; the fixes add real ones). Order: most serious first within each group.

### User interface

**R1. A refund is shown like spending — done** (`components/ui/Amount.tsx:14`)
Fixed: `domain/money.ts` `formatOut` negates every value (spending "-12.00", a net refund "12.00"); `outText` is it. Test in
`money.test.ts`; seen in the web build (2 Nov "-12.00", refund-only 3 Nov "12.00", matching the calendar).
Checked: a 12.00 spend day and a 12.00 refund-only day both give "-12.00" in the day header (`dailyTotals` expense
1200 and -1200); the calendar shows "-12.00" and "12.00". New in 6b3ff74 (the calendar's `-tot.expense` too).
`outText` only negates positive values (`value > 0 ? -value : value`). A refund credits the expense account, so a day
or period with only a refund has a negative expense total, which stays negative: a 12.00 refund shows "-12.00", the
same as 12.00 spent. Affects `DayHeader`, `PeriodViews`, `PeriodTotals` (Trans. and search), Summary's "Exp.", the
Stats Exp. tab and the `stats/[id]` header. `CalendarView` (line 61, `-tot.expense`) negates every value, so the same
day reads "12.00" in the calendar and "-12.00" in the day header. Before 6b3ff74 the two read "12.00" and "-12.00".
Check: a refund-only day in the web build. Likely fix: `value === 0 ? 0 : -value`, ideally as one rule in `domain/` (R12).

**R2. Hiding an account takes it out of past months of the net-worth chart — done** (`db/netWorth.ts:22`)
Fixed [user: past months count it, and no hiding while it holds money]: `netWorthOn(db, dates, today)` counts hidden
accounts before today; `removeMoneyAccount` refuses a used account with a balance (`balanceLeft`, `hideBlocker`), and the
edit screen says so instead of the Hide dialog. Tests in `netWorth.test.ts` and `accounts.test.ts`; seen in the web build.
Hidden accounts still can't be shown again (no "Show hidden" for accounts, unlike categories); not asked for.
Checked: 10,000 in an account, moved out on 10 June, account hidden: 31 May net worth goes from 10,000 to 0; 30 June
and the Accounts tab stay 10,000. `moneyAccountBalances` filters `is_active` (`db/moneyAccounts.ts:428`), and
`netWorthOn` passes only active bank headers to `accountsView`. Also: `removeMoneyAccount` hides an account that
still holds money, and then today's net worth leaves it out too. Ask the user: hidden accounts in past months only,
or today as well?
`netWorthOn` calls `moneyAccountBalances(db, date)`, which leaves out inactive accounts. Money held in an account from
January to May and moved out before the account is hidden in June disappears from the January–May bars, although the
hide dialog says a hidden account is "kept in your history and totals for past periods". No test has a hidden account.
Check: a `db/__tests__` test (balance, hide, `netWorthOn` for a past date). Likely fix: include hidden accounts for past
dates. Decide with the user whether today's point should still match the Accounts tab exactly.

**R3. Plain totals are read as disabled buttons — done** (`components/ui/TotalsBar.tsx:29`)
Fixed: a cell without `onPress` is an `accessible` View. Web build: no `aria-disabled` left on the Trans. tab.
Checked: React Native's `Pressable` copies `disabled` into `accessibilityState` (`react-native/.../Pressable.js:260`),
the web one sets `aria-disabled` (`react-native-web/.../Pressable/index.js:125`). The base's `Cell` was an `accessible`
View. New in 6b3ff74.
A cell without `onPress` is a `Pressable` with `disabled`, so TalkBack says "Income 1,200.00, disabled" and VoiceOver
"…, dimmed" (Trans., search, Accounts header). The old cell was an `accessible` View. Check: `aria-disabled` in the web
build's DOM. Likely fix: render a View when there is no `onPress`.

**R4. The card statement box is read as one dimmed button — done** (`components/ui/Card.tsx:13`)
Fixed: `Card` is a View without `onPress`. Web build: no `aria-disabled` on Summary or the card page.
Checked: the base's statement box was a plain View. Summary's Accounts and Export cards (no `onPress`) had the same
problem before 6b3ff74 (the old local `Card` was the same Pressable); one fix in `Card` covers all three.
Same cause as R3 (`disabled={!onPress}`). On a credit card's page the statement box becomes one focus target and its
`CardRow` lines can't be reached one by one. Likely fix: a View when there is no `onPress`.

**R5. The import inbox chips lost their spoken labels — done** (`app/import/index.tsx:158`)
Fixed: "Type: Expense", "Category: Food › Eating Out", "Account: choose", "To / From account: …" (seen in the web build).
Checked: the base had ``accessibilityLabel={missing ? `${label.replace(/\?$/, '')}: choose` : `${label}: change`}``;
the shared `Chip` falls back to the bare label. New in 6b3ff74.
Moving to the shared `Chip` dropped labels like "Account: choose" / "DBS Savings: change"; a screen reader hears only
"Account?" or "DBS Savings". Mode, category, other-account and account chips. Check: `git show HEAD~1:app/import/index.tsx`
for the old labels. Likely fix: pass `accessibilityLabel` to each chip.

**R6. "Set end date" and "Remove end date" both read "No end date" — done** (`components/entry/RepeatFields.tsx:45`)
Fixed: × "Remove end date"; the button "No end date. Set end date".
Checked: the × has `accessibilityLabel="No end date"`; the button that sets a date has the text "No end date" (line 51).
The text button that sets an end date and the × that removes it have the same spoken label. Likely fix: label them
"Set end date" and "Remove end date".

**R7. The minus on a category's drill-down total — done** (`app/stats/[id].tsx:74`)
Fixed [user: drop it there]: the drill-down total is unsigned like its rows; the Stats tab's Exp. total keeps the minus.
Checked: the code does what U11 says was chosen (`out={type === 'expense'}`); the mix of signed and unsigned on the
same screen is real. The user's call.
The Stats header "Exp. -81.00" sits next to the donut's "81.00"; the category row reads "81.00" but its drill-down
header reads "-81.00" above unsigned rows and bars. U11 below lists "a drill-down's total" as signed on purpose, so this
may be as intended: ask the user whether the mix is fine.

**R8. Net-worth chart labels run into each other — done, phone look left** (`components/charts/Charts.tsx:133`)
Fixed: in slots under 36 px only the first, last, highest and lowest bars get a value (web build at 360 px: "150k" and
"122k"); the 6-bar Stats trend keeps all.
Checked: `compact` gives at most 4–5 characters ("123k", "4.5k", "1.2M"). At 12 px, "123k" is about 26 px in a 28.7 px
slot on a 360 pt phone (2–3 px apart, close to touching); "-123k" and "12.3M" overlap by a pixel or more. On 390 pt
and wider phones the slots are 31+ px and the usual labels fit. Low priority; look at it on the phone.
A label on each of the 12 bars in ~29 pt slots on a 360 pt phone; "123k", "-350k", "1.2M" are 26–34 pt wide, and
neighbouring months are about the same height. Check: the web build at 360 px with large balances. Likely fix: label
the first, the last and the highest / lowest bar only.

**R9. The repeat list shows the raw typed amount — done** (`app/settings/repeat.tsx:40`)
Fixed: `listRecurrences` adds `amountMinor` + `currency`; the list shows "-1,200.00" (test in `recurrences.test.ts`, web build).
Checked: `amount` is the template's form text (`db/recurrences.ts:116`), shown as `-${r.amount}`. The minus is new in
6b3ff74; the unformatted amount was there before.
A minus is put in front of the form's text, so rent of 1,200 shows "-1200" where every other screen shows "-1,200.00",
and "0" shows "-0". Likely fix: format through `outText` / `Amount` (see R12).

**R10. The category dialog can push Save under the keyboard — done, phone look left** (`app/settings/categories.tsx:131`)
Fixed: `KeyboardAvoidingView behavior="padding"` on both platforms (Expo's keyboard guide: Android is edge-to-edge and
doesn't resize) and the card scrolls when the space is short. Web build: unchanged look, Save visible.
Checked: the card is about 354 dp tall with the grid. `KeyboardAvoidingView` only acts on iOS (`behavior` is
`undefined` on Android), so on Android it depends on whether the modal resizes for the keyboard; the web build has no
on-screen keyboard to show it. Enter in the name field saves (`onSubmitEditing={save}`), so Save isn't the only way.
The 176 pt `EmojiGrid` is in a fixed, centred modal whose name field opens the keyboard. On a small Android phone
(~640 dp, keyboard ~300 dp) Cancel / Save can end up off screen. Check on the phone. Likely fix: a `ScrollView` in the
card, or a smaller grid while the keyboard is up.

### Maintainability

**R11. The "last N months" code is copied into two screens — done** (`app/net-worth.tsx:26`, `app/stats/[id].tsx`)
Fixed: `domain/periods.ts` `lastMonths` + `shortMonthLabel` (shares `periodLabel`'s month naming); test in `tracker.test.ts`.
Checked: `app/net-worth.tsx:24-29, 50` and `app/stats/[id].tsx:33-40` are the same loop and label rule.
The month loop and the label rule (`prefs.monthStartDay > 15 ? to : from`, formatted "MMM") are the same in both and
can't be tested in a screen. Likely fix: `lastMonths(n, date, prefs)` and a short-label helper in `domain/periods.ts`,
with tests.

**R12. The money-out sign rule is written three ways — done**
Fixed: one rule, `formatOut` (R1); the repeat list uses it; the calendar's negation is the same rule (comment points to it).
Checked: three, not four: `outText`, `CalendarView`'s `-tot.expense` (line 61) and the repeat list's `-${…}`. The
inbox's ternary only picks `outText` or `formatMoney`, so it already uses the shared rule. R1, R7 and R9 all come
from this. Likely fix: one tested function in `domain/` that every screen uses.

**R13. The net-worth screen recomputes every balance 12 times — done** (`db/netWorth.ts:21`)
Fixed: `reports.accountTotalsAt` (one query, bucketed by date, summed in order) + `moneyAccounts.balancesFrom`; accounts
read once. Same 15,000-transaction book: ~105 ms → ~14 ms. Test: equals reading each date on its own.
Checked: 15,000 transactions (about 4 years at 10 a day): the screen's query takes ~105 ms, the Accounts tab ~9 ms (PC,
`node:sqlite`; a phone is slower). 38 queries per open (3 per month + 2), not ~48. It re-runs after a write only while
the screen is open, and nothing writes from it. Worth doing, not urgent.
Each `moneyAccountBalances` call runs a full GROUP BY over posted entries plus the account lists, then `accountsView`,
for two numbers: about 12 aggregations and ~36 list queries per open, again after every write while the screen is up.
Hoisting `listBankAccounts` saves nothing because `moneyAccountBalances` queries it again. Likely fix: one query with
month-end running sums per account. Low priority with one user's data; measure first.

**R14. The void test's trial-balance check is always true — done** (`db/__tests__/engine.test.ts:213`)
Fixed: the test checks the trial balance's debits drop by the 106.50 shop.
Checked: the base compared `after.totalDebit` with `before.totalDebit` (around the removed reversal); now it compares
debits with credits. But the card-ledger check above it (`closingBase` 50000) does test the void, so the test isn't
empty, only that line. Small fix.
It checks `after.totalDebit === after.totalCredit`, which is always true of a trial balance, where it used to compare
before and after. It would still pass if `voidTransaction` left the lines in. Likely fix: compare with the trial balance
before the entry, or check `totalDebit` dropped by its amount.

**R15. The inbox re-runs its checks on every render — done** (`app/import/index.tsx:72`; there before 6b3ff74)
Fixed: `toReview` / `matched` are memoised on `items` and `keepMatch`.
Checked: the memo never hits, but `cannotAddReason` is one or two primary-key lookups per item (`db/imports.ts:225`).
Tidy-up only.
The `reasons` `useMemo` depends on `toReview`, a new array each render, so `cannotAddReason(db, …)` runs its queries for
every item on each checkbox tap, sheet or toast. Likely fix: memoise on `items` (the `useLedgerQuery` result), `edits`
and `keepMatch`.

### Security

**R16. A link can put a fake bank alert in the inbox, already ticked — done** (`app/import/index.tsx:55`; there before 6b3ff74)
Fixed [user: keep the link, start unticked]: link items are always source `shortcut` (`source=` ignored); `shortcut`
items (link, Shortcut, pasted text) start unticked with a "Link or paste" tag and a line saying why. Web build: an
addable link item shows "Add", ticking it "Add 1". `docs/CAPTURE.md` notes the rule.
Checked: the app's scheme is `ledger` (`app.json:46`), and on the web `/import?text=…` does the same from any link. The
bank comes from `sender` first (`domain/importing/alerts.ts:130`), and addable items start ticked (`unticked` starts
empty, `app/import/index.tsx:63`). Nothing is booked until "Add" is tapped. The user's call: untick and tag, and
whether to keep the link (it is how an iPhone Shortcut sends alerts in).
Any app or web page can open `ledger://import?text=…&sender=…`; the bank logo comes from the sender the link chooses,
and every addable item starts ticked, so "Add N" without reading books it. The "confirm in the inbox" rule
(`docs/CAPTURE.md`) is kept, but only if the user spots the fake. Check: where deep-link items are created and how
`selected` starts. Likely fix: leave items from a link unticked and tag them "From a link". Ask the user whether to
keep the deep link at all.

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
- `package.json` `version` = 1.3.0 (as `app.json`).
- `metro.config.js`: the header hook was re-tested on SDK 58 and still doesn't reach the page; removed
  (`docs/KNOWN_ISSUES.md`).
- `eas.json`: only the `preview` profile (the one every build uses).
- `.gitignore` lets CSV files under `__tests__/` and `__fixtures__/` through.
- More reads the sync state once and when the tab comes back into view, not on every render.

## User interface

### U1. The brand colour is the expense red — found done; replaced 2026-12-13
Was maroon `#7a1622`. Since the coin theme: `brand` is yellow `#F6D365` (fills only; `brand-text` `#7A5E00` when it must be
text), expense coral, `danger` its own red. See `components/ui/theme.ts` for what each token is for.

### U2. No colour tokens — done
Found done: `components/ui/colors.json` → Tailwind classes and `theme.ts`; no `gray-…` classes left. Second pass: the last
four hex values in screens (disabled-button pink, budget toggle tint) are tokens now. The chart palette and the web
dialog colours moved into the tokens too (2026-12-13); only the static files in `public/` and `app.json` repeat hex values.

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
  Exp. totals (totals bar, day headers, calendar, weekly / monthly, Summary, the Stats Exp. tab; a drill-down's total
  until R7 made it unsigned), a net refund without one (R1),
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
