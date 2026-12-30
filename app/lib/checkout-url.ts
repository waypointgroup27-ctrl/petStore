// Where the cart's Checkout button leads. Shopify gives the cart a checkout link on the store's
// myshopify.com address, and checkout stays on whichever address it was entered from (seen
// 30 December 2026: entered from the shop's checkout address it stayed there, entered from
// myshopify.com it stayed on myshopify.com). So the link is moved to the shop's own checkout
// address when the deployment has one (PUBLIC_CHECKOUT_DOMAIN, lib/env.ts), and shoppers pay on
// an address that carries the shop's name. The setting is read on the server (`checkoutHost`), so
// the browser's part (`checkoutHref`) stays a single replace: every page loads the cart.

// A host name with at least one dot, and a port if it has one: "checkout.example.co.uk". Its last
// part starts with a letter, which leaves out numbers: a setting of "1" reads as the host 0.0.0.1.
const PLAIN_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*(?::\d+)?$/;

/**
 * The host of the shop's checkout address, from the PUBLIC_CHECKOUT_DOMAIN setting, typed with or
 * without `https://`. `null` when it is unset or isn't a plain host name, and the link then stays
 * Shopify's own. For the root loader, and for the content security policy (entry.server.tsx), which
 * throws on a setting with a stray space in it.
 */
export function checkoutHost(setting: string | undefined): string | null {
  const domain = setting?.trim();
  if (!domain) return null;
  try {
    const { host } = new URL(domain.includes("://") ? domain : `https://${domain}`);
    return PLAIN_HOST.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** The cart's checkout link on that host: same path and query. Unchanged without a host. */
export function checkoutHref(checkoutUrl: string, host: string | null | undefined): string {
  return host ? checkoutUrl.replace(/^https?:\/\/[^/?#]+/, () => `https://${host}`) : checkoutUrl;
}
