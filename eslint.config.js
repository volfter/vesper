// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Edge Functions run on Deno: `Deno.*` globals and `npm:`/`https:` imports
    // are not part of the app's lint/tsc toolchain. Their pure `_shared` modules
    // are still type-checked and tested through the app's import graph.
    ignores: ['dist/*', 'supabase/tests/*', 'supabase/functions/*'],
  },
]);
