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

/** What `storefrontClient.graphql()` resolves to for the recently viewed query. */
type RecentlyViewedResult<Product> = {
  data: { products: { nodes: readonly Product[] } } | null;
  errors?: readonly { message: string }[];
};

/** Runs the query. The route passes the Storefront client; tests pass a stub. */
type RunRecentlyViewedQuery<Product> = (variables: {
  first: number;
  query: string;
}) => Promise<RecentlyViewedResult<Product>>;

/**
 * Cards for `handles`, in that order, skipping any the shop no longer sells. A query that throws
 * (Storefront API down, timeout) or returns only errors gives an empty list. Only error messages
 * are logged: never the handles, which are this shopper's browsing.
 */
export async function loadRecentlyViewed<Product extends { handle: string }>(
  handles: readonly string[],
  runQuery: RunRecentlyViewedQuery<Product>,
): Promise<Product[]> {
  if (handles.length === 0) return [];

  let result: RecentlyViewedResult<Product>;
  try {
    result = await runQuery({
      first: handles.length,
      query: handles.map((handle) => `handle:${handle}`).join(" OR "),
    });
  } catch (error) {
    console.error(
      `Recently viewed query failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
    return [];
  }

  // The Storefront API can answer with errors and partial data: show what came back.
  if (result.errors?.length) {
    console.error(
      `Recently viewed query failed: ${result.errors.map(({ message }) => message).join("\n")}`,
    );
  }
  const byHandle = new Map(
    (result.data?.products.nodes ?? []).map((product) => [product.handle, product]),
  );
  return handles.flatMap((handle) => byHandle.get(handle) ?? []);
}
