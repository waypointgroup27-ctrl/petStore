// Tests for `lib/cart-line.ts`: the names screen readers hear for each cart line's controls.
import assert from "node:assert/strict";
import test from "node:test";

import { cartLineName } from "../app/lib/cart-line.ts";

test("names a line by its product title", () => {
  assert.equal(cartLineName("Rope Toy"), "Rope Toy");
  assert.equal(cartLineName("Rope Toy", []), "Rope Toy");
});

test("adds the variant's option values, so two sizes of one product get different names", () => {
  assert.equal(cartLineName("Harness", ["M", "Red"]), "Harness, M / Red");
  assert.notEqual(cartLineName("Harness", ["S"]), cartLineName("Harness", ["M"]));
});

test("leaves out Shopify's placeholder for products without options, and blank values", () => {
  assert.equal(cartLineName("Rope Toy", ["Default Title"]), "Rope Toy");
  assert.equal(cartLineName("Harness", ["", "  ", null, undefined, "M"]), "Harness, M");
});

test("falls back to 'item' when there's no title", () => {
  for (const title of [null, undefined, "", "   "]) {
    assert.equal(cartLineName(title), "item", String(title));
  }
  assert.equal(cartLineName(null, ["M"]), "item, M");
});
