// Tests for `lib/recently-viewed.ts`, the logic of the `api.recently-viewed.ts` loader. The query
// runner is a stub, so no network is used.
import assert from "node:assert/strict";
import test from "node:test";

import "./helpers/app-modules.ts";

const { loadRecentlyViewed, parseRecentlyViewedHandles, RECENTLY_VIEWED_MAX_HANDLES } =
  await import("../app/lib/recently-viewed.ts");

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
      `lead,,lead harness,lead/../x,<b>,lead?x=1,handle:x OR title:y,${"a".repeat(256)}`,
    ),
    ["lead"],
  );
});

test("a supplier's handle with a symbol in it is kept", () => {
  // Regression: only a-z, 0-9 and hyphens passed, so this harness never showed in the row.
  const handle = "oak-forest-plaid-supaw-strong-lite™-dog-harness";
  assert.deepEqual(parseRecentlyViewedHandles(`lead,${handle}`), ["lead", handle]);
});

test("at most eight handles are looked up", () => {
  const handles = Array.from({ length: 12 }, (_, index) => `p${index}`);
  assert.equal(RECENTLY_VIEWED_MAX_HANDLES, 8);
  assert.deepEqual(parseRecentlyViewedHandles(handles.join(",")), handles.slice(0, 8));
});

// A stub Storefront API: each handle in `sold` is a product; anything else no longer exists.
const lookup =
  (sold: readonly string[], seen: string[] = []) =>
  async ({ handle }: { handle: string }) => {
    seen.push(handle);
    return { data: { product: sold.includes(handle) ? product(handle) : null } };
  };

test("no handles: no query", async () => {
  const seen: string[] = [];
  assert.deepEqual(await loadRecentlyViewed([], lookup([], seen)), []);
  assert.deepEqual(seen, []);
});

test("each handle is looked up exactly, and cards come back in the order viewed", async () => {
  // Regression: one products(query: "handle:a OR handle:b") search found the wrong products.
  const seen: string[] = [];
  const products = await loadRecentlyViewed(
    ["lead", "gone", "bowl", "lead"],
    lookup(["bowl", "lead"], seen),
  );

  assert.deepEqual(products, [product("lead"), product("bowl")]);
  // One lookup per handle, each once: a repeated handle isn't looked up or shown twice.
  assert.deepEqual(seen, ["lead", "gone", "bowl"]);
});

test("a lookup that throws is skipped; if all throw, the list is empty, not a failed request", async (t) => {
  // Regression: the loader used to let this throw, and the fetcher took the product page down.
  const log = t.mock.method(console, "error", () => {});

  const none = await loadRecentlyViewed(["lead", "bowl"], async () => {
    throw new Error("SFAPI responded with 502");
  });
  const some = await loadRecentlyViewed(["lead", "bowl"], async ({ handle }) => {
    if (handle === "lead") throw new Error("Timeout");
    return { data: { product: product(handle) } };
  });

  assert.deepEqual(none, []);
  assert.deepEqual(some, [product("bowl")]);
  const messages = log.mock.calls.map((call) => String(call.arguments[0]));
  // The same failure on every lookup is logged once per request.
  assert.deepEqual(messages, [
    "Recently viewed query failed: SFAPI responded with 502",
    "Recently viewed query failed: Timeout",
  ]);
  // Which products this shopper viewed is never logged.
  for (const message of messages) assert.doesNotMatch(message, /lead|bowl/);
});

test("a thrown value that isn't an Error is logged without its contents", async (t) => {
  const log = t.mock.method(console, "error", () => {});

  const products = await loadRecentlyViewed(["lead"], () => Promise.reject("handle:lead"));

  assert.deepEqual(products, []);
  assert.doesNotMatch(String(log.mock.calls[0]?.arguments[0]), /lead/);
});

test("GraphQL errors are logged; a product that still came back is shown", async (t) => {
  const log = t.mock.method(console, "error", () => {});

  const products = await loadRecentlyViewed(["lead", "bowl"], async ({ handle }) =>
    handle === "lead"
      ? { data: null, errors: [{ message: "Throttled" }] }
      : { data: { product: product(handle) }, errors: [{ message: "Field failed" }] },
  );

  assert.deepEqual(products, [product("bowl")]);
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments[0]),
    ["Recently viewed query failed: Throttled; Field failed"],
  );
});
