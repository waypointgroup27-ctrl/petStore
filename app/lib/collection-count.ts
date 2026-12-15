// Product counts on the collection cards at /collections. The Storefront API has no
// product count, so the loader counts the ids of a collection's first products on the
// server and sends the browser only the number. Collections are tag-driven smart
// collections in Shopify admin (Products › Collections).

/** The most products a card counts exactly. A collection with more shows "100+ products". */
export const COLLECTION_PRODUCT_COUNT_LIMIT = 100;

/** A `products(first: COLLECTION_PRODUCT_COUNT_LIMIT)` selection of ids. */
export type ProductCountProbe = {
  nodes: readonly unknown[];
  pageInfo: { hasNextPage: boolean };
};

/**
 * The number of products the probe found. Past the limit the exact number is unknown, so it
 * returns a lower bound one above the limit, which `formatProductCount` shows as "100+".
 */
export function countProbedProducts(probe: ProductCountProbe): number {
  return probe.pageInfo.hasNextPage ? probe.nodes.length + 1 : probe.nodes.length;
}

/** The bare number for a tight space: "12", or "100+" past the limit. */
export function shortProductCount(count: number): string {
  return count > COLLECTION_PRODUCT_COUNT_LIMIT
    ? `${COLLECTION_PRODUCT_COUNT_LIMIT}+`
    : String(count);
}

/** "1 product", "12 products", or "100+ products" past the limit. */
export function formatProductCount(count: number): string {
  if (count > COLLECTION_PRODUCT_COUNT_LIMIT) return `${COLLECTION_PRODUCT_COUNT_LIMIT}+ products`;
  return `${count} ${count === 1 ? "product" : "products"}`;
}
