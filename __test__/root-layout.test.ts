import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { StorefrontGraphqlResult } from "@shopify/hydrogen";

import type { RootLayoutQueryResult } from "../app/lib/root-layout.ts";
import type { CachedStorefrontClient } from "../app/lib/storefront.ts";

// Resolve the template's `~/*` tsconfig path alias so the app module can run
// directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
// (The `import type` lines above are erased, so they load nothing.)
const { loadRootLayout, ROOT_LAYOUT_QUERY } = await import("../app/lib/root-layout.ts");
const { SHOP_CACHE } = await import("../app/lib/storefront-cache.ts");

type LayoutResult = StorefrontGraphqlResult<typeof ROOT_LAYOUT_QUERY>;

// Typed as the query's result, so `tsc` fails if the fixture drifts from ROOT_LAYOUT_QUERY.
const MOCK_SHOP_LAYOUT: RootLayoutQueryResult = {
  shop: {
    id: "gid://shopify/Shop/68817551382",
    name: "Mock Shop",
    brand: null,
    primaryDomain: { host: "mock.shop" },
    privacyPolicy: null,
    termsOfService: null,
    refundPolicy: null,
    shippingPolicy: null,
    subscriptionPolicy: null,
    paymentSettings: { acceptedCardBrands: [], supportedDigitalWallets: [] },
  },
  localization: { country: { currency: { isoCode: "CAD" } } },
  mainMenu: null,
  footerShopMenu: null,
  footerHelpMenu: null,
  newArrivals: null,
};

const THROTTLED = { data: null, errors: [{ message: "Throttled" }], headers: new Headers() };

/** A client whose `graphql` answers the root layout query, and only that, and records its options. */
function fakeClient(layout: LayoutResult) {
  const options = new Map<unknown, unknown>();
  const graphql = async (doc: unknown, callOptions?: unknown) => {
    options.set(doc, callOptions);
    assert.equal(doc, ROOT_LAYOUT_QUERY);
    return layout;
  };
  // The real `graphql` is generic over the document it's given; this fake answers one.
  const client = { graphql: graphql as CachedStorefrontClient["graphql"] };
  return { client, options };
}

test("root layout exposes the Storefront API localization currency", async () => {
  const { client, options } = fakeClient({ data: MOCK_SHOP_LAYOUT, headers: new Headers() });
  const layout = await loadRootLayout(client);

  assert.equal(layout.currency, "CAD");
  assert.deepEqual(options.get(ROOT_LAYOUT_QUERY), {
    variables: {
      mainMenu: "pawven-main-menu",
      footerShopMenu: "pawven-footer-shop",
      footerHelpMenu: "pawven-footer-help",
      newArrivals: "new-trending",
    },
    cache: SHOP_CACHE,
  });
});

test("menus drop links to policies that aren't published, and get them back once they are", async () => {
  const REFUND = { handle: "refund-policy", title: "Refund policy" };
  const withHelpMenu = (refundPolicy: typeof REFUND | null): LayoutResult => ({
    data: {
      ...MOCK_SHOP_LAYOUT,
      shop: { ...MOCK_SHOP_LAYOUT.shop, refundPolicy },
      footerHelpMenu: {
        items: [
          { id: "1", title: "Contact", url: "https://mock.shop/pages/contact", resource: null },
          {
            id: "2",
            title: "Returns",
            url: "https://mock.shop/policies/refund-policy",
            resource: null,
          },
        ],
      },
    },
    headers: new Headers(),
  });

  const without = await loadRootLayout(fakeClient(withHelpMenu(null)).client);
  assert.deepEqual(without.policies, []);
  assert.deepEqual(
    without.menus.footerHelp.map((item) => item.title),
    ["Contact"],
  );

  const published = await loadRootLayout(fakeClient(withHelpMenu(REFUND)).client);
  assert.deepEqual(published.policies, [REFUND]);
  assert.deepEqual(
    published.menus.footerHelp.map((item) => item.title),
    ["Contact", "Returns"],
  );
});

test("New Arrivals is marked empty until its collection has a product", async () => {
  const layoutWith = async (newArrivals: RootLayoutQueryResult["newArrivals"]) => {
    const mainMenu = {
      items: [{ id: "1", title: "About", url: "/pages/about", resource: null, items: [] }],
    };
    const data = { ...MOCK_SHOP_LAYOUT, mainMenu, newArrivals };
    const { menus } = await loadRootLayout(fakeClient({ data, headers: new Headers() }).client);
    return menus.main.map(({ title, empty }) => [title, empty ?? false]);
  };

  const stocked = { products: { nodes: [{ id: "gid://shopify/Product/1" }] } };
  assert.deepEqual(await layoutWith(stocked), [
    ["New Arrivals", false],
    ["About", false],
  ]);
  const empty = { products: { nodes: [] } };
  for (const missing of [empty, null]) {
    assert.deepEqual((await layoutWith(missing))[0], ["New Arrivals", true]);
  }
});

test("a failed layout query still fails the request", async (t) => {
  t.mock.method(console, "error", () => {});
  const { client } = fakeClient(THROTTLED);

  await assert.rejects(loadRootLayout(client), /Root layout data is unavailable/);
});
