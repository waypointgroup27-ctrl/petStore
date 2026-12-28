import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { NavItem } from "../app/lib/menu.ts";
import type { SearchTilesQueryResult } from "../app/lib/search-tiles.ts";
import type { CachedStorefrontClient } from "../app/lib/storefront.ts";

const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

const { buildSearchTiles, loadSearchTiles } = await import("../app/lib/search-tiles.ts");
const { SHOP_CACHE } = await import("../app/lib/storefront-cache.ts");

function link(title: string, to: string, external = false): NavItem {
  return { id: title, title, to, external, items: [] };
}

function photo(name: string) {
  return { url: `https://cdn.shopify.com/${name}.jpg`, width: 928, height: 1152 };
}

function need(title: string | null, handle: string, products = 1) {
  return {
    title: { value: title },
    image: { reference: { image: photo(handle) } },
    collection: {
      reference: {
        handle,
        products: { nodes: Array.from({ length: products }, (_, i) => ({ id: `${handle}-${i}` })) },
      },
    },
  };
}

function result(
  needs: ReturnType<typeof need>[],
  rest: Partial<SearchTilesQueryResult> = {},
): SearchTilesQueryResult {
  return {
    home: { needs: { references: { nodes: needs } } },
    feeding: null,
    newArrivals: null,
    ...rest,
  };
}

const MENU = [
  link("Shop All", "/collections/all"),
  link("Dogs", "/collections/dogs"),
  link("New Arrivals", "/collections/new-trending"),
  link("About", "/pages/about"),
  link("Elsewhere", "https://example.com/collections/x", true),
];

test("menu collections come first, then needs, then Feeding, each with its photo", () => {
  const tiles = buildSearchTiles(
    MENU,
    result([need("Walk & Explore", "walking")], {
      feeding: { image: null, products: { nodes: [{ featuredImage: photo("bowl") }] } },
      newArrivals: { image: null, products: { nodes: [{ featuredImage: photo("newest") }] } },
    }),
  );
  assert.deepEqual(tiles, [
    { title: "Dogs", to: "/collections/dogs", image: null },
    { title: "New Arrivals", to: "/collections/new-trending", image: photo("newest") },
    { title: "Walk & Explore", to: "/collections/walking", image: photo("walking") },
    { title: "Feeding", to: "/collections/feeding-stations", image: photo("bowl") },
  ]);
});

test("a collection's own photo wins over its product's", () => {
  const [tile] = buildSearchTiles(
    [],
    result([], {
      feeding: { image: photo("own"), products: { nodes: [{ featuredImage: photo("bowl") }] } },
    }),
  );
  assert.deepEqual(tile?.image, photo("own"));
});

test("empty collections, untitled needs and repeats are left out", () => {
  const tiles = buildSearchTiles(
    MENU,
    result([need("Empty", "empty", 0), need(" ", "untitled"), need("Dogs again", "dogs")], {
      feeding: { image: photo("own"), products: { nodes: [] } },
    }),
  );
  assert.deepEqual(
    tiles.map(({ title }) => title),
    ["Dogs", "New Arrivals"],
  );
});

test("a menu collection that is also a need keeps its place and takes the need's photo", () => {
  const tiles = buildSearchTiles(
    [link("Grooming", "/collections/grooming"), link("Cats", "/collections/cats")],
    result([need("Grooming & Care", "grooming")]),
  );
  assert.deepEqual(tiles, [
    { title: "Grooming", to: "/collections/grooming", image: photo("grooming") },
    { title: "Cats", to: "/collections/cats", image: null },
  ]);
});

test("without the query's data, the menu's collections are still there", () => {
  assert.deepEqual(
    buildSearchTiles(MENU, null).map(({ to }) => to),
    ["/collections/dogs", "/collections/new-trending"],
  );
});

test("a failed query is logged and gives null; a good one uses the shop cache", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const clientFor = (graphql: unknown) => ({ graphql }) as unknown as CachedStorefrontClient;

  assert.equal(await loadSearchTiles(clientFor(() => Promise.reject(new Error("offline")))), null);
  assert.equal(
    await loadSearchTiles(clientFor(async () => ({ data: null, errors: [{ message: "x" }] }))),
    null,
  );
  assert.equal(logged.mock.callCount(), 2);

  const data = result([]);
  let options: unknown;
  const ok = clientFor(async (_: unknown, callOptions: unknown) => {
    options = callOptions;
    return { data };
  });
  assert.equal(await loadSearchTiles(ok), data);
  assert.deepEqual(options, { cache: SHOP_CACHE });
});
