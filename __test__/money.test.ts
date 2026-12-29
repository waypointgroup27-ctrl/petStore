// Prices as shoppers see them, and the "Save x%" on a sale (`lib/money.ts`).
import assert from "node:assert/strict";
import test from "node:test";

import { compareMoney, formatPrice, salePercent } from "../app/lib/money.ts";

const gbp = (amount: string) => ({ amount, currencyCode: "GBP" }) as const;

test("formats a price in pounds, with thousands and both decimals", () => {
  assert.equal(formatPrice(gbp("52.99")), "£52.99");
  assert.equal(formatPrice(gbp("5.0")), "£5.00");
  assert.equal(formatPrice(gbp("1234.5")), "£1,234.50");
  assert.equal(formatPrice(gbp("0.0")), "£0.00");
});

test("compares amounts as numbers, not as text", () => {
  assert.ok(compareMoney(gbp("100.0"), gbp("9.99")) > 0);
  assert.ok(compareMoney(gbp("9.99"), gbp("100.0")) < 0);
  assert.equal(compareMoney(gbp("10.0"), gbp("10.00")), 0);
});

test("with a price missing, neither is higher, so nothing looks on sale", () => {
  assert.equal(compareMoney(null, gbp("10.0")), 0);
  assert.equal(compareMoney(gbp("10.0"), undefined), 0);
});

test("the saving is a whole percentage of the price before the sale", () => {
  assert.equal(salePercent(gbp("75.0"), gbp("100.0")), 25);
  assert.equal(salePercent(gbp("19.99"), gbp("29.99")), 33);
});

test("there's no saving without a higher price before", () => {
  assert.equal(salePercent(gbp("10.0"), null), null);
  assert.equal(salePercent(gbp("10.0"), gbp("0.0")), null);
  assert.equal(salePercent(gbp("10.0"), gbp("10.0")), null);
  assert.equal(salePercent(gbp("12.0"), gbp("10.0")), null);
  assert.equal(salePercent(gbp("10.0"), gbp("not a price")), null);
});
