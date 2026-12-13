# Releasing

How a change reaches the phones, what the free tiers allow, and the sideloaded iPhone build.

Moved here from `CLAUDE.md` on 2026-11-13, text unchanged. Sections it mentions by name are listed in `CLAUDE.md` → "Where things are".

## Shipping updates (how the user gets changes)
**The user updates the Android app themselves: More → Check for updates → Restart.**
**Claude: ship every finished change with `npm run release`, never by running the steps by hand** (user's request, 2026-11-12).
1. Commit on `main` (merge the branch first), then `npm run release -- "what changed"` (`scripts/release.mjs`). It stops if:
   not on `main`, uncommitted changes, behind `origin/main`, not signed in (Expo → user runs `! npx eas-cli login`; Cloudflare →
   `! npx wrangler login`), `npm test` / `tsc` / lint fail, or a change needs a new APK (step 2). Then it runs `npm run deploy:web` →
   `eas update` (channel `preview`, runtime = `expo.version`, Android + sideloaded iPhone) → annotated tag `release-YYYYMMDD-HHMM`
   (message, web version id, update group: no need to note those ids here by hand) → pushes `main` + tags.
   `--dry-run` = checks only. `--web-only` / `--app-only` = one side (a web-only fix needs no `eas update`).
2. Native check: compares HEAD with tag `apk-<expo.version>`, the commit the installed APK was built from (`apk-1.3.0`: coin icon, 2026-12-13; `apk-1.2.0` = 80029ab).
   Flags: new/changed packages with native code (lockfile versions; `node_modules/<pkg>` has android/ios, a podspec or
   expo-module.config.json), new/changed `app.json` settings outside `extra`/`web` (removals are fine), changed icon/splash files,
   patches touching android/ios. An update needing native code the APK lacks can crash it on open. If flagged: bump
   `expo.version`, commit, `npm run build:apk` (EAS build `--wait`, then tags `apk-<version>` + pushes it) and the iOS workflow,
   then release. Pass `--native-ok` only after checking every flagged item is JS-only.
3. Tell the user: "Update ready: More → Check for updates → Restart" (and to reopen the iPhone web app).
- Check for updates (`app/(tabs)/more.tsx`, expo-updates `checkForUpdateAsync` / `fetchUpdateAsync` / `reloadAsync`) says
  "Up to date" or offers Restart; the line under More shows "Ledger 1.1.0 · update <date>" or "· built-in" (the APK's own code).
  Without the button an update only applies on the second launch after it was downloaded (force stop → open, twice).
- Updates only reach an APK with the same runtime (= `expo.version`: 1.3.0 since 2026-12-13 for the coin icon; 1.2.0 from 2026-11-02, SDK 58). Native changes (new module/plugin, icon, splash,
  permissions) → bump `expo.version`, build a new APK (`npm run build:apk`), user installs it **over**
  the old one (never uninstall: that erases the data). An APK at an older version gets no updates at all.
- If the user says an update "isn't there": check Settings → Apps → Ledger version / the More footer line, not the features
  (OTA features look the same on old and new APKs).

## Free Tier Constraints
- EAS Build free plan: up to 15 Android (and 15 iOS) builds, low priority, 45-min timeout. Code-only changes: `eas update`
  (unlimited) to channel `preview`; runtime = app version, so **bump `expo.version` whenever native code/plugins change**.
- Cloudflare Workers static assets: free; deployed with `npm run deploy:web` (`wrangler.jsonc`). Only `/api/*` runs the Worker
  script (`run_worker_first`), well inside the free 100,000 requests/day.
- Apple: no paid account, so no EAS iOS build/TestFlight. The `.ipa` is built unsigned on GitHub Actions (`macos-26`): private repo
  free plan = 2,000 min/month with macOS counted ×10 → ~200 macOS min; a build takes ~7 min (first run 2026-10-23, Xcode 26.6, 17 MB .ipa) ≈ 25 builds/month. Only native changes need a build.
- With "On this device" storage the data is only on the phone: back up from More → Backup & restore regularly (photos are not in backups, nor in Drive sync).

## iPhone native app (free)
- Build: GitHub → Actions → "iOS build" → Run workflow (`.github/workflows/ios-build.yml`: `expo prebuild` → `pod install` →
  unsigned Release `xcodebuild` → `Ledger.ipa` artifact, kept 30 days). Or `gh workflow run ios-build.yml --ref main`.
- Install: iPhone Settings → Privacy & Security → Developer Mode on; SideStore set up once from the Windows PC (pairing file, free
  Apple ID, LocalDevVPN on the phone); open `Ledger.ipa` in SideStore. Install new builds **over** the old one (data kept).
- 7-day signature: refreshed **on the phone** (can't be done from the PC/GitHub). Shortcuts → Automation → Time of Day (daily) →
  SideStore "Refresh All" → Run Immediately. After a big iOS update / phone reset SideStore may need its pairing file redone (PC).
  If the app ever won't open, open SideStore → Refresh; data is kept. Free Apple ID: max 3 sideloaded apps.
- Updates: `app.json` `updates.requestHeaders.expo-channel-name = preview` (a non-EAS build has no channel), runtime = app version,
  so the same `eas update` reaches Android and iPhone; More → Check for updates.
- Move data from the web app: web app More → Backup & restore → Back up now → Files; native app → Restore (or Drive sync).
