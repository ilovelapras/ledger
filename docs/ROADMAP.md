# Roadmap

Features and decisions still to come. Code-health and UI items are in [BACKLOG.md](BACKLOG.md); what was done, and when,
is in [CHANGELOG.md](CHANGELOG.md). Pruned on 2026-11-13: finished items now live only in the changelog.

## Decisions that stand
- **Free / most economical for both platforms (2026-10-22).** No Apple Developer Program ($99/yr), no paid services.
  Android = APK + `eas update`; iPhone = the web app (PWA), with the sideloaded native app as an option.
- **No automatic iCloud.** It needs a native app or CloudKit JS, both need the paid Apple account, and Android can't use it.
  Google Drive is the sync between the phones; the manual way stays (More → Backup & restore → Back up now on the iPhone →
  save to iCloud Drive in Files). Revisit only if the user decides to pay for the Apple Developer Program.

## Next
1. **Automatic capture Phase 2**: PDF statements and the alert samples still to come from the user
   (see [CAPTURE.md](CAPTURE.md)). Waiting on the user (2026-11-16): a few real PDF statements and alert messages, account
   numbers may be blanked out.
2. **Automatic balances from broker APIs** (plan approved 2026-11-16, see [CAPTURE.md](CAPTURE.md)): steps 1–2 done
   (Update value / Update balance, Investments screen, with/without-investments switch, schema v10). Next: step 3 moomoo
   (one-tap Approve; Worker return page + pass-through routes), step 4 Longbridge, step 5 IBKR (guided Flex setup).
   Banks can't be connected for free: their balances keep coming from alerts/statements (1) and Update balance.
3. **Testing on real devices**: the keypad bottom row on an Android phone and an iPhone (only checked in code and on the
   web); a manual pass of the iPhone web app (Drive sign-in from the home-screen app, Android ↔ iPhone sync, receipt photo,
   Back up now → Files).
4. **Dark mode**: the colour tokens it needed are in place (`components/ui/colors.json`); add a dark list and switch on
   the system setting (the user's dark palette for the coin theme: background `#121821`, surface `#1F2A37`, surfaceAlt
   `#2A3646`, border `#344155`, text `#F5F1E6` / `#A9B2BE`, brand `#F6D365` on ink, income `#5CC98F`, expense `#F08A64`,
   error `#F97066`; all pass AA). Needs nothing from the user: the one to do while 1 waits for samples.
5. **Optional release workflow**: GitHub Actions on push to `main` running `npm run release` (needs the secrets
   `EXPO_TOKEN` and `CLOUDFLARE_API_TOKEN`; free).

## Later
- Encrypted backups and Drive snapshots.
- CSV statement import (PDF statements go through capture Phase 2).
- Per-table query invalidation instead of one `version` counter; exact integer FX math.
- Receipt OCR (deferred); syncing receipt photos (deferred).
- Native iPhone app (on hold: since the web app reached parity it only adds Shortcuts import): the user installs the
  `.ipa` via SideStore → note the bundle id SideStore shows → iOS OAuth client → build with Drive sync. Steps:
  [RELEASING.md → iPhone native app (free)](RELEASING.md#iphone-native-app-free).

## Reference: Google Cloud setup for Drive sync
Done for Android on 2026-10-23 and for the web on 2026-11-10. Kept for a new keystore or a native iOS client.
1. expo.dev → project ledger → Credentials → Android → `com.ilovelapras.ledger` → copy the keystore **SHA-1**.
   (Owner account aerodactyl21 = ok559260@gmail.com; SHA-1 `FB:72:BF:D0:E2:56:0E:0E:34:69:02:9C:BC:96:07:E1:B4:4C:1F:09`.)
2. console.cloud.google.com: new project "Ledger" → APIs & Services → Library → enable **Google Drive API**.
3. Google Auth Platform → Get started: app name Ledger, External, support/contact email; Data Access → add scope
   `.../auth/drive.appdata` manually (non-sensitive, no review); Branding: home page = the workers.dev URL, privacy + terms =
   `/privacy.html`, authorised domain `looiskylar.workers.dev`; Audience → **Publish app** (Testing mode signs out every 7 days).
   The "requires verification" banner / brand-verification issues can be ignored (only for sensitive scopes / logo).
4. Clients → create **Android** client (package `com.ilovelapras.ledger` + SHA-1) and **Web application** client.
   The web client's redirect URI is `<site>/settings/storage` (`REDIRECT_PATH` in `domain/googleOAuth.ts`): keep that route.
5. Put the Web client id in `app.json` `expo.extra.google.webClientId`. `extra` ships inside OTA updates, so try `eas update`
   first (no new APK); only if sign-in fails, bump the version + new APK.
6. Test: More → Data storage → Google Drive; conflict prompt, switching accounts, offline then online.
