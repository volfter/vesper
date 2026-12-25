// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Edge Functions работают на Deno: глобалы `Deno.*` и импорты `npm:`/`https:`
    // не входят в цепочку линтера и tsc приложения. Их чистые модули `_shared`
    // всё равно проверяются типами и тестами через граф импортов приложения.
    ignores: ['dist/*', 'supabase/tests/*', 'supabase/functions/*'],
  },
]);
