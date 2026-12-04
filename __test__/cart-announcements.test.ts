// Tests for lib/cart-announcements.ts and the cart messages in lib/announcements.ts: what a
// screen reader is told once a cart change settles, and when it's told nothing.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, test } from "node:test";

// Resolve the `~/*` tsconfig path alias so the app module can run directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { CART_CHANGE_STALE_MS, cartChangeMessage, recordCartChange, takeCartChange } =
  await import("../app/lib/cart-announcements.ts");
const { addedToCartMessage, cartQuantityMessage, cartSummaryMessage, removedFromCartMessage } =
  await import("../app/lib/announcements.ts");

const total = { amount: "78.00", currencyCode: "GBP" as const };
const LINE = "gid://shopify/CartLine/1";
const at = 1_000_000;

describe("cart change messages", () => {
  const cart = { lines: [{ id: LINE, quantity: 2 }], total, errorsUpdatedAt: 0 };

  test("an add names the line", () => {
    assert.equal(
      cartChangeMessage({ kind: "added", lineName: "Harness, M / Red", at }, cart, at + 500),
      "Harness, M / Red added to your cart.",
    );
  });

  test("a quantity change gives the new quantity and the server's total", () => {
    assert.equal(
      cartChangeMessage({ kind: "updated", lineName: "Harness", lineId: LINE, at }, cart, at + 500),
      "Harness, quantity 2. Estimated total £78.00.",
    );
  });

  test("taking a quantity to 0 reads as a removal", () => {
    const empty = {
      lines: [],
      total: { amount: "0.0", currencyCode: "GBP" as const },
      errorsUpdatedAt: 0,
    };
    assert.equal(
      cartChangeMessage(
        { kind: "updated", lineName: "Harness", lineId: LINE, at },
        empty,
        at + 500,
      ),
      "Harness removed. Your cart is empty.",
    );
  });

  test("a removal says what's left", () => {
    const other = { ...cart, lines: [{ id: "gid://shopify/CartLine/2", quantity: 1 }] };
    assert.equal(
      cartChangeMessage(
        { kind: "removed", lineName: "Harness", lineId: LINE, at },
        other,
        at + 500,
      ),
      "Harness removed. Estimated total £78.00.",
    );
  });

  test("a change that failed or got a warning after it started says nothing; its alert speaks", () => {
    const failed = { ...cart, errorsUpdatedAt: at + 200 };
    assert.equal(
      cartChangeMessage({ kind: "added", lineName: "Harness", at }, failed, at + 500),
      null,
    );
  });

  test("an error in the same millisecond the change started counts as its failure", () => {
    const sameMoment = { ...cart, errorsUpdatedAt: at };
    assert.equal(
      cartChangeMessage({ kind: "added", lineName: "Harness", at }, sameMoment, at + 500),
      null,
    );
  });

  test("an error from before the change doesn't silence it", () => {
    const earlier = { ...cart, errorsUpdatedAt: at - 1 };
    assert.ok(cartChangeMessage({ kind: "added", lineName: "Harness", at }, earlier, at + 500));
  });

  test("a stale change is dropped rather than announced late", () => {
    assert.ok(
      cartChangeMessage(
        { kind: "added", lineName: "Harness", at },
        cart,
        at + CART_CHANGE_STALE_MS,
      ),
      "exactly at the limit it's still announced",
    );
    assert.equal(
      cartChangeMessage(
        { kind: "added", lineName: "Harness", at },
        cart,
        at + CART_CHANGE_STALE_MS + 1,
      ),
      null,
    );
  });
});

describe("recording a cart change", () => {
  test("take returns the latest change once", () => {
    recordCartChange({ kind: "updated", lineName: "First", lineId: LINE }, at);
    recordCartChange({ kind: "removed", lineName: "Second", lineId: LINE }, at + 1);
    assert.deepEqual(takeCartChange(), {
      kind: "removed",
      lineName: "Second",
      lineId: LINE,
      at: at + 1,
    });
    assert.equal(takeCartChange(), null);
  });
});

describe("cart message copy", () => {
  test("messages are full sentences that start with the line's name", () => {
    assert.equal(addedToCartMessage("Bed, Large"), "Bed, Large added to your cart.");
    assert.equal(cartQuantityMessage("Bed", 3, total), "Bed, quantity 3. Estimated total £78.00.");
    assert.equal(removedFromCartMessage("Bed", null), "Bed removed. Your cart is empty.");
  });

  test("the drawer's description counts items and gives the total", () => {
    assert.equal(cartSummaryMessage(0, total), "Your cart is empty.");
    assert.equal(cartSummaryMessage(1, total), "1 item, estimated total £78.00");
    assert.equal(cartSummaryMessage(3, total), "3 items, estimated total £78.00");
  });

  test("a total with no currency yet is left out, never read as 0.00", () => {
    // Hydrogen's optimistic version of a brand-new cart has an empty currency code.
    const unpriced = { amount: "0.0", currencyCode: "" as "GBP" };
    assert.equal(cartSummaryMessage(1, unpriced), "1 item");
  });
});
