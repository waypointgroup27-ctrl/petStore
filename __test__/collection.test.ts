// Tests for `lib/collection.ts`, the loader behind a collection page and its Load more.
import assert from "node:assert/strict";
import test from "node:test";

import type { StorefrontApi, StorefrontGraphqlResult } from "@shopify/hydrogen";

import type { CachedStorefrontClient } from "../app/lib/storefront.ts";
import "./helpers/app-modules.ts";

const { COLLECTION_FAMILY_QUERY, COLLECTION_PAGE_SIZE, COLLECTION_QUERY, loadCollectionPage } =
  await import("../app/lib/collection.ts");
const { CATALOGUE_CACHE } = await import("../app/lib/storefront-cache.ts");

type Result = StorefrontGraphqlResult<typeof COLLECTION_QUERY>;
type Collection = NonNullable<StorefrontApi.ResultOf<typeof COLLECTION_QUERY>["collection"]>;
type FamilyResult = StorefrontGraphqlResult<typeof COLLECTION_FAMILY_QUERY>;
type MenuItem = NonNullable<
  StorefrontApi.ResultOf<typeof COLLECTION_FAMILY_QUERY>["menu"]
>["items"][number];
type Options = {
  variables: StorefrontApi.VariablesOf<typeof COLLECTION_QUERY>;
  cache: unknown;
};

const price = (min: number, max: number) => JSON.stringify({ price: { min, max } });
const priceFilter = (input: string): Collection["products"]["filters"][number] => ({
  id: "filter.v.price",
  label: "Price",
  type: "PRICE_RANGE",
  presentation: null,
  values: [{ id: "p", label: "Price", count: 0, input, swatch: null }],
});

const answer = (change: Partial<Collection> = {}): Result => ({
  data: {
    shop: { paymentSettings: { currencyCode: "GBP" } },
    collection: {
      id: "gid://shopify/Collection/1",
      handle: "dogs",
      title: "Dogs",
      description: "",
      seo: { title: null, description: null },
      image: null,
      products: { filters: [], nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
      ...change,
    },
  },
  headers: new Headers(),
});

const probe = (count: number) => ({
  nodes: Array.from({ length: count }, (_, index) => ({ id: String(index) })),
  pageInfo: { hasNextPage: false },
});
const menu = (items: MenuItem[]): FamilyResult => ({
  data: { menu: { items } },
  headers: new Headers(),
});
const dogsMenu = menu([
  {
    title: "Dogs",
    resource: {
      __typename: "Collection",
      handle: "dogs",
      image: null,
      productCountProbe: probe(23),
    },
    items: [
      {
        title: "Beds",
        resource: {
          __typename: "Collection",
          handle: "dog-beds",
          title: "Dog beds",
          description: "Somewhere soft",
          image: null,
          products: { nodes: [] },
          productCountProbe: probe(7),
        },
      },
      { title: "Guide", resource: null },
    ],
  },
]);

/** Answers the listing and the menu (or throws, when given an error for it). */
function fakeClient(listing: Result, family: FamilyResult | Error = menu([])) {
  const calls: Options[] = [];
  let menuCalls = 0;
  const graphql = async (query: unknown, options: Options) => {
    if (query === COLLECTION_FAMILY_QUERY) {
      menuCalls += 1;
      if (family instanceof Error) throw family;
      return family;
    }
    assert.equal(query, COLLECTION_QUERY);
    calls.push(options);
    return listing;
  };
  // The real `graphql` is generic over the document it's given; this fake answers two.
  return {
    client: { graphql: graphql as CachedStorefrontClient["graphql"] },
    calls,
    menuCalls: () => menuCalls,
  };
}

const load = (
  client: Pick<CachedStorefrontClient, "graphql">,
  query = "",
  options: { loadMore?: boolean } = {},
) =>
  loadCollectionPage({
    storefrontClient: client,
    handle: "dogs",
    request: new Request(`https://shop.example/collections/dogs${query}`),
    ...options,
  });

test("asks for the page, sort, filters and cursor in the URL", async () => {
  const { client, calls } = fakeClient(answer());

  await load(client, "?sort_by=price-descending&filter.v.availability=1&after=abc");
  await load(client);

  assert.deepEqual(
    calls.map(({ variables }) => variables),
    [
      {
        handle: "dogs",
        first: COLLECTION_PAGE_SIZE,
        after: "abc",
        sortKey: "PRICE",
        reverse: true,
        filters: [{ available: true }],
        withPriceRange: true,
        filtersButPrice: [{ available: true }],
        saleFilters: [{ available: true }],
        saleLimit: 250,
      },
      {
        handle: "dogs",
        first: COLLECTION_PAGE_SIZE,
        after: undefined,
        sortKey: undefined,
        reverse: undefined,
        filters: undefined,
        withPriceRange: true,
        filtersButPrice: undefined,
        saleFilters: undefined,
        saleLimit: 250,
      },
    ],
  );
  assert.ok(calls.every(({ cache }) => cache === CATALOGUE_CACHE));
});

test("a price filter keeps the slider's full range, and sends the browser nothing extra", async () => {
  const listing = answer({
    products: {
      filters: [priceFilter(price(20, 50))],
      nodes: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    },
    unpriced: {
      filters: [{ type: "PRICE_RANGE", values: [{ input: price(0, 153) }] }],
      nodes: [{ priceRange: { minVariantPrice: { amount: "4.5" } } }],
    },
  });
  const { client, calls } = fakeClient(listing);

  // Regression: opened as a page of its own, a later page scaled the slider to the prices picked.
  const page = await load(client, "?filter.v.price.gte=20&filter.v.price.lte=50&after=abc");

  assert.equal(calls[0]?.variables.withPriceRange, true);
  assert.equal(calls[0]?.variables.filtersButPrice, undefined);
  assert.equal(page.availableFilters[0]?.values[0]?.input, price(4.5, 153));
  assert.equal("unpriced" in page.collection, false);
});

test("a page gets its menu family with counts", async () => {
  const page = await load(fakeClient(answer(), dogsMenu).client);
  assert.deepEqual(page.family, {
    parentHandle: "dogs",
    parent: { handle: "dogs", title: "Dogs", productCount: 23, image: null },
    isParent: true,
    members: [
      {
        handle: "dog-beds",
        title: "Beds",
        description: "Somewhere soft",
        productCount: 7,
        image: null,
      },
    ],
  });
});

test("Load more asks for neither the menu family nor the slider's full range", async () => {
  const { client, calls, menuCalls } = fakeClient(answer(), dogsMenu);
  const page = await load(client, "?after=abc", { loadMore: true });

  assert.equal(calls[0]?.variables.withPriceRange, false);
  assert.equal(menuCalls(), 0);
  assert.equal(page.family, null);
});

test("a failed menu leaves the products showing", async () => {
  const { client } = fakeClient(answer(), new Error("Throttled"));
  const page = await load(client);
  assert.equal(page.collection.title, "Dogs");
  assert.equal(page.family, null);
});

test("a missing collection is a 404 and a failed query a 503", async (t) => {
  t.mock.method(console, "error", () => {});
  const missing = answer();
  if (missing.data) missing.data.collection = null;
  const failed: Result = { data: null, errors: [{ message: "Throttled" }], headers: new Headers() };

  for (const [result, status] of [
    [missing, 404],
    [failed, 503],
  ] as const) {
    await assert.rejects(
      load(fakeClient(result).client),
      (thrown) => thrown instanceof Response && thrown.status === status,
    );
  }
});

test("On sale keeps only the products with a crossed-out price, all on one page", async () => {
  const card = (handle: string, was: string): Collection["products"]["nodes"][number] => ({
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
    compareAtPriceRange: { minVariantPrice: { amount: was, currencyCode: "GBP" } },
    variants: { nodes: [] },
  });
  const { client, calls } = fakeClient(
    answer({
      products: {
        filters: [],
        nodes: [card("bed", "15.0"), card("lead", "0.0")],
        pageInfo: { hasNextPage: true, endCursor: "next" },
      },
      saleFacts: { nodes: [] },
    }),
  );

  const page = await load(
    client,
    "?filter.p.m.custom.on_sale=true&filter.p.m.custom.type=Beds&after=abc",
  );

  assert.deepEqual(
    page.products.map(({ handle }) => handle),
    ["bed"],
  );
  assert.equal(page.pageInfo.hasNextPage, false);
  assert.equal("saleFacts" in page.collection, false);
  assert.equal("products" in page.collection, false);
  const { variables } = calls[0] ?? assert.fail("no request");
  // Shopify has no such field, so asking it for one would find nothing.
  assert.deepEqual(variables.filters, [
    { productMetafield: { namespace: "custom", key: "type", value: "Beds" } },
  ]);
  assert.equal(variables.saleFilters, undefined);
  assert.equal(variables.first, 250);
  assert.equal(variables.after, undefined);
});
