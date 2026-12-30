// The rules for focus after a link changes the page (app/lib/page-focus.ts). The DOM part is
// checked with real key presses in scripts/a11y-keyboard.mjs ("Moving between pages").
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { PageFocusFacts } from "../app/lib/page-focus.ts";

// Resolve the `~/*` tsconfig path alias so the app module can run directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { pageFocusAction, pageKey } = await import("../app/lib/page-focus.ts");

/** A link in the old page was followed: the usual case. */
const FOLLOWED: PageFocusFacts = {
  pageChanged: true,
  retried: false,
  dialogOpen: false,
  scrolledPastHeading: false,
  focus: "lost",
};

test("filters, sort, a variant, Load more and hashes are the same page", () => {
  const dogs = pageKey({ pathname: "/collections/dogs", search: "" });
  for (const search of ["?filter.v.price.gte=20", "?sort_by=price-ascending", "?after=abc"]) {
    assert.equal(pageKey({ pathname: "/collections/dogs", search }), dogs);
  }
  assert.notEqual(pageKey({ pathname: "/collections/cats", search: "" }), dogs);
});

test("a search for other words is another page, and a filtered search isn't", () => {
  const beds = pageKey({ pathname: "/search", search: "?q=bed" });
  assert.equal(pageKey({ pathname: "/search", search: "?q=bed&sort_by=price-ascending" }), beds);
  assert.notEqual(pageKey({ pathname: "/search", search: "?q=lead" }), beds);
  assert.notEqual(pageKey({ pathname: "/search", search: "" }), beds);
});

test("a new page's heading takes focus, wherever focus was left outside its content", () => {
  assert.equal(pageFocusAction(FOLLOWED), "heading");
  assert.equal(pageFocusAction({ ...FOLLOWED, focus: "elsewhere" }), "heading");
});

test("the first load and changes to the same page leave focus alone, and say nothing", () => {
  const same = { ...FOLLOWED, pageChanged: false };
  assert.equal(pageFocusAction(same), "none");
  assert.equal(pageFocusAction({ ...same, focus: "elsewhere" }), "none");
  assert.equal(pageFocusAction({ ...same, scrolledPastHeading: true }), "none");
  assert.equal(pageFocusAction({ ...same, dialogOpen: true }), "none");
});

test("focus stays where it is, and the page's title is said instead", () => {
  // A dialog opened while the page loaded; Back to a place further down; a category tile.
  assert.equal(pageFocusAction({ ...FOLLOWED, dialogOpen: true }), "announce");
  assert.equal(pageFocusAction({ ...FOLLOWED, scrolledPastHeading: true }), "announce");
  assert.equal(pageFocusAction({ ...FOLLOWED, focus: "followed-link" }), "announce");
});

test("nothing is said twice: product options and the error page speak for themselves", () => {
  assert.equal(pageFocusAction({ ...FOLLOWED, focus: "product-option" }), "none");
  assert.equal(pageFocusAction({ ...FOLLOWED, focus: "error-page" }), "none");
});

test("a Try again that worked gives focus to the page, unless the shopper has moved it", () => {
  const retried = { ...FOLLOWED, pageChanged: false, retried: true };
  assert.equal(pageFocusAction(retried), "heading");
  assert.equal(pageFocusAction({ ...retried, focus: "elsewhere" }), "none");
  // It failed again: the error page has focus and its own message.
  assert.equal(pageFocusAction({ ...retried, focus: "error-page" }), "none");
});
