# Ledger

A personal expense and net-worth tracker for Android, iPhone and the web. It works like
[Money Manager](https://play.google.com/store/apps/details?id=com.realbyteapps.moneymanagerfree):
you record income, expenses and transfers, and see where the money went and what you own and owe.
Underneath, every entry is a balanced double-entry transaction.

Data is stored on the device in SQLite and works offline. Syncing through the user's own Google
Drive is optional.

This is a private, personal project. It is not published to an app store.

## Features

**Transactions**
- Income, expense and transfer, entered with a calculator keypad
- Categories with subcategories and emoji icons
- Refunds (money back that lowers an expense instead of counting as income)
- Split bills with friends, "owes you / you owe" balances, and Settle up
- Repeating transactions and credit-card instalments
- Favourites (starred transactions), receipt photos, notes
- Household / Personal tag on expenses, with a filter across the app
- Search with filters (scope, favourites, repeats, splits, date range)

**Accounts**
- Cash, bank accounts, credit and debit cards, savings, investments, loans, insurance, people
- Banks with logos; one bank account can hold several currencies
- Cards, loans and investments listed under the bank account they belong to
- Credit-card statement cycle, amount payable, due date, and a Pay screen
- Assets, liabilities and net worth, with a 12-month net-worth chart, with or without investments
- Update an account's balance to what the bank shows; for investments, the difference is that day's market gain or
  loss, kept apart from income and spending, with an Investments screen showing gains and losses day by day

**Reports**
- Daily, calendar, weekly, monthly and summary views
- Spending by category (pie chart and drill-down with a six-month trend)
- Monthly budgets per category, with one-month overrides
- Custom month start day and week start day

**Data**
- Backup and restore (JSON file)
- Export to spreadsheet (CSV, one row per transaction, by date range)
- Optional Google Drive sync between devices, with a conflict prompt when both sides changed

## Automatic capture (opt-in)

The app can read bank alerts so transactions don't have to be typed. Every source is off until the
user switches it on, per device.

Working today:
- **Paste a bank message**: an SMS, email or notification text is parsed into a draft
- **iPhone Shortcuts**: an automation passes each bank alert to the app through a
  `ledger://import` link (native iPhone build only)
- **Import inbox**: drafts wait here with a suggested type, category and account. The user ticks
  what to add, edits or dismisses the rest
- **Duplicate handling**: the same purchase reported twice (for example a bank alert and a wallet
  notification) is merged; a draft that matches a transaction already in the books is flagged

Planned:
- Android notification listener for bank and wallet apps
- PDF statement import
- Gmail bank alert emails
- Balances from broker and exchange APIs, using read-only keys the user creates

Rules these features follow:
- Nothing is booked without the user confirming it in the inbox
- A fetched balance never overwrites the books; a difference becomes a transaction to approve
- Credentials and API keys are kept in the device's secure storage, never in the database,
  backups or Drive snapshots
- Raw message text is cleared once an item is handled

## Platforms

| Platform | How it is installed | How it updates |
|---|---|---|
| Android | APK from EAS Build | Over the air (`expo-updates`); More → Check for updates |
| iPhone, iPad, Mac | Web app added to the home screen or Dock (PWA on Cloudflare Workers) | Service worker; More → Check for updates |
| iPhone (native) | Unsigned `.ipa` from GitHub Actions, signed on the phone with SideStore | Over the air, same as Android |

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19, TypeScript |
| Navigation | Expo Router (file-based) |
| Database | `expo-sqlite`, synchronous API; on the web, an in-memory copy (sql.js) stored to expo-sqlite's file in the background |
| State | Zustand (a version counter bumped after each write) |
| Forms | React Hook Form + Zod |
| Styling | NativeWind 4 (Tailwind CSS v3) |
| Charts | `react-native-svg`, drawn by hand |
| Sync | Google Drive REST API (`appDataFolder`), native Google sign-in; OAuth code + PKCE on the web |
| Web hosting | Cloudflare Workers static assets, plus a small Worker for the sign-in token exchange |
| Tests | Jest with Node's built-in `node:sqlite` |

## Architecture

The code is layered, and each layer only depends on the ones above it in this list:

1. **`domain/`** — pure TypeScript with no React, Expo or database imports. Money parsing,
   posting rules, periods, recurrences, card cycles, the sync decision, and the bank-alert parser
   (`domain/importing/`).
2. **`db/`** — repositories that take a small `Db` interface (`db/client.ts`). `expo-sqlite`
   satisfies it on the phones and a sql.js adapter (`db/sqljs.ts`) on the web; tests pass a
   `node:sqlite` adapter, so they run real SQL without a device. Also holds the schema and migrations (`db/schema.ts`), the default chart of accounts
   (`db/seed.ts`), backup and sync snapshots.
3. **`hooks/`** — `useLedgerQuery` (run a read, re-run after any write), `useMutation` (run a
   write, refresh, show failures), `useSettings`, `useSync`.
4. **`app/` and `components/`** — screens and shared UI.

Alongside these:
- **`services/`** — device services: sync runner, Google sign-in, Drive client, receipt photos, file
  sharing, app updates. Files ending in `.web.ts` replace the native version in the web build.
- **`worker/`** — Cloudflare Worker for `/api/google/*`. It adds the OAuth client secret to token
  requests and stores nothing.

```
app/          Screens (tabs: Trans., Stats, Accounts, More; then stack screens)
components/   UI: ui (shared rows, buttons, tabs, amounts, colour tokens), entry (the entry form and keypad),
              sheets (bottom sheets), transactions (the Trans. tab views and list row), period, accounts, charts
domain/       Business rules, pure TypeScript
db/           SQLite repositories, schema, migrations, backup, sync snapshots
hooks/        Data and sync hooks
services/     Device services and their web variants
worker/       Cloudflare Worker (Google sign-in for the web app)
scripts/      build-web.mjs, release.mjs
public/       Web static files: headers, manifest, privacy page, icons
patches/      patch-package patches (expo-sqlite on the web)
docs/         Architecture, releasing, capture research, changelog, roadmap, backlog
assets/       App icon, bank and platform logos
```

### Money and accounting rules

- All amounts are integers in minor units (cents). No floats are stored or added.
  `domain/money.ts` parses text to cents without floating point.
- `entries.debit` and `entries.credit` are in the main currency. An account in another currency
  also records `fx_amount` (its own currency) and `fx_rate`.
- Every transaction balances. Income and expense categories are profit-and-loss accounts; money
  accounts are balance-sheet accounts.
- An account's initial balance is posted against Opening Balance Equity, never income.
- Delete is a soft delete: the transaction is voided and hidden, and kept in the audit log.
- Schema changes are numbered migrations (`PRAGMA user_version`). A migration that has run
  anywhere is never edited; a new one is added.

## Getting started

Requirements: Node 22.13 or newer (the tests use `node:sqlite`), npm.

```bash
npm install          # also applies patches/
npm test             # domain, database and worker tests
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint (eslint-config-expo, includes react-hooks rules); no warnings allowed
npx expo start       # scan the QR code with Expo Go
```

Notes:
- Expo Go runs everything except Google sign-in, which needs a build that contains the native
  module.
- The Expo dev server does not send the cross-origin headers SQLite needs in a browser, so the
  web app does not open there. To try the web build locally:

  ```bash
  npm run preview    # build:web, then wrangler dev on http://127.0.0.1:8787
  ```

## Testing

Tests cover `domain/`, `db/` and `worker/`. Database tests run against an in-memory SQLite
database with the real schema and migrations (`db/__tests__/testDb.ts`); `npm run test:sqljs`
runs the same tests on sql.js, the web app's engine. There are no component
or end-to-end tests; screens are checked by hand on a phone and in the web build.

GitHub Actions runs the type-check and the tests on every push to `main` and on pull requests
(`.github/workflows/ci.yml`).

## Releasing

```bash
npm run release -- "what changed"   # checks, web deploy, over-the-air update, tag, push
npm run build:apk                   # new Android APK, after a native change
```

`scripts/release.mjs` refuses to run if the branch is not `main`, the tree is dirty, tests or the
type-check fail, or the change needs native code the installed APK does not have. It needs an
Expo login (`npx eas-cli login`) and a Cloudflare login (`npx wrangler login`).

A new APK and `.ipa` are only needed when native code changes: a new native package, a config
plugin, the icon or permissions. Bump `expo.version` in `app.json` first, because over-the-air
updates only reach builds with the same version. The iPhone build runs from GitHub → Actions →
"iOS build".

## Data and privacy

- All data is in a SQLite database on the device. Nothing is sent anywhere unless Google Drive
  sync is switched on.
- With sync on, a snapshot of the database is saved to a hidden app folder in the user's own
  Google Drive. Only this app can read that folder.
- Backups and Drive snapshots are not encrypted. Receipt photos are not included in either.
- The web app keeps its Google tokens in the browser's storage for that home-screen app.
- Privacy page shown on the Google consent screen: [`public/privacy.html`](public/privacy.html).

## Project notes

The detailed working notes are in `docs/`:

| Doc | What it holds |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How each Money Manager concept maps to the engine, the data model, every screen, the code layout, the web build, Drive sync |
| [`docs/CAPTURE.md`](docs/CAPTURE.md) | The import inbox, planned capture sources, research on bank and broker APIs |
| [`docs/RELEASING.md`](docs/RELEASING.md) | Shipping updates, free-tier limits, the sideloaded iPhone build |
| [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md) | Platform quirks and workarounds |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | Every session and release |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Features still to come |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Open code-health and UI items |

`CLAUDE.md` holds the standing rules for AI-assisted work on the repo and points at these docs.

## Licence

Copyright © 2026 ilovelapras. All rights reserved. See [`LICENSE`](LICENSE).

The project was started from the Expo app template (MIT).
