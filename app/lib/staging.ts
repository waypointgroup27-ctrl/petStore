// What the staging deployment (APP_ENV=staging, see `isStaging` in lib/env.ts) changes.
// Staging reads the production store (docs/resilience-and-staging.md §2), so:
// - search engines must never index it: a crawled staging page would compete with the live
//   shop in search results;
// - nobody should start a real checkout from it, so checkout buttons become a short note and
//   this site's own checkout redirects are refused. Shopify's checkout itself stays reachable
//   through the cart's `checkoutUrl`, so this is a guard against accidents, not enforcement.
import { useRouteLoaderData } from "react-router";

import { isStaging, type Env } from "~/lib/env";

import type { loader as rootLoader } from "~/root";

/** robots.txt on staging: every crawler is turned away from every path. */
export const STAGING_ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

/** Sent on every staging response, so pages reached through a link still stay out of search. */
export const STAGING_ROBOTS_TAG = "noindex, nofollow";

/** Shown on staging where a checkout button would be, and sent for a refused checkout URL. */
export const CHECKOUT_OFF_MESSAGE = "Checkout is turned off on staging.";

/**
 * Returns the response with staging's `X-Robots-Tag` header. The headers are copied into a
 * new response because a response's headers can be immutable (for example, one from `fetch`).
 */
export function markNotIndexable(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", STAGING_ROBOTS_TAG);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// The paths Hydrogen's `handleShopifyRoutes` (root middleware) answers with a redirect into
// Shopify checkout. Copied from @shopify/hydrogen 2026.10.3 (`CHECKOUT_RE`, `CART_PERMALINK_RE`
// and `BUY_PERMALINK_RE` in dist/core/url.mjs), which doesn't export them. Recheck them when
// Hydrogen is upgraded.
const BUY_ITEM = String.raw`(?:[A-Za-z0-9._-]+|~[A-Za-z0-9_-]+):[1-9]\d*`;
const CHECKOUT_REDIRECT_PATHS = [
  /^\/checkout$/,
  /^\/cart\/\d+:\d+(?:,\d+:\d+)*$/,
  new RegExp(`^/buy/${BUY_ITEM}(?:,${BUY_ITEM})*$`),
];

/**
 * True for a path on this site that Hydrogen redirects into Shopify checkout: `/checkout`, a cart
 * permalink (`/cart/<variant id>:<quantity>`) or a buy link (`/buy/<variant>:<quantity>`).
 */
export function isCheckoutRedirectPath(pathname: string): boolean {
  return CHECKOUT_REDIRECT_PATHS.some((pattern) => pattern.test(pathname));
}

/** Staging's answer to a checkout redirect path, sent instead of the redirect and never cached. */
export function checkoutTurnedOffResponse(): Response {
  return new Response(CHECKOUT_OFF_MESSAGE, {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * Staging's answer to a request Hydrogen would redirect into a real checkout (see
 * `isCheckoutRedirectPath`), or `null` to let it through. Everywhere else it is always `null`.
 * The root middleware calls it first, before `handleShopifyRoutes` can redirect.
 */
export function refuseCheckoutOnStaging(
  env: Pick<Env, "APP_ENV">,
  request: Request,
): Response | null {
  if (!isStaging(env)) return null;
  return isCheckoutRedirectPath(new URL(request.url).pathname) ? checkoutTurnedOffResponse() : null;
}

/**
 * True on the staging deployment. The root loader works it out on the server, so the first
 * render already shows staging's version: no checkout button flashes up before hydration.
 */
export function useIsStaging(): boolean {
  return useRouteLoaderData<typeof rootLoader>("root")?.staging === true;
}
