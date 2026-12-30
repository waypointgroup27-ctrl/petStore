// Tests for `lib/staging.ts`: the X-Robots-Tag that keeps the staging deployment out of search,
// and the guard that stops staging redirecting anyone into a real checkout.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, mock } from "node:test";

import { handleShopifyRoutes } from "@shopify/hydrogen";

// Resolve the template's `~/*` tsconfig path alias so the app modules can run
// directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const {
  CHECKOUT_OFF_MESSAGE,
  checkoutTurnedOffResponse,
  isCheckoutRedirectPath,
  markNotIndexable,
  refuseCheckoutOnStaging,
  STAGING_ROBOTS_TAG,
} = await import("../app/lib/staging.ts");
const { isStaging } = await import("../app/lib/env.ts");
const { createRequestStorefrontClient } = await import("../app/lib/storefront.ts");
const { createEphemeralSessionManager } = await import("../app/lib/session.ts");
const { routeTemplates } = await import("../app/lib/route-templates.ts");

afterEach(() => mock.restoreAll());

test("adds noindex, nofollow and keeps the status, body and other headers", async () => {
  const original = new Response("<!doctype html><title>Skye &amp; Yogi</title>", {
    status: 404,
    statusText: "Not Found",
    headers: { "Content-Type": "text/html", "Set-Cookie": "cart=abc; Path=/" },
  });

  const marked = markNotIndexable(original);

  assert.equal(STAGING_ROBOTS_TAG, "noindex, nofollow");
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(marked.status, 404);
  assert.equal(marked.statusText, "Not Found");
  assert.equal(marked.headers.get("content-type"), "text/html");
  assert.equal(marked.headers.get("set-cookie"), "cart=abc; Path=/");
  assert.equal(await marked.text(), "<!doctype html><title>Skye &amp; Yogi</title>");
});

test("replaces any X-Robots-Tag the page set, so staging can't be indexed by mistake", () => {
  const marked = markNotIndexable(new Response("", { headers: { "X-Robots-Tag": "all" } }));
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("works on responses whose headers are immutable, such as redirects", () => {
  const redirect = Response.redirect("https://shop.example/collections/dogs", 302);
  assert.throws(() => redirect.headers.set("X-Robots-Tag", "x"), TypeError);

  const marked = markNotIndexable(redirect);

  assert.equal(marked.status, 302);
  assert.equal(marked.headers.get("location"), "https://shop.example/collections/dogs");
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("works on bodiless responses (204 and 304)", () => {
  for (const status of [204, 304]) {
    const marked = markNotIndexable(new Response(null, { status }));
    assert.equal(marked.status, status);
    assert.equal(marked.body, null);
    assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
  }
});

// Paths Hydrogen turns into a redirect to Shopify checkout or the store's cart, and near misses
// it leaves to the app. The last test checks both lists against Hydrogen itself.
const CHECKOUT_REDIRECTS = [
  "/checkout",
  "/cart/123:1",
  "/cart/123:1,456:2",
  "/buy/abc:1",
  "/buy/~token_1:2",
  "/buy/a.b-c:1,d:3",
];
const NOT_CHECKOUT = [
  "/cart",
  "/cart/",
  "/cart/abc",
  "/cart/123",
  "/checkout/",
  "/Checkout",
  "/checkouts/cn/abc",
  "/buy/abc",
  "/buy/abc:0",
  "/products/checkout",
  "/pages/checkout",
  "/account/login",
  // Shapes a future Hydrogen might start redirecting: the drift test below would then fail.
  "/cart/123:1/",
  "/buy/abc:1/",
  "/en-gb/checkout",
  "/en-gb/cart/123:1",
];

test("isCheckoutRedirectPath matches checkout, cart permalinks and buy links only", () => {
  for (const path of CHECKOUT_REDIRECTS) assert.equal(isCheckoutRedirectPath(path), true, path);
  for (const path of NOT_CHECKOUT) assert.equal(isCheckoutRedirectPath(path), false, path);
});

test("refuses checkout redirect paths on staging only, before Hydrogen can redirect", () => {
  const staging = { APP_ENV: "staging" };
  const request = (path: string) => new Request(`https://shop.example${path}?ref=x`);

  for (const path of CHECKOUT_REDIRECTS) {
    assert.equal(refuseCheckoutOnStaging(staging, request(path))?.status, 403, path);
    assert.equal(refuseCheckoutOnStaging({}, request(path)), null, path);
    assert.equal(refuseCheckoutOnStaging({ APP_ENV: "production" }, request(path)), null, path);
  }
  for (const path of NOT_CHECKOUT) {
    assert.equal(refuseCheckoutOnStaging(staging, request(path)), null, path);
  }
});

test("the refusal is a 403 with the staging message, never cached", async () => {
  const response = checkoutTurnedOffResponse();

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), CHECKOUT_OFF_MESSAGE);
  assert.equal(CHECKOUT_OFF_MESSAGE, "Checkout is turned off on staging.");
});

test("matches the paths Hydrogen's handleShopifyRoutes sends off to Shopify", async () => {
  // A cart with a checkout URL, so `/checkout` shows the real danger: a redirect into checkout.
  mock.method(globalThis, "fetch", async () =>
    Response.json({
      data: {
        cart: { id: "gid://shopify/Cart/abc", checkoutUrl: "https://checkout.example/c/abc" },
      },
    }),
  );
  const env = {
    PRIVATE_STOREFRONT_API_TOKEN: "shpat_test",
    PUBLIC_STORE_DOMAIN: "real-store.myshopify.com",
  };
  const noCache = {
    match: async () => undefined,
    put: async () => {},
    delete: async () => false,
  };

  for (const path of [...CHECKOUT_REDIRECTS, ...NOT_CHECKOUT]) {
    const request = new Request(`https://pawven.example${path}`, {
      headers: { cookie: "cart=abc", "oxygen-buyer-ip": "203.0.113.1" },
    });
    const storefrontClient = createRequestStorefrontClient(request, env, noCache, () => {});
    const response = await handleShopifyRoutes({
      request,
      requestContext: storefrontClient.requestContext,
      sessionManager: createEphemeralSessionManager(request),
      storefrontClient,
      routeTemplates,
      handlers: [],
    });

    const location = response?.headers.get("location");
    const leavesSite = location ? new URL(location).origin !== "https://pawven.example" : false;
    assert.equal(leavesSite, isCheckoutRedirectPath(path), path);
  }
});

test("only APP_ENV=staging is staging", () => {
  assert.equal(isStaging({ APP_ENV: "staging" }), true);
  assert.equal(isStaging({ APP_ENV: " Staging " }), true);
  assert.equal(isStaging({ APP_ENV: "production" }), false);
  assert.equal(isStaging({ APP_ENV: "" }), false);
  assert.equal(isStaging({}), false);
});
