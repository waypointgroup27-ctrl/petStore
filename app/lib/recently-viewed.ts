// "Recently viewed" on product pages. The browser keeps product handles in localStorage and asks
// `routes/api.recently-viewed.ts` for their cards. The row is a nice-to-have, so every failure here
// ends in an empty list: it must never take down the product page the shopper is reading
// (docs/resilience-and-staging.md, row 11). Nothing here is edited in Shopify admin.

/** The resource route the browser asks for card data. */
export const RECENTLY_VIEWED_ENDPOINT = "/api/recently-viewed";

/** The most handles the endpoint looks up in one request. */
export const RECENTLY_VIEWED_MAX_HANDLES = 8;

const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{0,254}$/;

/** The `handles` query parameter as valid product handles, in order, at most eight. */
export function parseRecentlyViewedHandles(param: string | null): string[] {
  return (param ?? "")
    .split(",")
    .map((handle) => handle.trim().toLowerCase())
    .filter((handle) => HANDLE_PATTERN.test(handle))
    .slice(0, RECENTLY_VIEWED_MAX_HANDLES);
}

/** What `storefrontClient.graphql()` resolves to for one product's lookup. */
type RecentlyViewedResult<Product> = {
  data: { product: Product | null } | null;
  errors?: readonly { message: string }[];
};

/** Looks up one product by handle. The route passes the Storefront client; tests pass a stub. */
type RunRecentlyViewedQuery<Product> = (variables: {
  handle: string;
}) => Promise<RecentlyViewedResult<Product>>;

/**
 * Cards for `handles`, in that order, skipping any the shop no longer sells. Each handle is its
 * own exact `product(handle:)` lookup, run in parallel and cached on its own. One query with
 * `products(query: "handle:a OR handle:b")` looks simpler, but that's a text search, not a
 * lookup: asked for one product, it returned the right one for 1 of the shop's 18 (2026-12-03).
 *
 * A lookup that throws (Storefront API down, timeout) or returns only errors is skipped, so the
 * worst case is an empty list. Only error messages are logged: never the handles, which are this
 * shopper's browsing.
 */
export async function loadRecentlyViewed<Product extends { handle: string }>(
  handles: readonly string[],
  runQuery: RunRecentlyViewedQuery<Product>,
): Promise<Product[]> {
  const unique = [...new Set(handles)];
  if (unique.length === 0) return [];

  const results = await Promise.allSettled(unique.map((handle) => runQuery({ handle })));
  const failures = new Set<string>();
  const products = results.flatMap((result) => {
    if (result.status === "rejected") {
      failures.add(result.reason instanceof Error ? result.reason.message : "unknown error");
      return [];
    }
    // The Storefront API can answer with errors and partial data: show what came back.
    for (const { message } of result.value.errors ?? []) failures.add(message);
    const product = result.value.data?.product;
    return product ? [product] : [];
  });

  if (failures.size > 0) {
    console.error(`Recently viewed query failed: ${[...failures].join("; ")}`);
  }
  return products;
}
