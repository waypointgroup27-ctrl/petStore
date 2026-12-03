// Tests for `lib/load-more.ts`: where Load more fetches the next page, how it reads the answer, and
// what it says when that fails.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { ProductCardData } from "../app/components/ProductCard.tsx";

// Resolve the `~/*` tsconfig path alias so the app module can run directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { loadMoreEndpoint, loadMoreFailureMessage, loadMoreSource, readLoadMorePage } =
  await import("../app/lib/load-more.ts");

const money = { amount: "12.5", currencyCode: "GBP" } as const;
const CARD: ProductCardData = {
  handle: "rope-toy",
  title: "Rope Toy",
  productType: "Toy",
  descriptor: null,
  featuredImage: null,
  images: { nodes: [] },
  availableForSale: false,
  variants: { nodes: [] },
  priceRange: { minVariantPrice: money, maxVariantPrice: money },
  compareAtPriceRange: { minVariantPrice: money },
};

test("the endpoint mirrors the listing page's path and query", () => {
  assert.equal(
    loadMoreEndpoint("/collections/dogs", "sort_by=price-ascending&after=abc%3D"),
    "/api/products/collections/dogs?sort_by=price-ascending&after=abc%3D",
  );
  assert.equal(
    loadMoreEndpoint("/search", "q=lead&after=x"),
    "/api/products/search?q=lead&after=x",
  );
  assert.equal(loadMoreEndpoint("/collections/all", ""), "/api/products/collections/all");
});

test("the endpoint serves collections and search, nothing else", () => {
  assert.deepEqual(loadMoreSource("search"), { kind: "search" });
  assert.deepEqual(loadMoreSource("collections/dogs"), { kind: "collection", handle: "dogs" });
  for (const splat of [
    undefined,
    "",
    "collections",
    "collections/",
    "collections/a/b",
    "products/lead",
    "search/x",
  ]) {
    assert.equal(loadMoreSource(splat), null, String(splat));
  }
});

test("a page of products is read back from its JSON", () => {
  const body = JSON.parse(
    JSON.stringify({ products: [CARD], pageInfo: { hasNextPage: true, endCursor: "abc" } }),
  );
  assert.deepEqual(readLoadMorePage(body), {
    products: [CARD],
    pageInfo: { hasNextPage: true, endCursor: "abc" },
  });
  assert.deepEqual(readLoadMorePage({ products: [], pageInfo: { hasNextPage: false } }), {
    products: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  });
});

test("anything else is not a page: the shopper gets the failure message instead", () => {
  const bad: unknown[] = [
    null,
    "Unexpected Server Error",
    { products: [CARD] },
    { products: [CARD], pageInfo: null },
    { products: [CARD], pageInfo: { endCursor: "abc" } },
    { products: [CARD], pageInfo: { hasNextPage: "yes" } },
    { products: [CARD], pageInfo: { hasNextPage: true, endCursor: 7 } },
    { products: [{ handle: "rope-toy" }], pageInfo: { hasNextPage: false } },
  ];
  for (const value of bad) assert.equal(readLoadMorePage(value), null, JSON.stringify(value));
});

test("offline gets its own message; anything else the general one", () => {
  assert.equal(
    loadMoreFailureMessage(false),
    "You're offline. Check your connection, then try again.",
  );
  assert.equal(loadMoreFailureMessage(true), "We couldn't load more products. Please try again.");
});
