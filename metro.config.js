const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web: bundle its .wasm file. The COOP/COEP headers it needs (SharedArrayBuffer for the synchronous
// API) can't be set here: `server.enhanceMiddleware` only reaches Metro's own responses, not the HTML page the Expo
// dev server sends (re-tested on SDK 58). Test the web app with `npm run preview` instead (`public/_headers`).
config.resolver.assetExts.push('wasm');

module.exports = withNativeWind(config, { input: './app/global.css' });
