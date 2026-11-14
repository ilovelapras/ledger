# Ledger - Personal Expense Tracker (Money Manager style, double-entry underneath)

This file holds the rules and a map. The detail lives in `docs/` (see "Where things are"): **read the doc for the
area you are about to change before changing it**, and update it when the work is done.

**Picking up where the last session stopped: read `docs/BACKLOG.md` first.**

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
| Styling | NativeWind 4 (Tailwind CSS v3); colour tokens in `components/ui/colors.json` (classes) and `components/ui/theme.ts` (style props) |
| Icons | `@expo/vector-icons` Ionicons (iOS + Android); emoji for categories/accounts |
| Charts | react-native-svg, hand-drawn (`components/charts/Charts.tsx`) — no chart library |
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

## Rules that always apply
- **Money Manager first.** Follow its screens and flows. Don't expose accountant tooling (journals, trial balance,
  reconciliation) in the UI unless asked.
- **Free only.** No paid services, no Apple Developer Program.
- **Migrations are never edited** once they have run anywhere (a phone, Expo Go, a local web build). Add a new one.
  The schema is at v9 (`db/schema.ts`).
- **Shipping.** Ship every finished change with `npm run release -- "what changed"`, never by running the steps by
  hand. A native change (new native package, config plugin, icon, permissions) needs `expo.version` bumped and
  `npm run build:apk` first. Details and the native check: `docs/RELEASING.md`.
- **Never tell the user to uninstall the app**: that erases the data. New builds install over the old one.
- **Automatic capture.** Nothing is booked without the user confirming it in the inbox. Never use an Accessibility
  service to read other apps (bank apps block themselves while one is active). Credentials and API keys go in
  SecureStore only, never in the database, backups or Drive snapshots. Details: `docs/CAPTURE.md`.
- **Layers.** `domain/` imports nothing from React Native, Expo or `db/`; `db/` imports nothing from the UI or
  `services/`. Screens read through `useLedgerQuery` and write through `useMutation` (`hooks/useLedger.ts`).
- **Shared UI.** Before writing a row, button, section label or empty state in a screen, use the one in
  `components/ui/`; add a new primitive there when the same markup appears in a second screen.
- **Before calling work finished:** `npm test`, `npx tsc --noEmit` and `npm run lint`; for anything that touches the web build,
  `npm run build:web`. Tests cover `domain/`, `db/` and `worker/` only, so screens need a look on a phone or in the
  web build (`npm run preview`).
- **Expo APIs:** check the versioned docs (https://docs.expo.dev/versions/v58.0.0/) before using one (`AGENTS.md`).
- **This PC:** Windows PowerShell 5.1 has no `&&` (chain with `;`). For commit messages with quotes use
  `git commit -F file`.

## Current state
- App version 1.2.0 (= the over-the-air runtime), Expo SDK 58, schema v9. Default branch `main`.
- Installed APK was built from tag `apk-1.2.0`; every release is tagged `release-YYYYMMDD-HHMM`.
- CI (`.github/workflows/ci.yml`) runs the type-check, lint and tests on every push to `main` and on pull requests.
- What was done when: `docs/CHANGELOG.md`. What is next: `docs/BACKLOG.md`, then `docs/ROADMAP.md`.

## Where things are
| Doc | What it holds | Read it when |
|---|---|---|
| `README.md` | Short overview: features, architecture, setup, releasing | Keep in step when those change |
| `docs/BACKLOG.md` | Open code-health and UI items from the 2026-11-13 review and the 2026-11-15 code review (R1–R16, verify first), with status | Starting a session; choosing what to do next |
| `docs/ROADMAP.md` | "Next Steps": features and decisions still to come, Google Cloud setup steps | Planning a feature |
| `docs/ARCHITECTURE.md` | "How Money Manager concepts map to the engine", "Data Model", "App Structure", "Code layout", "Web app (iPhone / iPad / Mac)", "Cloud storage" | Touching `db/`, `domain/`, a screen, sync or the web build |
| `docs/CAPTURE.md` | "Automatic capture (import inbox)", "Next: automatic balances from bank / investment app APIs" (provider research, the user's banks and brokers) | Working on the import inbox, alert parsing, notifications, broker APIs |
| `docs/RELEASING.md` | "Shipping updates", "Free Tier Constraints", "iPhone native app (free)" | Releasing, building an APK or `.ipa` |
| `docs/KNOWN_ISSUES.md` | "Known Issues": platform quirks and their workarounds | Something behaves oddly on the web build, Expo Go, Windows |
| `docs/CHANGELOG.md` | "Progress So Far" (every session and release), "Passcode removed" | Checking whether something was done, and how |

Section names in quotes are the headings inside each doc; older notes refer to them by those names.

**Keeping them current.** When a change is finished: add a line to `docs/CHANGELOG.md`; tick or update its item in
`docs/BACKLOG.md`; update `docs/ARCHITECTURE.md` if a table, screen, folder or shared function changed; update
`README.md` if a feature, the setup or the release steps changed. Keep this file short: rules and pointers only.

## How to Run
```powershell
cd C:\Users\loois\ledger
npm test                 # domain + database tests
npx tsc --noEmit         # type-check
npm run lint             # ESLint, no warnings allowed
npx expo start --clear   # scan the QR code with Expo Go (iPhone camera / Android Expo Go app)
npm run release -- "what changed"   # ship: checks + web deploy + eas update + tag (see Shipping updates)
npm run build:apk        # new APK after a native change (bump expo.version first; free tier: 15 Android builds)
npm run deploy:web       # web/PWA build (service worker for offline) → Cloudflare (wrangler deploy); release runs it
```
