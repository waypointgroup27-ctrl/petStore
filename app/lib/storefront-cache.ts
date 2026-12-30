// Cache strategies for Storefront API queries, one per kind of data. Every
// `storefrontClient.graphql()` call passes one: the client caches nothing without it.
// ENGINEERING.md §9 lists which query uses which, why, and why no entry can leak
// between buyers. Nothing here is set in Shopify admin.
import { Cache } from "@shopify/hydrogen";

/**
 * Prices and stock (product, collection and search pages, `/collections`, recently viewed,
 * and the homepage, whose query also returns product cards): fresh for 1 second, then
 * served stale for up to 9 more while it refreshes. Hydrogen's `Cache.short()`.
 */
export const CATALOGUE_CACHE = Object.freeze(Cache.short());

/**
 * Content merchants edit in admin (pages, and the list of pages in the sitemap):
 * fresh for 60 seconds, so an edit reaches shoppers about a minute later. After that, for
 * up to 10 minutes, the first request still gets the old copy while it refreshes in the
 * background.
 */
export const CONTENT_CACHE = Object.freeze(
  Cache({ maxAge: 60, staleWhileRevalidate: { minutes: 10 } }),
);

/**
 * Shop settings, menus and policies, which rarely change: fresh for 1 hour, then served
 * stale for up to 23 more while it refreshes. Hydrogen's `Cache.long()`.
 */
export const SHOP_CACHE = Object.freeze(Cache.long());
