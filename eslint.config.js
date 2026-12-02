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
    // Agent worktrees (other branches' checkouts) live here; they're not this checkout's code.
    ".claude/worktrees/",
    // Generated files: regenerate them, don't edit them.
    "app/components/wordmarks.generated.ts",
    "storefront-graphql-env.d.ts",
    "customer-account-graphql-env.d.ts",
    // Copied verbatim from @shopify/hydrogen; keep it identical to upstream.
    "app/standard-actions.d.ts",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    rules: {
      // `<ul role="list">` is deliberate: Safari and VoiceOver drop list semantics when
      // `list-style: none` is set (Tailwind's reset does), and the role puts them back.
      "jsx-a11y/no-redundant-roles": ["error", { ul: ["list"], ol: ["list"] }],
      // `interface Env extends AppEnv {}` is how env.d.ts merges declarations.
      "@typescript-eslint/no-empty-object-type": [
        "error",
        { allowInterfaces: "with-single-extends" },
      ],
      // Warn, not error, until the existing cases are fixed: ENGINEERING.md §12 (Known gaps).
      "jsx-a11y/no-noninteractive-tabindex": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  {
    // Node scripts. a11y-check.mjs also runs callbacks in the browser through Puppeteer.
    files: ["scripts/**/*.mjs", "*.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  prettier,
]);
