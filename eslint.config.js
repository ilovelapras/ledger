// ESLint (flat config): Expo's rules, including react-hooks/exhaustive-deps. `npm run lint`; CI runs it too.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'node_modules/*', '.expo/*', '.wrangler/*', 'ios/*', 'android/*', 'public/*'],
  },
  {
    rules: {
      // An HTML rule: apostrophes and quotes in React Native <Text> need no escaping.
      'react/no-unescaped-entities': 'off',
    },
  },
]);
