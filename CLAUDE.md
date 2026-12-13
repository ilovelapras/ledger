# Ledger - Personal Expense Tracker (Money Manager style, double-entry underneath)

This file holds the rules and a map. The detail lives in `docs/` (see "Where things are"): **read the doc for the
area you are about to change before changing it**, and update it when the work is done.

**Picking up where the last session stopped: read "Next steps" at the end of this file first, then `docs/BACKLOG.md`
"Start here".**

## Project Context
- **Platform**: iOS app developed on Windows 11 (also tested on Android via Expo Go)
- **Target**: Personal use only (no App Store submission)
- **Cost constraint**: Free development and ongoing usage
- **Distribution**: Android = APK from EAS Build (`preview` profile, free); iPhone = sideloaded native app (`.ipa` from GitHub
  Actions, signed and refreshed by SideStore, see "iPhone native app (free)"), with the installable web app (PWA) on Cloudflare kept as a fallback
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
  The schema is at v10 (`db/schema.ts`).
- **Shipping.** Ship every finished change with `npm run release -- "what changed"`, never by running the steps by
  hand. A native change (new native package, config plugin, icon, permissions) needs `expo.version` bumped and
  `npm run build:apk` first. Details and the native check: `docs/RELEASING.md`.
- **Never tell the user to uninstall the app**: that erases the data. New builds install over the old one.
- **Automatic capture.** Nothing is booked without the user confirming it in the inbox. One exception (user's decision
  2026-11-16): an investment's market gain/loss, worked out from its value (`recordValuation`, `db/investments.ts`), is
  booked straight away, to the equity account "Investment gains", never to income/expense; money moved in or out at a
  broker still needs a tap. Never use an Accessibility service to read other apps (bank apps block themselves while
  one is active). Credentials and API keys go in SecureStore only, never in the database, backups or Drive snapshots.
  Details: `docs/CAPTURE.md`.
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
- App version 1.3.0 (= the over-the-air runtime; 1.3.0 since 2026-12-13, for the coin icon), Expo SDK 58, schema v10. Default branch `main`.
- Installed APK was built from tag `apk-1.3.0` (the user installs it over 1.2.0); every release is tagged `release-YYYYMMDD-HHMM`.
- CI (`.github/workflows/ci.yml`) runs the type-check, lint and tests on every push to `main` and on pull requests.
- What was done when: `docs/CHANGELOG.md`. What is next: "Next steps" below (details: `docs/BACKLOG.md` "Start here",
  `docs/ROADMAP.md` "Next").

## Where things are
| Doc | What it holds | Read it when |
|---|---|---|
| `README.md` | Short overview: features, architecture, setup, releasing | Keep in step when those change |
| `docs/BACKLOG.md` | "Start here (next session)", "Review of 6b3ff74" (R1–R16, all done), "Structure", "User interface": code-health and UI items with status | Starting a session; choosing what to do next |
| `docs/ROADMAP.md` | "Decisions that stand", "Next", "Later": features still to come; "Reference: Google Cloud setup for Drive sync" | Planning a feature |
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

## Next steps (updated 2026-12-13)
**First (2026-12-13):** the fix for transactions lost after closing the iPhone web app with Google Drive on (sync state kept
in the books, upload on leaving the app, "Not synced yet" marker) is merged into `main` together with the coin theme, **not
released yet**. Release, then check on the iPhone: `docs/BACKLOG.md` "Start here" (2026-12-13).

Older (2026-11-16, since released) — last session: automatic balances, plan approved and steps 1–2 built (schema v10: Update value / Update balance,
Investments screen, With / Without investments switch); see `docs/CHANGELOG.md` and `docs/CAPTURE.md` "Automatic balances".
It is committed and pushed to `main` (`92d3166`) but **NOT released yet**: `npm run release` stopped at its first check
("Not signed in to Cloudflare"), so nothing reached the web app or the phones. The last release is still
`release-20261115-1930`.

**What the user does before / at the start of the next session:**
- Sign in to Cloudflare on this PC: type `! npx wrangler login` in the Claude Code prompt (opens the browser; approve).
- Then ask the session to release, or run it yourself: `npm run release -- "Investments: Update value, daily gains and
  losses kept apart from spending, With/Without investments switch"`.
- After the release: Android → More → Check for updates → Restart; iPhone web app → close and reopen. Then try it on the
  phone: open an investment → Update value (does the prompt stay above the keyboard?), Accounts → "Investments ›", the
  With / Without investments switch, and Update balance on a bank account. Note anything odd.
- For step 3 (moomoo), have the moomoo login at hand: the session will need someone to sign in and tap Approve once to
  test it. IBKR (step 5) needs ~10 minutes on IBKR's website later; the app will walk through it.

0. **Release first** (above) if it hasn't been done: check `git tag -l "release-*" --sort=-creatordate | head -1`
   (still `release-20261115-1930` means not released) and `npx wrangler whoami`.
1. **Ask the user what the phone check showed** and fix anything first: the new Update value prompt with the keyboard up on
   Android, the Investments screen, the switch; still open from before: Save in More → Expense categories → + with the
   keyboard up (R10), Net worth › chart labels (R8), a refund-only day (R1), TalkBack on the totals bar (R3),
   pull-to-refresh on Daily, "Same" in the inbox, Drive "Last synced", the keypad's bottom row.
2. **Automatic balances, steps 3–5** (plan `~/.claude/plans/can-u-take-a-witty-raccoon.md`; endpoints and spike results
   in `docs/CAPTURE.md`): 3. moomoo: one-tap Approve (self-registered OAuth client + PKCE; https return link via a Worker
   page, Worker pass-through routes for the web app; tokens in SecureStore only); needs the user's moomoo login to test.
   4. Longbridge (accepts `ledger://connect`; map its numeric scopes first). 5. IBKR: guided Flex setup (token + query id).
   Each calls `recordValuation(source)`; deposits/withdrawals the broker reports become "money moved in/out" to record.
3. **Other feature work** (`docs/ROADMAP.md` "Next"): capture phase 2 (waiting on the user's PDF statements and alert
   samples), dark mode (needs nothing from the user), automatic releases from GitHub (optional).
4. **Small follow-ups, not asked for:** `components/sheets/BottomSheet.tsx` still sets the keyboard `behavior` on iOS only;
   there is no way to show a hidden account again (categories have "Show hidden").
