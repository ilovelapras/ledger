// Service worker for the web build: precaches every exported file so the installed web app opens offline.
// Generated into dist/sw.js by `npm run build:web`.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,wasm,json,png,ico,ttf,otf,woff,woff2}'],
  globIgnores: ['_headers', 'sw.js', 'workbox-*.js'],
  swDest: 'dist/sw.js',
  // New cache name = every file is fetched again with the current headers (v2: COEP require-corp for Safari;
  // v3: no framing, nosniff, no referrer).
  cacheId: 'ledger-v3',
  // The SQLite wasm and the JS bundle are large.
  maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
  navigateFallback: '/index.html',
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
};
