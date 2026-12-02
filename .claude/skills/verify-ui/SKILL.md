---
name: verify-ui
description: Verify a PAWVEN storefront UI change the way ENGINEERING.md requires: run the automated accessibility check, do a keyboard pass, inspect the accessibility tree, check light and dark colour schemes at desktop, 390px and 320px, walk the shop's edge cases, and write up what was and wasn't verified for the PR. Use this whenever you change anything a shopper sees or interacts with in this repo (components, routes, CSS, design settings, copy that changes layout), before you commit, push or open a PR, and whenever someone asks you to "check", "test", "QA" or "make sure it works" on a page, even if they don't mention accessibility.
---

# Verify a UI change

Typecheck and unit tests don't show whether a shopper can actually use a page. This skill is the
"run the app and use it for real" step from ENGINEERING.md §2 and §6 for anything visual or interactive.
Work through it in order and keep notes as you go, because the last step turns them into the PR's
"How it was tested", "Accessibility" and "Not verified" sections.

## 1. Run the app

- If nothing is answering on http://localhost:5173, start `npm run dev` in the background (it uses `.env`; never print it).
  Run only one dev server, because other agents may be sharing the port.
- Run `npm run check` first if you haven't since your last edit. There's no point testing a broken build.

## 2. Automated accessibility check

Run `npm run a11y` in a second terminal. It covers 13 page views (light and dark, desktop and mobile) plus 320px reflow.

- Every `FAIL` must be fixed before you push. A failure on a page you didn't touch still counts.
  To see whether it's already on `staging`, check out `staging` in a separate worktree
  (`git worktree add ../petstore-staging staging`). Copy `.env` into it (it's gitignored, so never commit it) and run `npm ci`.
  Start its dev server on another port (`npx vite dev --port 5174` from there), then run
  `A11Y_BASE_URL=http://localhost:5174 npm run a11y` from this repo.
  If it fails there too, list it in the PR as pre-existing rather than ignoring it. Remove the worktree afterwards.
  Also check ENGINEERING.md §12 (Known gaps).
- Read the `warn` lines too. A new warning on the page you changed usually means a real problem, such as a small target or a moderate axe rule.
- If your change adds a new page or state that the script doesn't visit (a new route, a dialog, a form state),
  either add it to the `pages` list in `scripts/a11y-check.mjs` or check it by hand in step 3. Say which in the PR.

## 3. Check the changed UI directly

Use whatever browser automation you have (the `agent-browser` or `run` skills, or puppeteer-core, which is
already a dev dependency). Open the page you changed at:

- **1440px and 390px** in the store default scheme (light)
- **a dark scheme**: set the cookie `pawven_design=scheme%3Dmidnight`, or pick one on `/settings` (it previews in that browser only)
- **320px** if you changed layout

On each one:

1. **Keyboard.** From the top of the page, Tab through every control you added or changed.
   - Each one gets a visible focus ring and can be used with Enter or Space (arrow keys in the mega menu).
   - Dialogs trap focus, close with Escape, and return focus to their opener.
   - After an async action (add to cart, load more, remove line), check where focus ends up with `document.activeElement`.
     It must not be `<body>`. A `disabled` attribute set while a button has focus is the usual cause.
2. **Accessibility tree.** For each changed control, read its role and accessible name
   (`page.accessibility.snapshot()` in puppeteer, or the browser's accessibility panel).
   - Is the name present, and does it start with the visible text?
   - Does it keep words like "Sold out"?
   - If the change updates content asynchronously, check that a `role="status"` or `role="alert"` region actually gets text.
3. **Look at it.** Take a screenshot of each viewport and scheme and read it. Look for:
   - clipped or overlapping text
   - long Collective product titles breaking the layout
   - low-contrast text over images
   - anything that only works on hover

## 4. Shop edge cases

Try the ones your change could reach. These are where this storefront has broken before:

- **Collections:** an empty collection, a collection of one, `/collections/all`.
- **Products:** a single-variant product, a sold-out variant, a product with no images or blank alt text, a very long title.
- **Cart:** an empty cart, a cart with items from two suppliers (they ship separately).
- **Admin content:** a blank metaobject or metafield field (homepage, tiles, product FAQs). The page must still render cleanly.
- **Load state:** logged out, slow network, and before JavaScript loads (links in the header and drawers must still work).

## 5. Report

Write these straight into the PR template sections:

- **How it was tested:** the commands and their results (`npm run check`, `npm run a11y`: pass, or which failures).
  Then the pages, viewports and schemes you checked by hand.
- **Accessibility:** the keyboard path you took, the focus-return results, and the names you checked in the tree.
- **Screenshots:** desktop and 390px, light and dark.
- **Not verified:** screen readers. An agent can't run VoiceOver or NVDA, so copy the matching steps from ENGINEERING.md §6
  for a person to do before release, especially for forms, dialogs, the cart, variant pickers and navigation.
  Also list any edge case you couldn't set up (e.g. "no sold-out products in the store to test with").

Stop the dev server if you started it.
