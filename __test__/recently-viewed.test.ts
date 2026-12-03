// Tests for `lib/recently-viewed.ts`, the logic of the `api.recently-viewed.ts` loader. The query
// runner is a stub, so no network is used.
import assert from "node:assert/strict";
import test from "node:test";

import {
  loadRecentlyViewed,
  parseRecentlyViewedHandles,
  RECENTLY_VIEWED_MAX_HANDLES,
} from "../app/lib/recently-viewed.ts";

type Product = { handle: string; title: string };

const product = (handle: string): Product => ({ handle, title: handle.toUpperCase() });

test("handles are trimmed, lower-cased and kept in order", () => {
  assert.deepEqual(parseRecentlyViewedHandles(" Lead , harness,bowl "), [
    "lead",
    "harness",
    "bowl",
  ]);
});

test("anything that isn't a product handle is dropped", () => {
  assert.deepEqual(parseRecentlyViewedHandles(null), []);
  assert.deepEqual(parseRecentlyViewedHandles(""), []);
  assert.deepEqual(
    parseRecentlyViewedHandles(
      `lead,,-lead,lead harness,lead/../x,lead:1,handle:x OR title:y,${"a".repeat(256)}`,
    ),
    ["lead"],
  );
});

test("at most eight handles are looked up", () => {
  const handles = Array.from({ length: 12 }, (_, index) => `p${index}`);
  assert.equal(RECENTLY_VIEWED_MAX_HANDLES, 8);
  assert.deepEqual(parseRecentlyViewedHandles(handles.join(",")), handles.slice(0, 8));
});

test("no handles: no query", async () => {
  let calls = 0;
  const products = await loadRecentlyViewed([], async () => {
    calls += 1;
    return { data: { products: { nodes: [] } } };
  });
  assert.deepEqual(products, []);
  assert.equal(calls, 0);
});

test("cards come back in the order viewed, skipping products no longer sold", async () => {
  const variables: unknown[] = [];
  const products = await loadRecentlyViewed(["lead", "gone", "bowl"], async (vars) => {
    variables.push(vars);
    return { data: { products: { nodes: [product("bowl"), product("lead")] } } };
  });

  assert.deepEqual(products, [product("lead"), product("bowl")]);
  assert.deepEqual(variables, [{ first: 3, query: "handle:lead OR handle:gone OR handle:bowl" }]);
});

test("a query that throws gives an empty list instead of failing the request", async (t) => {
  // Regression: the loader used to let this throw, and the fetcher took the product page down.
  const log = t.mock.method(console, "error", () => {});

  const products = await loadRecentlyViewed(["lead", "bowl"], async () => {
    throw new Error("SFAPI responded with 502");
  });

  assert.deepEqual(products, []);
  assert.equal(log.mock.callCount(), 1);
  const message = String(log.mock.calls[0]?.arguments[0]);
  assert.match(message, /SFAPI responded with 502/);
  // Which products this shopper viewed is never logged.
  assert.doesNotMatch(message, /lead|bowl/);
});

test("a thrown value that isn't an Error is logged without its contents", async (t) => {
  const log = t.mock.method(console, "error", () => {});

  const products = await loadRecentlyViewed(["lead"], () => Promise.reject("handle:lead"));

  assert.deepEqual(products, []);
  assert.doesNotMatch(String(log.mock.calls[0]?.arguments[0]), /lead/);
});

test("GraphQL errors are logged; partial data is still used", async (t) => {
  const log = t.mock.method(console, "error", () => {});

  const none = await loadRecentlyViewed(["lead"], async () => ({
    data: null,
    errors: [{ message: "Throttled" }],
  }));
  const partial = await loadRecentlyViewed(["lead", "bowl"], async () => ({
    data: { products: { nodes: [product("bowl")] } },
    errors: [{ message: "Field failed" }],
  }));

  assert.deepEqual(none, []);
  assert.deepEqual(partial, [product("bowl")]);
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments[0]),
    ["Recently viewed query failed: Throttled", "Recently viewed query failed: Field failed"],
  );
});
