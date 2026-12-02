// ESLint flat config. `npm run lint` runs it, and so does `npm run check` (ENGINEERING.md §1).
// eslint-config-prettier comes last so formatting is left to Prettier.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "build/",
    "dist/",
    ".react-router/",
    ".shopify/",
    // Generated files: regenerate them, don't edit them.
    "app/components/wordmarks.generated.ts",
    "storefront-graphql-env.d.ts",
    "customer-account-graphql-env.d.ts",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    // Node scripts. a11y-check.mjs also runs callbacks in the browser through Puppeteer.
    files: ["scripts/**/*.mjs", "*.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  prettier,
]);
