import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier";
import importPlugin from "eslint-plugin-import-x";
import pluginVue from "eslint-plugin-vue";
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
    plugins: {
      "import-x": importPlugin,
    },
    settings: {
      "import-x/core-modules": ["bun", "bun:test"],
      // Nuxt aliases: ~/, ~~/, @/, @@/ and #shared, #app, #imports, ...
      "import-x/internal-regex": "^(~~?|@@?)/|^#",
    },
    rules: {
      "import-x/order": [
        "warn",
        {
          distinctGroup: true,
          "newlines-between": "always",
          alphabetize: {
            order: "asc",
            caseInsensitive: true,
          },
          groups: [
            "builtin",
            "external",
            "internal",
            ["parent", "sibling", "index"],
            "unknown",
            "type",
            "object",
          ],
        },
      ],
      "func-style": ["warn", "declaration", { allowArrowFunctions: true }],
      "prefer-arrow-callback": ["warn"],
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
