// Tests for the homepage's loader (`routes/home.tsx`): what it does when Shopify has no content
// for it, and when the query fails.
import assert from "node:assert/strict";
import test from "node:test";

import { RouterContextProvider } from "react-router";

import type { RequestStorefrontClient } from "../app/lib/storefront.ts";
import "./helpers/app-modules.ts";

const { loader } = await import("../app/routes/home.tsx");
const { storefrontClientContext } = await import("../app/lib/storefront.ts");

type LoaderArgs = Parameters<typeof loader>[0];

function load(result: unknown) {
  const context = new RouterContextProvider();
  // The loader only calls `graphql`, and only with the homepage's query.
  context.set(storefrontClientContext, {
    graphql: async () => result,
  } as unknown as RequestStorefrontClient);
  return loader({ context } as unknown as LoaderArgs);
}

test("no homepage entry in admin: the fallback headline, not an error", async () => {
  const page = await load({ data: { home: null }, headers: new Headers() });
  assert.equal(page.hero.heading, "A better everyday for pets.");
  assert.equal(page.trending, null);
});

test("a failed query is a 503, so an outage doesn't look like an empty shop", async (t) => {
  // Regression: the homepage answered 200 with the fallback headline and no products.
  const log = t.mock.method(console, "error", () => {});
  const errors = [{ message: "Throttled" }];
  for (const data of [null, { home: null }]) {
    await assert.rejects(
      load({ data, errors, headers: new Headers() }),
      (thrown) => thrown instanceof Response && thrown.status === 503,
    );
  }
  assert.equal(log.mock.calls[0]?.arguments[0], "Homepage query failed: Throttled");
});
