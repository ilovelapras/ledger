# Automatic capture and automatic balances

The import inbox (built), the capture sources still to come, and the research on bank and broker APIs.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

## Automatic capture (import inbox) — plan `~/.claude/plans/twinkly-humming-cocoa.md`
Every source → `Candidate` → `addCandidates` (`db/imports.ts`; dedupe below) → inbox → `confirmItems` (form values → `formToEntries` → `createTransaction`) or the entry form
(`transaction/new?importId=&choice=`, `markAdded` on save). Nothing is booked without the user. Suggestions: account from
`import_links`, category from `import_rules`, else `knownCategory`; card "PAYMENT - THANK YOU" → transfer from the card's bank.
`listPending` flags a posted transaction on the same account/amount within ±3 days (`matchId`). Old handled items purged after 90 days.
**Text from outside starts unticked (2026-11-15, review R16):** any app or web page can open `ledger://import?text=…&sender=…`
(the iPhone Shortcut uses it too), so a made-up "bank alert" with a chosen bank logo could arrive. Link items are always stored
as source `shortcut` (a `source=` param is ignored, so a link can't pass as a notification or email); in the inbox every
`shortcut` item (link, Shortcut, text pasted in Import settings) starts unticked and is tagged "Link or paste". Other sources
start ticked as before.
**Dedupe (2026-11-13; rule: when unsure keep both, never drop silently):**
- Exact repeat: `fingerprint` (bank, card digits, date, **time**, direction, currency, amount, merchant key, batch occurrence).
- Same purchase reported another way: `nearTwin` merges into the existing item (fills blanks) when it comes from another
  source, or another app (`bank IS NOT ?`: a Google Wallet tap has no bank), with the same amount/currency/direction and a
  compatible bank/card. The window is ±1 day (`LIVE_MATCH_DAYS`), or ±3 (`MATCH_DAYS`) when a PDF statement line is involved.
  The merchants must look alike (`sameMerchant` in `domain/importing/match.ts`).
- Known residual (would need a "sources seen" column): two same-merchant, same-amount, same-day spends where the email
  arrives for both but the push for only one → the 2nd email merges into the 1st item.
- Opt-in: features live in `services/capture.ts` `CAPTURE_FEATURES` (key, title, description, needs, `available()`, `enable()`);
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

## Automatic balances from bank / investment app APIs (requested 2026-11-02) — plan `~/.claude/plans/can-u-take-a-witty-raccoon.md`

**Decided with the user (2026-11-16):** build moomoo, Longbridge and IBKR; market moves are **booked automatically**
(an exception to "nothing booked without confirming"; money moved in/out at the broker still waits for a tap, since its
other side is a bank account); gains/losses kept **apart** from income/spending with a per-day view; one **with / without
investments** switch for net worth and the Trans. tab.

**Done (2026-11-16, steps 1–2, schema v10):** `investment_values` + equity account 3200 "Investment gains"; `recordValuation`
(one posting per account per day, updated in place; first value: market or starting balance); **Update value** on an
investment's page, **Update balance** on other assets; Investments screen; the switch; Trans. daily Investments line.
Details: `docs/ARCHITECTURE.md` (How Money Manager concepts map → "Investment value / gains").

**Still to build (steps 3–5):** broker connections that call `recordValuation(source: 'moomoo' | 'longbridge' | 'ibkr')`.
- Re-checked 2026-11-16 (sources: moomoo Open API "Getting Started" and MCP auth/FAQ pages; Longbridge "Getting Started"
  + `openapi-go/oauth/oauth.go`; IBKR Flex Web Service docs; SnapTrade broker-access guide; Tiger enterprise OAuth docs):
  - **moomoo**: OAuth 2.1 + PKCE, public client registered by each install (`POST https://webapi.moomoo.com/oauth2/register`,
    body `redirect_uris`, `token_endpoint_auth_method: none`, `grant_types [authorization_code, refresh_token]`,
    `response_types [code]`, `client_name`; response `pkce_required: true`). Authorize
    `GET /oauth2/authorize/confirm?client_id&code_challenge&code_challenge_method=S256&redirect_uri&response_type=code&state`
    (code valid 5 min, once); token `POST /oauth2/token` (form: authorization_code + code_verifier, or refresh_token).
    Access 2 h; refresh 14 days unused by default (3 h–30 days set at registration; not rotated on refresh). Scopes
    `trade:read` (funds, positions, orders, fills) vs `trade:write`: refuse a grant with `trade:write`; scope string also
    carries `accid:<n>`. 100 requests/min per IP. Endpoints (docs list): `/api/trading/account/get-accounts`, `get-funds`,
    `get-positions`; amounts may carry signs and separators ("+1,400.00"). Prior art: the open-source app Sure (PR
    we-promise/sure#4702) connects moomoo SG this way.
  - **Longbridge**: OAuth 2.0 + PKCE, public client by `POST https://openapi.longbridge.com/oauth2/register` (same body);
    authorize `/oauth2/authorize`, token `/oauth2/token`, revoke `/oauth2/revoke` (RFC 7009); refresh tokens may rotate (store
    the new one). Registration response lists scopes as numbers ("4 6 10 11 12"): map which is account-read vs trade before
    building the scope check. Account balance / positions: REST paths still to take from the SDK source.
  - **IBKR**: no consent flow for a personal app (third-party OAuth is for registered firms; SnapTrade's IBKR link needs the
    same Flex setup). Flex Web Service: the user creates a Flex Query (Change in NAV, by day) and a token (6 h–1 y) in the
    Client Portal (Settings → Account Reports → Flex Web Service), then pastes token + query id. SendRequest → GetStatement.
  - Not doable for this user: Tiger OAuth (registered companies only; the personal key can trade), uSmart (application +
    agreement, docking number + SSL key), IG (needs the IG password), banks (no personal APIs; SGFinDex is for registered
    companies), Syfe / Chocolate Finance / Endowus (no API) → **Update value** by hand, or statements (phase 2).
- **Spike 2026-11-16** (throwaway clients registered with curl; client_name "Ledger test", redirect example.com; their
  tokens were not kept, so they can't be deleted, harmless): moomoo **rejects** `ledger://connect` ("redirect_uri must use
  HTTPS (except loopback)") and accepts `https://…` → Android returns through a Worker page (`/api/connect/return`, big
  "Back to Ledger" button → `ledger://connect?code&state`). Longbridge accepts both `ledger://connect` and `https://…`.
  CORS: Longbridge sends `Access-Control-Allow-*`; moomoo and IBKR Flex don't → the web app needs Worker pass-through routes.
- Still to get from the user's own accounts once connected: a real moomoo cash-log response (how deposits/withdrawals are
  named, anonymised into `fixtures-private/`) and the IBKR Flex field names.

Original notes (2026-11-02, kept for reference):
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
