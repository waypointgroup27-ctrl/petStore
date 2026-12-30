// Tests for `lib/listing-filters.ts`: the "On sale" filter, its counts, and the filters' order.
import assert from "node:assert/strict";
import test from "node:test";

import { parseCollectionParams } from "@shopify/hydrogen";

import type { BrowseFilter } from "../app/components/CollectionBrowse.tsx";
import type { SaleFacts } from "../app/lib/listing-filters.ts";
import "./helpers/app-modules.ts";

const { isOnSale, listingFilters, splitSaleFilter } = await import("../app/lib/listing-filters.ts");

const money = (amount: number) => ({ amount: String(amount), currencyCode: "GBP" });

/** A product at `prices`, one variant each; those in `soldOut` can't be bought. */
function product(
  prices: number[],
  was: number,
  { type, size, brand }: { type?: string[]; size?: string[]; brand?: string } = {},
  soldOut: number[] = [],
): SaleFacts {
  return {
    variants: {
      nodes: prices.map((price) => ({
        availableForSale: !soldOut.includes(price),
        price: { amount: String(price) },
      })),
    },
    priceRange: { minVariantPrice: money(Math.min(...prices)) },
    compareAtPriceRange: { minVariantPrice: money(was) },
    type: type ? { value: JSON.stringify(type) } : null,
    size: size ? { value: JSON.stringify(size) } : null,
    brand: brand ? { value: brand } : null,
  };
}

const PRODUCTS = [
  product([20, 40], 30, { type: ["Beds"], size: ["Small", "Large"], brand: "Ralph & Co" }, [40]),
  product([15], 25, { type: ["Leads", "Collars"], size: ["Small"] }),
  product([90], 0, { type: ["Coats"], size: ["Medium"] }),
];

function facet(key: string, labels: string[]): BrowseFilter {
  return {
    id: `filter.p.m.custom.${key}`,
    label: key,
    type: "LIST",
    values: labels.map((label) => ({
      id: `${key}.${label}`,
      label,
      count: 9,
      input: JSON.stringify({ productMetafield: { namespace: "custom", key, value: label } }),
    })),
  };
}

const STOCK: BrowseFilter = {
  id: "filter.v.availability",
  label: "Availability",
  type: "LIST",
  values: [true, false].map((available) => ({
    id: String(available),
    label: available ? "In stock" : "Out of stock",
    count: 9,
    input: JSON.stringify({ available }),
  })),
};
const PRICE: BrowseFilter = {
  id: "filter.v.price",
  label: "Price",
  type: "PRICE_RANGE",
  values: [{ id: "p", label: "Price", count: 0, input: '{"price":{"min":0,"max":90}}' }],
};
const FILTERS = [
  STOCK,
  PRICE,
  facet("pet", ["Dogs", "Cats"]),
  facet("type", ["Beds", "Coats", "Collars", "Leads"]),
  facet("size", ["Large", "Medium", "Small"]),
  facet("brand", ["Ralph & Co"]),
];

/** The filters a page with this query shows, as "label (count)" by filter. */
function shown(query: string, handle = "all") {
  const { filters } = parseCollectionParams(new URLSearchParams(query));
  const { active, onSale } = splitSaleFilter(filters);
  const result = listingFilters({ filters: FILTERS, products: PRODUCTS, active, onSale, handle });
  return Object.fromEntries(
    result.map(({ id, values }) => [
      id.split(".").at(-1),
      id === "filter.v.price"
        ? values.map(({ input }) => input)
        : values.map(({ label, count }) => `${label} (${count})`),
    ]),
  );
}

const SALE = "filter.p.m.custom.on_sale=true";

test("a product is on sale when its card shows a crossed-out price", () => {
  assert.deepEqual(PRODUCTS.map(isOnSale), [true, true, false]);
});

test("On sale comes first with its count, and Shopify's counts stay when it isn't ticked", () => {
  const all = shown("");
  assert.equal(Object.keys(all)[0], "on-sale");
  assert.deepEqual(all["on-sale"], ["On sale (2)"]);
  assert.deepEqual(all.brand, ["Ralph & Co (9)"]);
  assert.deepEqual(shown("filter.p.m.custom.type=Beds")["on-sale"], ["On sale (1)"]);
});

test("On sale isn't offered when nothing is, unless it's ticked, nor on a sale page", () => {
  const coats = "filter.p.m.custom.type=Coats";
  assert.equal("on-sale" in shown(coats), false);
  assert.deepEqual(shown(`${coats}&${SALE}`)["on-sale"], ["On sale (0)"]);
  assert.equal("on-sale" in shown("", "dog-sale"), false);
});

test("with On sale ticked, values count sale products and empty ones go", () => {
  const sale = shown(SALE);
  assert.deepEqual(sale.type, ["Beds (1)", "Collars (1)", "Leads (1)"]);
  assert.deepEqual(sale.size, ["Small (2)", "Large (1)"]);
  // One size of the bed is sold out: Shopify lists it under both.
  assert.deepEqual(sale.availability, ["In stock (2)", "Out of stock (1)"]);
  assert.deepEqual(sale.price, ['{"price":{"min":15,"max":40}}']);
  assert.equal("pet" in sale, false);
});

test("a filter's own ticks widen it, and other filters narrow it", () => {
  const beds = shown(`${SALE}&filter.p.m.custom.type=Beds`);
  assert.deepEqual(beds.type, ["Beds (1)", "Collars (1)", "Leads (1)"]);
  assert.deepEqual(beds.size, ["Small (1)", "Large (1)"]);
  assert.deepEqual(shown(`${SALE}&filter.p.m.custom.type=Beds&filter.p.m.custom.type=Leads`).size, [
    "Small (2)",
    "Large (1)",
  ]);
  // No variant costs £25 to £35, though the bed runs from £20 to £40.
  assert.deepEqual(shown(`${SALE}&filter.v.price.gte=25&filter.v.price.lte=35`)["on-sale"], [
    "On sale (0)",
  ]);
});

test("one variant has to fit stock and price both, as in Shopify's own list", () => {
  // The bed's £20 size is in stock and its £40 one is sold out.
  const dear = shown(`${SALE}&filter.v.price.gte=30&filter.v.price.lte=50`);
  assert.deepEqual(dear.availability, ["Out of stock (1)"]);
  assert.deepEqual(shown(`${SALE}&filter.v.availability=1`).price, [
    '{"price":{"min":15,"max":20}}',
  ]);
});

test("only on_sale=true is the sale filter", () => {
  const { filters } = parseCollectionParams(new URLSearchParams("filter.p.m.custom.on_sale=false"));
  assert.equal(splitSaleFilter(filters).onSale, false);
});

test("a ticked value with nothing on sale stays, so it can be unticked", () => {
  assert.ok(shown(`${SALE}&filter.p.m.custom.type=Coats`).type?.includes("Coats (0)"));
});

test("sizes run from small to large, and Pet is left out where every product is for one", () => {
  assert.deepEqual(shown("").size, ["Small (9)", "Medium (9)", "Large (9)"]);
  for (const handle of ["dogs", "cats", "dog-beds", "cat-sale"]) {
    assert.equal("pet" in shown("", handle), false, handle);
  }
  assert.ok("pet" in shown("", "home-beds"));
});

test("filters that can't be counted here are left to Shopify", () => {
  const { filters } = parseCollectionParams(
    new URLSearchParams(`${SALE}&filter.p.tag=new&filter.p.m.custom.type=Beds`),
  );
  const split = splitSaleFilter(filters);
  assert.deepEqual(split.saleFilters, [{ tag: "new" }]);
  assert.equal(split.filters?.length, 2);
});
