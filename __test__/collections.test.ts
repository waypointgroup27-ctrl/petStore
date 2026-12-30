// Tests for `lib/collections.ts`, the loader behind /collections.
import assert from "node:assert/strict";
import test from "node:test";

import type { StorefrontApi, StorefrontGraphqlResult } from "@shopify/hydrogen";

import type { CachedStorefrontClient } from "../app/lib/storefront.ts";
import "./helpers/app-modules.ts";

const { COLLECTIONS_PER_REQUEST, COLLECTIONS_QUERY, loadCollectionsPage } =
  await import("../app/lib/collections.ts");
const { CATALOGUE_CACHE } = await import("../app/lib/storefront-cache.ts");

type Result = StorefrontGraphqlResult<typeof COLLECTIONS_QUERY>;
type Connection = StorefrontApi.ResultOf<typeof COLLECTIONS_QUERY>["collections"];

const collection = (handle: string, products: number): Connection["nodes"][number] => ({
  handle,
  title: handle,
  image: null,
  products: { nodes: [] },
  productCountProbe: {
    nodes: Array.from({ length: products }, (_, index) => ({ id: String(index) })),
    pageInfo: { hasNextPage: false },
  },
});

const page = (nodes: Connection["nodes"], endCursor: string | null = null): Result => ({
  data: { collections: { nodes, pageInfo: { hasNextPage: endCursor !== null, endCursor } } },
  headers: new Headers(),
});

/** A client that answers each request with the next result, and records what it was asked. */
function fakeClient(results: Result[]) {
  const calls: { variables: { after?: string | null; first: number }; cache: unknown }[] = [];
  const graphql = async (query: unknown, options: (typeof calls)[number]) => {
    assert.equal(query, COLLECTIONS_QUERY);
    calls.push(options);
    const result = results[calls.length - 1];
    assert.ok(result, "asked for more pages than there are");
    return result;
  };
  // The real `graphql` is generic over the document it's given; this fake answers one.
  return { client: { graphql: graphql as CachedStorefrontClient["graphql"] }, calls };
}

const request = new Request("https://shop.example/collections");

test("shows each collection's count, and leaves out empty ones and Shopify's own", async () => {
  const { client, calls } = fakeClient([
    page([
      collection("frontpage", 4),
      collection("dogs", 23),
      collection("dog-toys-enrichment", 0),
      collection("cats", 1),
    ]),
  ]);

  const { collections, origin } = await loadCollectionsPage({ storefrontClient: client, request });

  assert.deepEqual(
    collections.map(({ handle, productCount }) => [handle, productCount]),
    [
      ["dogs", 23],
      ["cats", 1],
    ],
  );
  // The product ids stay on the server.
  assert.ok(collections.every((item) => !("productCountProbe" in item)));
  assert.equal(origin, "https://shop.example");
  assert.equal(calls[0]?.cache, CATALOGUE_CACHE);
});

test("keeps asking until it has every collection", async () => {
  // Regression: only the first 12 of the shop's 28 collections were ever shown.
  const { client, calls } = fakeClient([
    page([collection("dogs", 2)], "cursor-1"),
    page([collection("cats", 2)], "cursor-2"),
    page([collection("home-living", 2)]),
  ]);

  const { collections } = await loadCollectionsPage({ storefrontClient: client, request });

  assert.deepEqual(
    collections.map(({ handle }) => handle),
    ["dogs", "cats", "home-living"],
  );
  assert.deepEqual(
    calls.map(({ variables }) => variables.after),
    [null, "cursor-1", "cursor-2"],
  );
  assert.ok(calls.every(({ variables }) => variables.first === COLLECTIONS_PER_REQUEST));
});

test("a cursor that never ends can't loop for ever", async () => {
  const { client, calls } = fakeClient(
    Array.from({ length: 20 }, () => page([collection("dogs", 1)], "again")),
  );
  await loadCollectionsPage({ storefrontClient: client, request });
  assert.equal(calls.length, 5);
});

test("a failed query, on any page, is a 503 rather than an empty or shortened list", async (t) => {
  // Regression: an outage showed "No collections found" and answered 200.
  t.mock.method(console, "error", () => {});
  const failed: Result = {
    data: null,
    errors: [{ message: "Throttled" }],
    headers: new Headers(),
  };

  for (const results of [[failed], [page([collection("dogs", 1)], "cursor-1"), failed]]) {
    const { client } = fakeClient(results);
    await assert.rejects(
      loadCollectionsPage({ storefrontClient: client, request }),
      (thrown) => thrown instanceof Response && thrown.status === 503,
    );
  }
});
