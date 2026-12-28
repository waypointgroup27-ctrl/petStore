// The pages in /sitemap.xml (routes/sitemap.ts): the ones worth finding in a search engine.
// Products, collections, pages and policies come from Shopify admin, so a new one is listed
// without a code change. Hydrogen 2026-10 has no sitemap helper: its migration guide says to
// query the Storefront API yourself.
//
// There are no `<lastmod>` dates. They're optional, and Shopify's list gives every product the time
// of the request as its `updatedAt`. Search engines stop trusting dates that turn out to be false.
import { gql } from "@shopify/hydrogen";

import { absoluteUrl } from "~/lib/seo";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CONTENT_CACHE } from "~/lib/storefront-cache";

/** Pages this app has whatever is in admin. */
const FIXED_PATHS = ["/", "/collections", "/pages/accessibility"];

/** Shopify's built-in "Home page" collection: for theme homepages, not a page for shoppers. */
const INTERNAL_COLLECTIONS = new Set(["frontpage"]);

/**
 * The most requests for one kind of page. It stops a list that never says it has ended, and at 250
 * products a request it allows 10,000, far beyond this shop. One sitemap file may hold 50,000 URLs,
 * so past this point it's time for a sitemap index.
 */
const MAX_REQUESTS = 40;

const SITEMAP_RESOURCES_QUERY = gql(`
  query SitemapResources($type: SitemapType!, $page: Int!) {
    sitemap(type: $type) {
      resources(page: $page) {
        hasNextPage
        items {
          handle
        }
      }
    }
  }
`);

// Not `sitemap(type: COLLECTION)`, which can't say whether a collection has any products.
const SITEMAP_COLLECTIONS_QUERY = gql(`
  query SitemapCollections($after: String) {
    collections(first: 50, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        handle
        products(first: 1) {
          nodes {
            id
          }
        }
      }
    }
  }
`);

const SITEMAP_POLICIES_QUERY = gql(`
  query SitemapPolicies {
    shop {
      privacyPolicy { handle }
      termsOfService { handle }
      refundPolicy { handle }
      shippingPolicy { handle }
      subscriptionPolicy { handle }
    }
  }
`);

type QueryErrors = readonly { readonly message: string }[] | undefined;

/** The value a query was sent for. Any error fails it: half a list would look like deleted pages. */
function complete<Value>(value: Value | null | undefined, errors: QueryErrors): Value {
  if (errors?.length) throw new Error(errors.map(({ message }) => message).join("\n"));
  if (value === null || value === undefined) throw new Error("The Storefront API sent no data.");
  return value;
}

/** Every item of a list that comes a page at a time. `load` returns `next: null` on the last. */
async function everyPage<Item, Cursor>(
  first: Cursor,
  load: (cursor: Cursor) => Promise<{ items: readonly Item[]; next: Cursor | null }>,
): Promise<Item[]> {
  const all: Item[] = [];
  let cursor: Cursor | null = first;
  for (let requests = 0; cursor !== null; requests += 1) {
    if (requests === MAX_REQUESTS) throw new Error(`More than ${MAX_REQUESTS} pages in one list.`);
    const { items, next } = await load(cursor);
    all.push(...items);
    cursor = next;
  }
  return all;
}

/**
 * Products or pages. Shopify's list holds only published ones that aren't hidden from search
 * engines. A page of it can be empty before the end, so only `hasNextPage` says when to stop.
 */
async function loadResources(
  storefrontClient: CachedStorefrontClient,
  type: "PRODUCT" | "PAGE",
  base: string,
): Promise<string[]> {
  const items = await everyPage(1, async (page) => {
    const { data, errors } = await storefrontClient.graphql(SITEMAP_RESOURCES_QUERY, {
      variables: { type, page },
      cache: CONTENT_CACHE,
    });
    const resources = complete(data?.sitemap.resources, errors);
    return { items: resources.items, next: resources.hasNextPage ? page + 1 : null };
  });
  return items.map(({ handle }) => `${base}/${handle}`);
}

/** Collections with at least one product, without Shopify's internal one. */
async function loadCollections(storefrontClient: CachedStorefrontClient): Promise<string[]> {
  const nodes = await everyPage("", async (after) => {
    const { data, errors } = await storefrontClient.graphql(SITEMAP_COLLECTIONS_QUERY, {
      variables: { after: after || null },
      cache: CONTENT_CACHE,
    });
    const { nodes: items, pageInfo } = complete(data?.collections, errors);
    return { items, next: pageInfo.hasNextPage ? complete(pageInfo.endCursor, undefined) : null };
  });
  return nodes
    .filter(
      ({ handle, products }) => products.nodes.length > 0 && !INTERNAL_COLLECTIONS.has(handle),
    )
    .map(({ handle }) => `/collections/${handle}`);
}

/** The policies written in admin. An unwritten one is null here and a 404 on the site. */
async function loadPolicies(storefrontClient: CachedStorefrontClient): Promise<string[]> {
  const { data, errors } = await storefrontClient.graphql(SITEMAP_POLICIES_QUERY, {
    cache: CONTENT_CACHE,
  });
  const shop = complete(data?.shop, errors);
  return [
    shop.privacyPolicy,
    shop.termsOfService,
    shop.refundPolicy,
    shop.shippingPolicy,
    shop.subscriptionPolicy,
  ].flatMap((policy) => (policy ? [`/policies/${policy.handle}`] : []));
}

/** The path of every page for the sitemap, each once. Throws if any part can't be read. */
export async function loadSitemapPaths(
  storefrontClient: CachedStorefrontClient,
): Promise<string[]> {
  const lists = await Promise.all([
    loadCollections(storefrontClient),
    loadResources(storefrontClient, "PRODUCT", "/products"),
    loadResources(storefrontClient, "PAGE", "/pages"),
    loadPolicies(storefrontClient),
  ]);
  // A page in admin with the handle "accessibility" would repeat one of the fixed paths.
  return [...new Set([...FIXED_PATHS, ...lists.flat()])];
}

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char);
}

/** The sitemap file (https://www.sitemaps.org/protocol.html), with full URLs on `origin`. */
export function sitemapXml(origin: string, paths: readonly string[]): string {
  const urls = paths.map(
    (path) => `  <url><loc>${escapeXml(absoluteUrl(origin, path))}</loc></url>\n`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("")}</urlset>
`;
}
