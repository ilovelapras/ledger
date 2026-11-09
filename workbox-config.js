// Service worker for the web build: precaches every exported file so the installed web app opens offline.
// Generated into dist/sw.js by `npm run build:web`.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,wasm,json,png,ico,ttf,otf,woff,woff2}'],
  // version.json = the newest version on the server (Check for updates): always fetched, never cached.
  globIgnores: ['_headers', 'sw.js', 'workbox-*.js', 'version.json'],
  swDest: 'dist/sw.js',
  // New cache name = every file is fetched again with the current headers (v2: COEP require-corp for Safari;
  // v3: no framing, nosniff, no referrer).
  cacheId: 'ledger-v3',
  // The SQLite wasm and the JS bundle are large.
  maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
  navigateFallback: '/index.html',
  // The Worker's sign-in endpoints are never answered from the cache.
  navigateFallbackDenylist: [/^\/api\//],
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
};
