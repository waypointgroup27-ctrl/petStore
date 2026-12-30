// Tests for `lib/summary.ts`: the short product summary under the price.
// The examples are from the shop's own supplier descriptions.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Resolve the app's `~/*` alias so the module can run under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// A dynamic import: static imports are linked before this module body registers the hook.
const { summariseHtml } = await import("../app/lib/summary.ts");

test("a description that fits is given whole, with no ellipsis", () => {
  assert.equal(
    summariseHtml(
      "<h3>Details</h3><p>Material: Metal, plastic</p><p>Suitable for: Dogs, cats</p>",
      30,
    ),
    "Details. Material: Metal, plastic. Suitable for: Dogs, cats",
  );
  assert.equal(summariseHtml("<p>One two three</p>", 3), "One two three");
  assert.equal(summariseHtml("<p>Soft, warm and washable.</p>", 30), "Soft, warm and washable.");
});

test("a summary that's cut ends in an ellipsis", () => {
  assert.equal(summariseHtml("<p>One two three four</p>", 3), "One two three…");
});

test("a cut never leaves punctuation dangling before the ellipsis", () => {
  assert.equal(summariseHtml("Soft, warm, washable", 2), "Soft, warm…");
  assert.equal(summariseHtml("Bed, backpack — all in one", 3), "Bed, backpack…");
  assert.equal(summariseHtml("Beds &amp; blankets", 2), "Beds…");
  assert.equal(summariseHtml("<p>Built to last</p><p>Made in Yorkshire</p>", 3), "Built to last…");
  assert.equal(summariseHtml("Wait for it… here it is", 3), "Wait for it…");
  // A closing bracket or quote belongs to the words before it.
  assert.equal(summariseHtml("Dogs (up to 15kg) love it", 4), "Dogs (up to 15kg)…");
});

test("a heading, paragraph or line break never runs into the words after it", () => {
  assert.equal(
    summariseHtml("<h3>Specifications</h3><p>Material: Plastic</p><p>Sold as a set: Yes</p>", 30),
    "Specifications. Material: Plastic. Sold as a set: Yes",
  );
  assert.equal(
    summariseHtml("🐾 Your dog's bed — all in one.<br>The BarkPack folds up.", 30),
    "🐾 Your dog's bed — all in one. The BarkPack folds up.",
  );
});

test("numbers, initials and addresses keep their full stops", () => {
  const text = "A 1.5L bowl made in the U.S.A, see www.Example.Com/Dogs.Html";
  assert.equal(summariseHtml(`<p>${text}</p>`, 30), text);
});

test("nothing in, nothing out", () => {
  assert.equal(summariseHtml("", 30), "");
  assert.equal(summariseHtml("<p>&nbsp;</p>", 30), "");
});
