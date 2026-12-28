import assert from "node:assert/strict";
import test from "node:test";

import {
  handlePositions,
  moveHandle,
  priceScale,
  unpricedVariables,
  withFullPriceRange,
} from "../app/lib/price-range.ts";

function priceFilter(input: string | null) {
  return {
    id: "filter.v.price",
    label: "Price",
    type: "PRICE_RANGE",
    values: [{ id: "filter.v.price", label: "Price", count: 0, input: input ?? "" }],
  };
}

const STOCK = {
  id: "filter.v.availability",
  label: "Availability",
  type: "LIST",
  values: [{ id: "in", label: "In stock", count: 3, input: '{"available":true}' }],
};

test("the slider keeps the whole price range while a price is picked", () => {
  const picked = priceFilter('{"price":{"min":20.00,"max":50.00}}');
  const full = priceFilter('{"price":{"min":0,"max":182.89}}');
  const filters = withFullPriceRange([STOCK, picked], [STOCK, full]);
  assert.deepEqual(filters[0], STOCK);
  assert.equal(filters[1] && priceScale(filters[1])?.ceiling, 183);
});

test("the whole range is asked for only when a price is picked, keeping the other filters", () => {
  const stock = { available: true };
  assert.deepEqual(unpricedVariables([]), { priced: false, filtersButPrice: undefined });
  assert.deepEqual(unpricedVariables([stock]), { priced: false, filtersButPrice: [stock] });
  assert.deepEqual(unpricedVariables([stock, { price: { max: 50 } }]), {
    priced: true,
    filtersButPrice: [stock],
  });
  assert.equal(unpricedVariables([{ price: { max: 50 } }], "cursor").priced, false);
});

test("without an unpriced listing, the filters are left as they are", () => {
  const picked = priceFilter('{"price":{"min":0,"max":50}}');
  assert.deepEqual(withFullPriceRange([picked], null), [picked]);
  assert.deepEqual(withFullPriceRange([picked], [STOCK]), [picked]);
});

test("the ceiling rounds up, and is null when there's nothing to slide along", () => {
  assert.deepEqual(priceScale(priceFilter('{"price":{"min":0,"max":42.01}}')), {
    ceiling: 43,
    topMin: 42,
  });
  for (const input of [
    null,
    "not json",
    "null",
    '{"available":true}',
    '{"price":null}',
    '{"price":{"min":0}}',
    '{"price":{"max":"50"}}',
    '{"price":{"min":0,"max":0}}',
  ]) {
    assert.equal(priceScale(priceFilter(input)), null, String(input));
  }
  assert.equal(priceScale({ values: [] }), null);
});

test("handles sit at the ends when the boxes are empty, and inside the track otherwise", () => {
  assert.deepEqual(handlePositions({ min: "", max: "" }, 183), { low: 0, high: 183 });
  assert.deepEqual(handlePositions({ min: "20", max: "50.5" }, 183), { low: 20, high: 50.5 });
  assert.deepEqual(handlePositions({ min: "-5", max: "900" }, 183), { low: 0, high: 183 });
  assert.deepEqual(handlePositions({ min: "80", max: "20" }, 183), { low: 80, high: 80 });
  assert.deepEqual(handlePositions({ min: "x", max: "y" }, 183), { low: 0, high: 183 });
});

const SCALE = { ceiling: 183, topMin: 182 };

test("a handle fills its own box, and stops at the other handle", () => {
  const draft = { min: "20", max: "50" };
  assert.deepEqual(moveHandle(draft, "min", 30, SCALE), { min: "30", max: "50" });
  assert.deepEqual(moveHandle(draft, "max", 60, SCALE), { min: "20", max: "60" });
  assert.deepEqual(moveHandle(draft, "min", 70, SCALE), { min: "50", max: "50" });
  assert.deepEqual(moveHandle(draft, "max", 5, SCALE), { min: "20", max: "20" });
});

test("a handle at its own end of the track means no limit", () => {
  const draft = { min: "20", max: "50" };
  assert.deepEqual(moveHandle(draft, "min", 0, SCALE), { min: "", max: "50" });
  assert.deepEqual(moveHandle(draft, "max", 183, SCALE), { min: "20", max: "" });
});

test("the minimum stops at the dearest price, so the top of the track still finds a product", () => {
  assert.deepEqual(moveHandle({ min: "20", max: "" }, "min", 183, SCALE), { min: "182", max: "" });
});
