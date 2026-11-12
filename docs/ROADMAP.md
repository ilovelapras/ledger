# Roadmap

Features and decisions still to come. Code-health and UI items from the 2026-11-13 review are in `docs/BACKLOG.md`.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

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
