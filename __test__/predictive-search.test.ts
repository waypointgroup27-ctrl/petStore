import assert from "node:assert/strict";
import test from "node:test";

import { collectionHasProducts, describeSuggestions } from "../app/lib/predictive-search.ts";

function resultWith(count: number, term = "shirt") {
  return { term, items: { products: Array.from({ length: count }, () => ({})) } };
}

test("announces nothing until a result has settled", () => {
  assert.equal(describeSuggestions({ status: "idle", result: resultWith(0, "") }), "");
  assert.equal(describeSuggestions({ status: "loading", result: resultWith(0, "") }), "");
  assert.equal(describeSuggestions({ status: "loading", result: resultWith(3) }), "");
  assert.equal(describeSuggestions({ status: "error", result: resultWith(3) }), "");
});

test("announces the settled count with the term that produced it", () => {
  assert.equal(
    describeSuggestions({ status: "success", result: resultWith(0, "zzz") }),
    "No suggestions for “zzz”",
  );
  assert.equal(
    describeSuggestions({ status: "success", result: resultWith(1) }),
    "1 suggestion for “shirt”",
  );
  assert.equal(
    describeSuggestions({ status: "success", result: resultWith(4) }),
    "4 suggestions for “shirt”",
  );
});

test("counts search suggestions and collections with the products", () => {
  const result = {
    term: "cat",
    items: { queries: [{}, {}], collections: [{}], products: [{}, {}, {}, {}] },
  };
  assert.equal(describeSuggestions({ status: "success", result }), "7 suggestions for “cat”");
});

test("a collection counts as stocked only when its first product came back", () => {
  assert.equal(collectionHasProducts({ firstProduct: { nodes: [{ id: "1" }] } }), true);
  assert.equal(collectionHasProducts({ firstProduct: { nodes: [] } }), false);
  assert.equal(collectionHasProducts({ firstProduct: null }), false);
  assert.equal(collectionHasProducts({ title: "Cats" }), false);
});
