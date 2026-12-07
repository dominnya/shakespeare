import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import pluginVue from "eslint-plugin-vue";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".nuxt",
    ".nitro",
    ".output",
    ".cache",
    "dist",
    "public",
    "tests/ui/screenshots",
    "src/server/database/schema.ts",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // Nuxt/Nitro auto-imports are invisible to ESLint; `nuxt typecheck` covers undefined refs.
      "no-undef": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true },
      ],
      "vue/multi-word-component-names": "off",
      // Optional type-based props already default to undefined
      "vue/require-default-prop": "off",
    },
  },
  prettier,
);
