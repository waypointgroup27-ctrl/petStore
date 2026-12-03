// Tests for `lib/cart-line.ts`: the names screen readers hear for each cart line's controls.
import assert from "node:assert/strict";
import test from "node:test";

import { cartLineName, cartWarningMessage, isUnavailableLine } from "../app/lib/cart-line.ts";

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

test("explains, in plain words, a line Shopify couldn't sell", () => {
  // Shopify's own text for this warning, as the cart API returned it for a sold-out variant.
  const soldOut = {
    code: "MERCHANDISE_OUT_OF_STOCK",
    message: "The product 'Sisal Ball - Jixiang Cat Paw Ball' is already sold out.",
  };
  assert.equal(
    cartWarningMessage(soldOut, "Sisal Ball, Jixiang Cat Paw Ball"),
    "Sorry, Sisal Ball, Jixiang Cat Paw Ball is sold out.",
  );
  assert.equal(cartWarningMessage(soldOut), "Sorry, This item is sold out.");
  assert.match(
    cartWarningMessage({ code: "MERCHANDISE_NOT_ENOUGH_STOCK", message: "x" }, "Harness, M"),
    /^Sorry, there aren't enough of Harness, M in stock/,
  );
  assert.equal(
    cartWarningMessage({ code: "PRODUCT_UNAVAILABLE_IN_BUYER_LOCATION", message: "x" }, "Bed"),
    "Sorry, Bed isn't available where you are.",
  );
});

test("keeps Shopify's message for any other warning", () => {
  const warning = { code: "DISCOUNT_NOT_FOUND", message: "Discount code not found." };
  assert.equal(cartWarningMessage(warning, "Bed"), "Discount code not found.");
});

test("a line at quantity 0 is one Shopify couldn't sell", () => {
  assert.equal(isUnavailableLine({ quantity: 0 }), true);
  assert.equal(isUnavailableLine({ quantity: 1 }), false);
});
