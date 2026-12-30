// Tests for `lib/search.ts`, the loader and result count behind /search.
import assert from "node:assert/strict";
import test from "node:test";

import type { StorefrontApi, StorefrontGraphqlResult } from "@shopify/hydrogen";

import type { CachedStorefrontClient } from "../app/lib/storefront.ts";
import "./helpers/app-modules.ts";

const { loadSearchPage, searchCountText, SEARCH_PAGE_SIZE, SEARCH_QUERY } =
  await import("../app/lib/search.ts");
const { CATALOGUE_CACHE } = await import("../app/lib/storefront-cache.ts");

type Result = StorefrontGraphqlResult<typeof SEARCH_QUERY>;
type Data = StorefrontApi.ResultOf<typeof SEARCH_QUERY>;
type Options = { variables: StorefrontApi.VariablesOf<typeof SEARCH_QUERY>; cache: unknown };

const product = (handle: string): Data["search"]["nodes"][number] => ({
  __typename: "Product",
  handle,
  title: handle,
  productType: "",
  descriptor: null,
  availableForSale: true,
  featuredImage: null,
  images: { nodes: [] },
  priceRange: {
    minVariantPrice: { amount: "10.0", currencyCode: "GBP" },
    maxVariantPrice: { amount: "10.0", currencyCode: "GBP" },
  },
  compareAtPriceRange: { minVariantPrice: { amount: "0.0", currencyCode: "GBP" } },
  variants: { nodes: [] },
});

const answer = (data: Partial<Data["search"]>, unpriced?: Data["unpriced"]): Result => ({
  data: {
    shop: { paymentSettings: { currencyCode: "GBP" } },
    search: {
      totalCount: 0,
      productFilters: [],
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [],
      ...data,
    },
    unpriced,
  },
  headers: new Headers(),
});

function fakeClient(result: Result) {
  const calls: Options[] = [];
  const graphql = async (query: unknown, options: Options) => {
    assert.equal(query, SEARCH_QUERY);
    calls.push(options);
    return result;
  };
  // The real `graphql` is generic over the document it's given; this fake answers one.
  return { client: { graphql: graphql as CachedStorefrontClient["graphql"] }, calls };
}

const search = (
  client: Pick<CachedStorefrontClient, "graphql">,
  query: string,
  options: { loadMore?: boolean } = {},
) =>
  loadSearchPage({
    storefrontClient: client,
    request: new Request(`https://shop.example/search${query}`),
    ...options,
  });

test("the count is every match, with the right plural", () => {
  assert.equal(searchCountText(26, "dog"), "26 results found for “dog”");
  assert.equal(searchCountText(1, "harness"), "1 result found for “harness”");
  assert.equal(searchCountText(0, "zebra"), "0 results found for “zebra”");
});

test("returns the total as well as the page of products", async () => {
  // Regression: the page said "9 results" of 26, because it counted the products it had loaded.
  const { client, calls } = fakeClient(
    answer({
      totalCount: 26,
      nodes: [product("lead"), product("bowl")],
      pageInfo: { hasNextPage: true, endCursor: "next" },
    }),
  );

  const page = await search(client, "?q=%20dog%20");

  assert.ok(page.performed);
  assert.equal(page.searchTerm, "dog");
  assert.equal(page.totalCount, 26);
  assert.deepEqual(
    page.products.map(({ handle }) => handle),
    ["lead", "bowl"],
  );
  assert.equal(calls[0]?.variables.first, SEARCH_PAGE_SIZE);
  assert.equal(calls[0]?.cache, CATALOGUE_CACHE);
});

test("nothing typed: no request", async () => {
  const { client, calls } = fakeClient(answer({}));
  for (const query of ["", "?q=", "?q=%20%20"]) {
    const page = await search(client, query);
    assert.equal(page.performed, false, query);
    assert.equal(page.totalCount, 0, query);
  }
  assert.equal(calls.length, 0);
});

test("only a price sort is passed on; a page's cursor is too", async () => {
  const { client, calls } = fakeClient(answer({}));
  await search(client, "?q=dog&sort_by=price-descending&after=abc");
  await search(client, "?q=dog&sort_by=title-ascending");

  assert.deepEqual(
    calls.map(({ variables }) => [variables.sortKey, variables.reverse, variables.after]),
    [
      ["PRICE", true, "abc"],
      ["RELEVANCE", undefined, undefined],
    ],
  );
});

test("a price filter keeps the slider's full range", async () => {
  const price = (min: number, max: number) => JSON.stringify({ price: { min, max } });
  const { client, calls } = fakeClient(
    answer(
      {
        productFilters: [
          {
            id: "filter.v.price",
            label: "Price",
            type: "PRICE_RANGE",
            presentation: null,
            values: [{ id: "p", label: "Price", count: 0, input: price(20, 50), swatch: null }],
          },
        ],
      },
      {
        productFilters: [{ type: "PRICE_RANGE", values: [{ input: price(0, 153) }] }],
        nodes: [{ __typename: "Product", priceRange: { minVariantPrice: { amount: "4.5" } } }],
      },
    ),
  );

  // A later page opened on its own draws its own slider, so it needs the full range too.
  const url = "?q=dog&filter.v.price.gte=20&filter.v.price.lte=50&after=abc";
  const page = await search(client, url);
  await search(client, url, { loadMore: true });

  assert.deepEqual(
    calls.map(({ variables }) => variables.withPriceRange),
    [true, false],
  );
  assert.equal(page.availableFilters[0]?.values[0]?.input, price(4.5, 153));
});

test("a failed search is a 503, a broken cursor a 404, and neither logs what was typed", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const failure = (message: string): Result => ({
    data: null,
    errors: [{ message }],
    headers: new Headers(),
  });

  await assert.rejects(
    search(fakeClient(failure("Throttled")).client, "?q=secret"),
    (thrown) => thrown instanceof Response && thrown.status === 503,
  );
  await assert.rejects(
    search(fakeClient(failure("Malformed cursor")).client, "?q=secret&after=x"),
    (thrown) => thrown instanceof Response && thrown.status === 404,
  );
  assert.deepEqual(
    log.mock.calls.map(({ arguments: [message] }) => message),
    ["Search query failed: Throttled"],
  );
});

test("On sale counts and lists only the products with a crossed-out price", async () => {
  const lead = product("lead");
  assert.ok(lead.__typename === "Product");
  const bed = {
    ...lead,
    handle: "bed",
    compareAtPriceRange: { minVariantPrice: { amount: "15.0", currencyCode: "GBP" as const } },
  };
  const { client, calls } = fakeClient(
    answer({
      totalCount: 26,
      nodes: [bed, lead],
      pageInfo: { hasNextPage: true, endCursor: "next" },
    }),
  );

  const page = await search(client, "?q=dog&filter.p.m.custom.on_sale=true");

  assert.deepEqual(
    page.products.map(({ handle }) => handle),
    ["bed"],
  );
  assert.equal(page.totalCount, 1);
  assert.equal(page.pageInfo.hasNextPage, false);
  assert.equal(calls[0]?.variables.productFilters, undefined);
});
