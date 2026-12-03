// Load more on collection and search pages (`useLoadMore` in `components/CollectionBrowse.tsx`).
// With JavaScript, the next page comes as JSON from `routes/api.products.ts`, fetched in
// try/catch: a failure stays next to the button and the products already shown stay. A React
// Router fetcher would send the failure to the route's error boundary and lose them
// (`docs/resilience-and-staging.md`, row 8). Without JavaScript, Load more is a link to the next
// page. The copy lives here; nothing is edited in Shopify admin.
import type { BrowsePageInfo } from "~/components/CollectionBrowse";
import type { ProductCardData } from "~/components/ProductCard";
import { readProductCards } from "~/lib/product-card-data";

const ENDPOINT = "/api/products";

/** Where the next page of a listing comes from: the API path mirrors the page's path. */
export function loadMoreEndpoint(pathname: string, search: string): string {
  return `${ENDPOINT}${pathname}${search ? `?${search}` : ""}`;
}

/** The listing an `/api/products/*` request is for. */
export type LoadMoreSource = { kind: "collection"; handle: string } | { kind: "search" };

/** Reads the `*` param of `/api/products/*`: `collections/<handle>` or `search`. */
export function loadMoreSource(splat: string | undefined): LoadMoreSource | null {
  if (splat === "search") return { kind: "search" };
  const handle = /^collections\/([^/]+)$/.exec(splat ?? "")?.[1];
  return handle ? { kind: "collection", handle } : null;
}

/** One page of products as the endpoint returns it. */
export type LoadMorePage = { products: ProductCardData[]; pageInfo: BrowsePageInfo };

/** The endpoint's JSON, checked, or `null` if it isn't a page of products. */
export function readLoadMorePage(value: unknown): LoadMorePage | null {
  const products = readProductCards(value);
  if (!products || typeof value !== "object" || value === null || !("pageInfo" in value)) {
    return null;
  }
  const { pageInfo } = value;
  if (typeof pageInfo !== "object" || pageInfo === null) return null;
  if (!("hasNextPage" in pageInfo) || typeof pageInfo.hasNextPage !== "boolean") return null;
  const endCursor = "endCursor" in pageInfo ? pageInfo.endCursor : null;
  if (endCursor !== null && endCursor !== undefined && typeof endCursor !== "string") return null;
  return { products, pageInfo: { hasNextPage: pageInfo.hasNextPage, endCursor } };
}

/**
 * What the shopper reads next to Load more when it fails. `online` is `navigator.onLine`: only
 * `false` is reliable, so anything else is the general message.
 */
export function loadMoreFailureMessage(online: boolean): string {
  return online
    ? "We couldn't load more products. Please try again."
    : "You're offline. Check your connection, then try again.";
}
