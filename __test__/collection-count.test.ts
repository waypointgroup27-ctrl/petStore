import assert from "node:assert/strict";
import test from "node:test";

import {
  COLLECTION_PRODUCT_COUNT_LIMIT,
  countProbedProducts,
  formatProductCount,
  shortProductCount,
} from "../app/lib/collection-count.ts";

test("the short count keeps its plus past the limit", () => {
  assert.equal(shortProductCount(9), "9");
  assert.equal(shortProductCount(COLLECTION_PRODUCT_COUNT_LIMIT), "100");
  assert.equal(shortProductCount(COLLECTION_PRODUCT_COUNT_LIMIT + 1), "100+");
});

function probe(count: number, hasNextPage = false) {
  return {
    nodes: Array.from({ length: count }, (_, index) => ({ id: `gid://shopify/Product/${index}` })),
    pageInfo: { hasNextPage },
  };
}

test("counts every product in a collection within the limit", () => {
  assert.equal(countProbedProducts(probe(0)), 0);
  assert.equal(countProbedProducts(probe(9)), 9);
  assert.equal(countProbedProducts(probe(COLLECTION_PRODUCT_COUNT_LIMIT)), 100);
});

test("a collection past the limit counts as more than the limit", () => {
  const count = countProbedProducts(probe(COLLECTION_PRODUCT_COUNT_LIMIT, true));
  assert.equal(count, COLLECTION_PRODUCT_COUNT_LIMIT + 1);
  assert.equal(formatProductCount(count), "100+ products");
});

test("formats counts in words", () => {
  assert.equal(formatProductCount(0), "0 products");
  assert.equal(formatProductCount(1), "1 product");
  assert.equal(formatProductCount(16), "16 products");
  assert.equal(formatProductCount(COLLECTION_PRODUCT_COUNT_LIMIT), "100 products");
});
