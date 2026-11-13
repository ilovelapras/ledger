// Shipping, in one command. Run from a clean `main`.
//
//   npm run release -- "what changed"     web app + app update (Android APK, sideloaded iPhone app)
//     --dry-run     checks only (steps 1–3), ships nothing
//     --web-only    only the web app (e.g. a web-only fix)
//     --app-only    only the app update
//     --native-ok   ship although step 3 flagged something (only after checking it really is JS-only)
//
//   npm run build:apk                     after a native change (bump expo.version first): new APK on EAS,
//                                         then tag apk-<version> so later releases are checked against it
//
// Release steps:
//   1. on main, nothing uncommitted, not behind origin/main, signed in to Expo / Cloudflare
//   2. npm test + tsc --noEmit + lint
//   3. native check: since the commit the installed APK was built from (tag apk-<expo.version>), nothing needs
//      a new APK: no new/changed package with native code, no new/changed native app.json setting (removals are
//      fine), no changed icon/splash file, no patch touching android/ios code. An update needing native code the
//      APK lacks can crash the app on open.
//   4. web: npm run deploy:web
//   5. app: eas update, channel preview (runtime = expo.version)
//   6. annotated tag release-<time> (message, web version, update group); push main + tags

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const mode = args[0] === 'apk' ? 'apk' : 'release';
const message = (mode === 'apk' ? args.slice(1) : args).filter((a) => !a.startsWith('--')).join(' ').trim();
const dryRun = flag('--dry-run');
const doWeb = mode === 'release' && !flag('--app-only');
const doApp = mode === 'release' && !flag('--web-only');

function stop(text) {
  console.error(`\n✖ ${text}\n`);
  process.exit(1);
}
function step(text) {
  console.log(`\n▶ ${text}`);
}

// git is a real executable: arguments are passed as-is, no shell quoting.
function git(...gitArgs) {
  const r = spawnSync('git', gitArgs, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${gitArgs.join(' ')}: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim();
}
function gitOk(...gitArgs) {
  return spawnSync('git', gitArgs, { encoding: 'utf8' }).status === 0;
}

// npm/npx are .cmd files on Windows, so they need a shell; quote() keeps a message one argument there.
function quote(text) {
  return `"${text.replace(/["%$`\\]/g, '')}"`;
}
function sh(cmd) {
  const r = spawnSync(cmd, { shell: true, stdio: 'inherit' });
  if (r.status !== 0) stop(`Failed: ${cmd}`);
}
function shQuiet(cmd) {
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
// Shows the output live and also returns stdout (for the deploy/update ids).
function shTee(cmd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, { shell: true, stdio: ['inherit', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      process.stdout.write(chunk);
    });
    child.on('close', (code) => resolve({ ok: code === 0, out }));
  });
}

// ---- 1. preflight -------------------------------------------------------------------------------------------

const expo = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const version = expo.version;
const apkTag = `apk-${version}`;

function preflight() {
  step('Checking git');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch !== 'main') stop(`On branch "${branch}". Merge into main first: releases ship main.`);
  if (git('status', '--porcelain')) stop('Uncommitted changes. Commit them first: a release ships what is committed.');
  git('fetch', 'origin', '--tags', '--quiet');
  const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'));
  if (behind > 0) stop(`main is ${behind} commit(s) behind origin/main. Pull first.`);

  if (doApp || mode === 'apk') {
    step('Checking Expo sign-in');
    const who = shQuiet('npx eas-cli whoami');
    if (!who.ok || /not logged in/i.test(who.out)) stop('Not signed in to Expo. Run: ! npx eas-cli login');
  }
  if (doWeb) {
    step('Checking Cloudflare sign-in');
    const who = shQuiet('npx wrangler whoami');
    if (!who.ok || /not authenticated/i.test(who.out)) stop('Not signed in to Cloudflare. Run: ! npx wrangler login');
  }
}

// ---- 2. tests -----------------------------------------------------------------------------------------------

function checks() {
  step('npm test');
  sh('npx jest');
  step('tsc --noEmit');
  sh('npx tsc --noEmit');
  step('lint');
  sh('npx eslint . --max-warnings 0');
}

// ---- 3. native check ----------------------------------------------------------------------------------------

// Things in `next` that `prev` doesn't have (new keys, new array items, changed values). Removals are fine:
// the APK still has the old native code, the new JS just doesn't use it.
function added(prev, next, path, out) {
  if (path === 'expo.extra' || path === 'expo.web') return; // extra ships inside updates; web isn't in the APK
  if (Array.isArray(next)) {
    const before = new Set((Array.isArray(prev) ? prev : []).map((x) => JSON.stringify(x)));
    for (const item of next) if (!before.has(JSON.stringify(item))) out.push(`${path} adds ${JSON.stringify(item)}`);
  } else if (next && typeof next === 'object') {
    for (const key of Object.keys(next)) {
      if (prev && typeof prev === 'object' && key in prev) added(prev[key], next[key], `${path}.${key}`, out);
      else out.push(`${path}.${key} is new`);
    }
  } else if (prev !== next) {
    out.push(`${path} changed: ${JSON.stringify(prev)} → ${JSON.stringify(next)}`);
  }
}

function assetPaths(node, path, out) {
  if (path === 'expo.web') return out;
  if (typeof node === 'string' && node.startsWith('./')) out.push(node.slice(2));
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) assetPaths(value, `${path}.${key}`, out);
  }
  return out;
}

function hasNativeCode(dir) {
  if (!existsSync(dir)) return null;
  if (existsSync(join(dir, 'android')) || existsSync(join(dir, 'ios'))) return true;
  if (existsSync(join(dir, 'expo-module.config.json'))) return true;
  return readdirSync(dir).some((f) => f.endsWith('.podspec'));
}

function nativeCheck() {
  step(`Native check against ${apkTag} (the commit the installed APK was built from)`);
  if (!gitOk('rev-parse', '--verify', '--quiet', `refs/tags/${apkTag}`)) {
    stop(
      `No tag ${apkTag}. expo.version ${version} has no APK yet, so an update for it reaches no phone.\n` +
        '  Build one first: npm run build:apk',
    );
  }
  const problems = [];

  added(JSON.parse(git('show', `${apkTag}:app.json`)).expo, expo, 'expo', problems);

  const assets = [...new Set(assetPaths(expo, 'expo', []))];
  for (const file of assets) if (!gitOk('diff', '--quiet', apkTag, 'HEAD', '--', file)) problems.push(`${file} changed`);

  const prevLock = JSON.parse(git('show', `${apkTag}:package-lock.json`)).packages;
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
  for (const [dir, info] of Object.entries(lock)) {
    if (!dir.startsWith('node_modules/') || info.dev || prevLock[dir]?.version === info.version) continue;
    const native = hasNativeCode(dir);
    const name = dir.replace(/^.*node_modules\//, '');
    if (native === null && info.optional) continue; // a platform-specific binary for another OS
    if (native === null) problems.push(`${name} ${info.version} is not installed (run npm install), can't check it`);
    else if (native) problems.push(`${name} ${prevLock[dir]?.version ?? '(new)'} → ${info.version} has native code`);
  }

  const patches = git('diff', '--name-only', apkTag, 'HEAD', '--', 'patches').split('\n').filter(Boolean);
  for (const file of patches) {
    if (existsSync(file) && /^\+\+\+ .*\/(android|ios)\//m.test(readFileSync(file, 'utf8'))) {
      problems.push(`${file} patches native code`);
    }
  }

  if (problems.length === 0) {
    console.log('  Nothing needs a new APK.');
    return;
  }
  const list = problems.map((p) => `  - ${p}`).join('\n');
  if (flag('--native-ok')) {
    console.log(`  Flagged, shipping anyway (--native-ok):\n${list}`);
    return;
  }
  stop(
    `These changes may need a new APK:\n${list}\n\n` +
      '  If one does: bump expo.version in app.json, commit, npm run build:apk (and the iOS build), then release.\n' +
      '  If you checked and all are JS-only: npm run release -- "…" --native-ok',
  );
}

// ---- release ------------------------------------------------------------------------------------------------

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function pushWithTags(tags) {
  step('Pushing main and tags to GitHub');
  const r = spawnSync('git', ['push', 'origin', 'main', ...tags], { stdio: 'inherit' });
  if (r.status !== 0) console.warn(`  Push failed: already shipped; push later with: git push origin main ${tags.join(' ')}`);
}

async function release() {
  if (!message && !dryRun) stop('Say what changed: npm run release -- "Budget bars fixed"');
  preflight();
  checks();
  if (doApp) nativeCheck();
  if (dryRun) {
    console.log(`\n✔ Dry run passed. Would ship: ${[doWeb && 'web app', doApp && `app update (runtime ${version})`].filter(Boolean).join(' + ')}.\n`);
    return;
  }

  const notes = [];
  if (doWeb) {
    step('Web app: build + deploy to Cloudflare');
    const r = await shTee('npm run deploy:web');
    if (!r.ok) stop('Web deploy failed. Nothing else was shipped.');
    const id = r.out.match(/Current Version ID:\s*([0-9a-f-]+)/i)?.[1];
    notes.push(`web: ${id ?? 'deployed'}`);
  }
  if (doApp) {
    step(`App update: eas update, channel preview, runtime ${version}`);
    const r = await shTee(
      `npx eas-cli update --channel preview --environment preview -m ${quote(message)} --non-interactive --json`,
    );
    if (!r.ok) stop(`eas update failed.${doWeb ? ' The web app WAS deployed; rerun with --app-only.' : ''}`);
    let group = 'published';
    try {
      const updates = JSON.parse(r.out.slice(r.out.indexOf('[')));
      group = [...new Set(updates.map((u) => u.group))].join(', ') || group;
    } catch {}
    notes.push(`update group: ${group}`);
  }

  const tag = `release-${stamp()}`;
  git('tag', '-a', tag, '-m', `${message}\n\n${notes.join('\n')}`);
  pushWithTags(gitOk('rev-parse', '--verify', '--quiet', `refs/tags/${apkTag}`) ? [tag, apkTag] : [tag]);

  console.log(`\n✔ Shipped (${tag})\n  ${notes.join('\n  ')}`);
  if (doApp) console.log('  Android / iPhone app: More → Check for updates → Restart');
  if (doWeb) console.log('  Web app: close and reopen it (or More → Check for updates)');
  console.log('');
}

// ---- npm run build:apk --------------------------------------------------------------------------------------

async function buildApk() {
  preflight();
  if (gitOk('rev-parse', '--verify', '--quiet', `refs/tags/${apkTag}`)) {
    stop(`${apkTag} already exists: version ${version} has an APK. Bump expo.version in app.json (and commit) first.`);
  }
  checks();
  step(`Building the Android APK for ${version} on EAS (free tier: low priority, can take a while)`);
  const r = await shTee('npx eas-cli build -p android --profile preview --non-interactive --wait --json');
  if (!r.ok) stop('APK build failed. No tag made.');
  let url = '';
  try {
    url = JSON.parse(r.out.slice(r.out.indexOf('[')))[0]?.artifacts?.buildUrl ?? '';
  } catch {}
  git('tag', '-a', apkTag, '-m', `Android APK ${version}${url ? `\n\n${url}` : ''}`);
  pushWithTags([apkTag]);
  console.log(`\n✔ APK ${version} built and tagged ${apkTag}${url ? `\n  ${url}` : ''}`);
  console.log('  Install it OVER the old app (never uninstall: that erases the data).');
  console.log('  iPhone app: gh workflow run ios-build.yml --ref main, then install the .ipa over the old one in SideStore.\n');
}

await (mode === 'apk' ? buildApk() : release());
