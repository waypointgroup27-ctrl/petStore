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
const { DESIGN_DEFAULTS_QUERY, loadRootLayout, ROOT_LAYOUT_QUERY } =
  await import("../app/lib/root-layout.ts");
const { FALLBACK_DESIGN } = await import("../app/lib/design.ts");
const { CONTENT_CACHE, SHOP_CACHE } = await import("../app/lib/storefront-cache.ts");

type LayoutResult = StorefrontGraphqlResult<typeof ROOT_LAYOUT_QUERY>;
type DesignResult = StorefrontGraphqlResult<typeof DESIGN_DEFAULTS_QUERY>;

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
    paymentSettings: { acceptedCardBrands: [], supportedDigitalWallets: [] },
  },
  localization: { country: { currency: { isoCode: "CAD" } } },
  mainMenu: null,
  footerShopMenu: null,
  footerHelpMenu: null,
};

const STORE_DESIGN: DesignResult = {
  data: {
    design: {
      id: "gid://shopify/Metaobject/123",
      scheme: { value: "Midnight" },
      logoFont: null,
      headingFont: null,
      bodyFont: null,
      hero: { value: "Arch" },
    },
  },
  headers: new Headers(),
};

const NO_DESIGN: DesignResult = { data: { design: null }, headers: new Headers() };
const THROTTLED = { data: null, errors: [{ message: "Throttled" }], headers: new Headers() };

/**
 * A client whose `graphql` answers the two root queries, and only those, and records the
 * options each was called with.
 */
function fakeClient(layout: LayoutResult, design: DesignResult) {
  const options = new Map<unknown, unknown>();
  const graphql = async (doc: unknown, callOptions?: unknown) => {
    options.set(doc, callOptions);
    if (doc === ROOT_LAYOUT_QUERY) return layout;
    assert.equal(doc, DESIGN_DEFAULTS_QUERY);
    return design;
  };
  // The real `graphql` is generic over the document it's given. This fake answers two
  // documents (asserted above), which TypeScript can't express without a cast.
  const client = { graphql: graphql as CachedStorefrontClient["graphql"] };
  return { client, options };
}

test("root layout exposes the Storefront API localization currency", async () => {
  const { client } = fakeClient({ data: MOCK_SHOP_LAYOUT, headers: new Headers() }, NO_DESIGN);
  const layout = await loadRootLayout(client);

  assert.equal(layout.currency, "CAD");
});

test("design defaults come from their own query, cached for a minute", async () => {
  const { client, options } = fakeClient(
    { data: MOCK_SHOP_LAYOUT, headers: new Headers() },
    STORE_DESIGN,
  );
  const layout = await loadRootLayout(client);

  assert.deepEqual(layout.designDefaults, { ...FALLBACK_DESIGN, scheme: "midnight", hero: "arch" });
  assert.equal(layout.designEntryId, "123");
  assert.deepEqual(options.get(ROOT_LAYOUT_QUERY), { cache: SHOP_CACHE });
  assert.deepEqual(options.get(DESIGN_DEFAULTS_QUERY), { cache: CONTENT_CACHE });
});

test("a failed design query falls back to the default design", async (t) => {
  t.mock.method(console, "error", () => {});
  const { client } = fakeClient({ data: MOCK_SHOP_LAYOUT, headers: new Headers() }, THROTTLED);
  const layout = await loadRootLayout(client);

  assert.deepEqual(layout.designDefaults, FALLBACK_DESIGN);
  assert.equal(layout.designEntryId, null);
  assert.equal(layout.currency, "CAD");
});

test("a failed layout query still fails the request", async (t) => {
  t.mock.method(console, "error", () => {});
  const { client } = fakeClient(THROTTLED, STORE_DESIGN);

  await assert.rejects(loadRootLayout(client), /Root layout data is unavailable/);
});
