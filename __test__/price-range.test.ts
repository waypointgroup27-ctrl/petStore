import assert from "node:assert/strict";
import test from "node:test";

import {
  handleAmounts,
  handlePositions,
  moveHandle,
  priceScale,
  samePrices,
  settleDraft,
  settlePriceParams,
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

const SCALE = { ceiling: 183, topMin: 182, bottomMax: 5 };

test("the slider keeps the whole price range while a price is picked", () => {
  const picked = priceFilter('{"price":{"min":20.00,"max":50.00}}');
  const full = priceFilter('{"price":{"min":0,"max":182.89}}');
  const filters = withFullPriceRange([STOCK, picked], [STOCK, full]);
  assert.deepEqual(filters[0], STOCK);
  assert.equal(filters[1] && priceScale(filters[1])?.ceiling, 183);
});

test("the cheapest product's price is the bottom of the range: Shopify's filter always says £0", () => {
  const full = priceFilter('{"price":{"min":0,"max":182.89}}');
  const [filter] = withFullPriceRange([full], [full], "4.49");
  assert.deepEqual(filter && priceScale(filter), { ceiling: 183, topMin: 182, bottomMax: 5 });
});

test("the whole range is asked for on every page but Load more, keeping the other filters", () => {
  const stock = { available: true };
  assert.deepEqual(unpricedVariables([], false), {
    withPriceRange: true,
    filtersButPrice: undefined,
  });
  assert.deepEqual(unpricedVariables([stock, { price: { max: 50 } }], false), {
    withPriceRange: true,
    filtersButPrice: [stock],
  });
  assert.equal(unpricedVariables([{ price: { max: 50 } }], true).withPriceRange, false);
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
    // £0 isn't a price anything has, so "up to £0" is never offered.
    bottomMax: 1,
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
  assert.deepEqual(handlePositions({ min: "x", max: "y" }, 183), { low: 0, high: 183 });
});

test("a minimum above the maximum is the range between them, for the handles and the boxes", () => {
  const crossed = { min: "80", max: "20" };
  assert.deepEqual(settleDraft(crossed), { min: "20", max: "80" });
  assert.deepEqual(handlePositions(crossed, 183), { low: 20, high: 80 });
  // Moving a handle starts from what the handles show.
  assert.deepEqual(moveHandle(crossed, "min", 21, SCALE), { min: "21", max: "80" });
});

test("what's typed is kept as it is unless it's crossed or negative", () => {
  for (const draft of [
    { min: "", max: "" },
    { min: "20.50", max: "30." },
    { min: "20", max: "" },
    { min: "", max: "0" },
    { min: "30", max: "30.00" },
  ]) {
    assert.deepEqual(settleDraft(draft), draft);
  }
  assert.deepEqual(settleDraft({ min: "-5", max: "20" }), { min: "", max: "20" });
  assert.deepEqual(settleDraft({ min: "80", max: "-1" }), { min: "80", max: "" });
});

test("the same amount written another way is the same price; no limit isn't £0", () => {
  assert.equal(samePrices({ min: "50.", max: "80.00" }, { min: "50", max: "80" }), true);
  assert.equal(samePrices({ min: "", max: "" }, { min: "0", max: "" }), false);
  assert.equal(samePrices({ min: "5", max: "" }, { min: "50", max: "" }), false);
});

test("a price typed beyond the track is said as it is, not as the end of the track", () => {
  assert.deepEqual(handleAmounts({ min: "500", max: "" }, 153), { low: 500, high: 500 });
  assert.deepEqual(handleAmounts({ min: "", max: "900" }, 153), { low: 0, high: 900 });
  assert.deepEqual(handlePositions({ min: "500", max: "" }, 153), { low: 153, high: 153 });
});

test("a crossed or negative price in a shared link is settled, and the rest of it is kept", () => {
  const settle = (search: string) => settlePriceParams(new URLSearchParams(search))?.toString();
  assert.equal(
    settle("q=bed&filter.v.price.gte=80&filter.v.price.lte=20&sort_by=price-ascending"),
    "q=bed&filter.v.price.gte=20&filter.v.price.lte=80&sort_by=price-ascending",
  );
  assert.equal(settle("filter.v.price.gte=-5&filter.v.price.lte=20"), "filter.v.price.lte=20");
  assert.equal(settle("filter.v.price.gte=-5"), "");
  // Settled already, so there's nothing to redirect to, or it would go round in circles.
  for (const search of [
    "",
    "q=bed",
    "filter.v.price.gte=20&filter.v.price.lte=80",
    "filter.v.price.gte=20&filter.v.price.lte=20",
    "filter.v.price.gte=500",
    "filter.v.price.gte=",
    "filter.v.price.gte=cheap&filter.v.price.lte=80",
  ]) {
    assert.equal(settle(search), undefined, search);
  }
});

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

test("the maximum stops at the cheapest price, so Home on it still finds a product", () => {
  assert.deepEqual(moveHandle({ min: "", max: "" }, "max", 0, SCALE), { min: "", max: "5" });
  assert.deepEqual(moveHandle({ min: "", max: "5" }, "max", 4, SCALE), { min: "", max: "5" });
});

test("a price typed beyond the useful range never makes a handle go the wrong way", () => {
  // Left from "up to £2", with nothing under £5, stays put rather than jumping up to £5.
  assert.deepEqual(moveHandle({ min: "", max: "2" }, "max", 1, SCALE), { min: "", max: "2" });
  assert.deepEqual(moveHandle({ min: "", max: "2" }, "max", 3, SCALE), { min: "", max: "3" });
  assert.deepEqual(moveHandle({ min: "182.5", max: "" }, "min", 183, SCALE), {
    min: "182.5",
    max: "",
  });
  assert.deepEqual(moveHandle({ min: "500", max: "" }, "min", 182, SCALE), { min: "182", max: "" });
});

test("from a price with pence, one step goes to the next whole pound", () => {
  // The input holds 21 for £20.50, and 20 for £20.30.
  const from = (min: string) => ({ min, max: "" });
  assert.deepEqual(moveHandle(from("20.50"), "min", 22, SCALE), from("21"));
  assert.deepEqual(moveHandle(from("20.50"), "min", 20, SCALE), from("20"));
  assert.deepEqual(moveHandle(from("20.30"), "min", 21, SCALE), from("21"));
  assert.deepEqual(moveHandle(from("20.30"), "min", 19, SCALE), from("20"));
  assert.deepEqual(moveHandle(from("20"), "min", 21, SCALE), from("21"));
  // A drag or Page Up goes where it says.
  assert.deepEqual(moveHandle(from("20.50"), "min", 39, SCALE), from("39"));
  assert.deepEqual(moveHandle({ min: "", max: "50.5" }, "max", 50, SCALE), { min: "", max: "50" });
});
