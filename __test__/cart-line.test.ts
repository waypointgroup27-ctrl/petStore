// Tests for `lib/cart-line.ts`: the names screen readers hear for each cart line's controls.
import assert from "node:assert/strict";
import test from "node:test";

import { createEmptyCartErrors, type CartWarning } from "@shopify/hydrogen";

import {
  canCheckOut,
  cartBannerMessages,
  cartLineName,
  cartWarningMessage,
  isUnavailableLine,
  visibleCartBannerMessages,
} from "../app/lib/cart-line.ts";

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

// Shopify's own text for this warning, as the cart API returned it for a sold-out variant.
const SOLD_OUT: CartWarning = {
  code: "MERCHANDISE_OUT_OF_STOCK",
  message: "The product 'Sisal Ball - Jixiang Cat Paw Ball' is already sold out.",
};

test("explains, in plain words, a line Shopify couldn't sell", () => {
  assert.equal(
    cartWarningMessage(SOLD_OUT, "Sisal Ball, Jixiang Cat Paw Ball"),
    "Sorry, Sisal Ball, Jixiang Cat Paw Ball is sold out.",
  );
  assert.equal(
    cartWarningMessage({ code: "MERCHANDISE_NOT_ENOUGH_STOCK", message: "x" }, "Harness, M"),
    "Sorry, we don't have as many of Harness, M as you chose, so your cart has what's left.",
  );
  assert.equal(
    cartWarningMessage({ code: "PRODUCT_UNAVAILABLE_IN_BUYER_LOCATION", message: "x" }, "Bed"),
    "Sorry, Bed isn't available where you are.",
  );
});

test("keeps Shopify's message without a line name, and for any other warning", () => {
  // Shopify's text names the product, so it beats a vague "this item" in a cart of several.
  assert.equal(cartWarningMessage(SOLD_OUT), SOLD_OUT.message);
  assert.equal(cartWarningMessage(SOLD_OUT, "  "), SOLD_OUT.message);
  const discount: CartWarning = { code: "DISCOUNT_NOT_FOUND", message: "Discount code not found." };
  assert.equal(cartWarningMessage(discount, "Bed"), "Discount code not found.");
});

test("a line at quantity 0 is one Shopify couldn't sell, and leaves nothing to check out", () => {
  assert.equal(isUnavailableLine({ quantity: 0 }), true);
  assert.equal(isUnavailableLine({ quantity: 1 }), false);
  assert.equal(canCheckOut({ totalQuantity: 0 }), false);
  assert.equal(canCheckOut({ totalQuantity: 1 }), true);
});

const SISAL = {
  id: "gid://shopify/CartLine/sisal?cart=c1",
  merchandise: {
    title: "Jixiang Cat Paw Ball",
    selectedOptions: [{ value: "Jixiang Cat Paw Ball" }],
    product: { title: "Sisal Ball" },
  },
};
const BLANKET = {
  id: "gid://shopify/CartLine/blanket?cart=c1",
  merchandise: { title: "Default Title", selectedOptions: [], product: { title: "Blanket" } },
};

test("the banner says why a line wasn't added, naming it, as long as it's in the cart", () => {
  const errors = createEmptyCartErrors();
  errors.lines.set(SISAL.id, { userErrors: [], warnings: [SOLD_OUT] });
  // A warning stored for a line that has since been removed explains nothing.
  errors.lines.set("gid://shopify/CartLine/gone?cart=c1", { userErrors: [], warnings: [SOLD_OUT] });

  assert.deepEqual(cartBannerMessages(errors, [BLANKET, SISAL]), [
    {
      key: `${SISAL.id}:MERCHANDISE_OUT_OF_STOCK`,
      kind: "warning",
      text: "Sorry, Sisal Ball, Jixiang Cat Paw Ball is sold out.",
    },
  ]);
  assert.deepEqual(cartBannerMessages(errors, [BLANKET]), []);
});

test("the banner lists errors before warnings, each text once", () => {
  const errors = createEmptyCartErrors();
  errors.network.push({ message: "Something went wrong updating your cart. Please try again." });
  errors.cart.userErrors.push({
    code: null,
    message: "Something went wrong updating your cart. Please try again.",
  });
  errors.cart.warnings.push({ code: "DISCOUNT_NOT_FOUND", message: "Discount code not found." });

  assert.deepEqual(
    cartBannerMessages(errors, []).map(({ kind, text }) => `${kind}: ${text}`),
    [
      "error: Something went wrong updating your cart. Please try again.",
      "warning: Discount code not found.",
    ],
  );
});

test("a dismissed warning stays dismissed, though Shopify repeats it with every change", () => {
  const errors = createEmptyCartErrors();
  errors.lines.set(SISAL.id, { userErrors: [], warnings: [SOLD_OUT] });
  const messages = cartBannerMessages(errors, [SISAL]);
  const dismissal = { errorsBefore: 100, warnings: new Set([messages[0]?.key ?? ""]) };

  // Found in review: a later change re-stamps the time, which used to bring the warning back.
  assert.deepEqual(visibleCartBannerMessages(messages, 200, dismissal), []);
  // The same product re-added as a new line is a new cause, so it shows.
  const readded = { ...SISAL, id: "gid://shopify/CartLine/readded?cart=c1" };
  errors.lines.set(readded.id, { userErrors: [], warnings: [SOLD_OUT] });
  const later = cartBannerMessages(errors, [readded]);
  assert.equal(visibleCartBannerMessages(later, 300, dismissal).length, 1);
});

test("a dismissed error shows again only when a new one is recorded", () => {
  const error = { key: "error:Oops", kind: "error" as const, text: "Oops" };
  const dismissal = { errorsBefore: 100, warnings: new Set<string>() };

  assert.deepEqual(visibleCartBannerMessages([error], 100, dismissal), []);
  assert.deepEqual(visibleCartBannerMessages([error], 101, dismissal), [error]);
});
