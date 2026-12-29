// Tests for `lib/quantity.ts`: what the product page's and the cart's quantity boxes count as.
import assert from "node:assert/strict";
import test from "node:test";

import {
  clampQuantity,
  isQuantityText,
  MAX_QUANTITY,
  MIN_QUANTITY,
  quantityFromText,
} from "../app/lib/quantity.ts";

test("a whole number in range is used as typed", () => {
  assert.equal(quantityFromText("5"), 5);
  assert.equal(quantityFromText("1"), 1);
  assert.equal(quantityFromText("99"), 99);
  assert.equal(quantityFromText("05"), 5);
});

test("an empty or unreadable box counts as one", () => {
  for (const text of ["", " ", "abc", "-", "1e"]) {
    assert.equal(quantityFromText(text), MIN_QUANTITY, JSON.stringify(text));
  }
});

test("a number the page can't add becomes the nearest one it can", () => {
  assert.equal(quantityFromText("0"), 1);
  assert.equal(quantityFromText("-3"), 1);
  assert.equal(quantityFromText("100"), MAX_QUANTITY);
  assert.equal(quantityFromText("1e999"), MAX_QUANTITY);
  assert.equal(quantityFromText("2.7"), 2);
});

test("the stepper stops at both ends", () => {
  assert.equal(clampQuantity(MIN_QUANTITY - 1), MIN_QUANTITY);
  assert.equal(clampQuantity(MAX_QUANTITY + 1), MAX_QUANTITY);
  assert.equal(clampQuantity(12), 12);
});

test("a cart line only takes digits, and an empty box isn't a request to remove it", () => {
  for (const text of ["0", "1", "12", "007"]) assert.equal(isQuantityText(text), true, text);
  for (const text of ["", " ", "abc", "2.5", "-1", "1e3"]) {
    assert.equal(isQuantityText(text), false, JSON.stringify(text));
  }
});
