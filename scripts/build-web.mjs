// `npm run build:web`: Expo web export → build id → service worker.
// The build id (the build time) goes into index.html (the version this page runs) and /version.json (the newest
// version on the server, never cached by the service worker); More → Check for updates compares them
// (services/appUpdates.web.ts).

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const build = new Date().toISOString();
const run = (cmd) => execSync(cmd, { stdio: 'inherit' });

run('npx expo export -p web');

const indexPath = 'dist/index.html';
const html = readFileSync(indexPath, 'utf8');
if (!html.includes('</head>')) throw new Error('dist/index.html has no </head>');
writeFileSync(indexPath, html.replace('</head>', `<meta name="ledger-build" content="${build}" /></head>`));
writeFileSync('dist/version.json', JSON.stringify({ build }));

run('npx workbox generateSW workbox-config.js');
console.log(`Web build ${build}`);
