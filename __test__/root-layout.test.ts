import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { StorefrontClient, StorefrontGraphqlResult } from "@shopify/hydrogen";

import type { RootLayoutQueryResult } from "../app/lib/root-layout.ts";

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
  design: null,
};

/** A client whose `graphql` answers the root layout query, and only that query, with `data`. */
function fakeClient(data: RootLayoutQueryResult): Pick<StorefrontClient, "graphql"> {
  const result: StorefrontGraphqlResult<typeof ROOT_LAYOUT_QUERY> = {
    data,
    headers: new Headers(),
  };
  const graphql = async (doc: unknown) => {
    assert.equal(doc, ROOT_LAYOUT_QUERY);
    return result;
  };
  // The real `graphql` is generic over the document it's given. This fake answers one
  // document (asserted above), which TypeScript can't express without a cast.
  return { graphql: graphql as StorefrontClient["graphql"] };
}

test("root layout exposes the Storefront API localization currency", async () => {
  const layout = await loadRootLayout(fakeClient(MOCK_SHOP_LAYOUT));

  assert.equal(layout.currency, "CAD");
});
