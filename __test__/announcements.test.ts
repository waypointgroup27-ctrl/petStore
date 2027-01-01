import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Resolve the `~/*` tsconfig path alias so the app module can run directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { loadedMoreMessage, variantSelectedMessage } = await import("../app/lib/announcements.ts");

const price = { amount: "39.99", currencyCode: "GBP" as const };

test("a chosen variant is announced with its option and price", () => {
  assert.equal(
    variantSelectedMessage({ label: "Size", value: "M" }, { availableForSale: true, price }),
    "Size M selected, £39.99",
  );
});

test("a sold-out variant is announced as sold out instead of its price", () => {
  assert.equal(
    variantSelectedMessage(
      { label: "Colour", value: "Beige Khaki" },
      { availableForSale: false, price },
    ),
    "Colour Beige Khaki selected, sold out",
  );
});

test("Load more announces how many products it added", () => {
  assert.equal(loadedMoreMessage(24), "24 more products loaded");
  assert.equal(loadedMoreMessage(1), "1 more product loaded");
});
