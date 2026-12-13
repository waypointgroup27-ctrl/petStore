import { gql, parseCollectionParams, type StorefrontApi } from "@shopify/hydrogen";
import type { ProductFilter as StorefrontApiProductFilter } from "@shopify/hydrogen/storefront-api-types";

import { COLLECTION_CARD_FRAGMENT } from "~/components/CollectionCard";
import { PRODUCT_CARD_FRAGMENT } from "~/components/ProductCard";
import { COLLECTION_PRODUCT_COUNT_LIMIT, countProbedProducts } from "~/lib/collection-count";
import { findCollectionFamily } from "~/lib/collection-family";
import { landerShowsEveryProduct } from "~/lib/collection-page";
import { MAIN_MENU_HANDLE } from "~/lib/menu";
import { missingRecordResponse } from "~/lib/missing-record";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

export const COLLECTION_PAGE_SIZE = 24;

/** How many of a lander's newest products its "New in" row shows: one row of five. */
export const LANDER_NEW_IN_COUNT = 5;

export const COLLECTION_QUERY = gql(
  `
    query CollectionPage(
      $handle: String!
      $first: Int!
      $after: String
      $sortKey: ProductCollectionSortKeys
      $reverse: Boolean
      $filters: [ProductFilter!]
      $withNewest: Boolean!
      $newestCount: Int!
    ) {
      shop {
        paymentSettings {
          currencyCode
        }
      }
      collection(handle: $handle) {
        id
        handle
        title
        description
        seo {
          title
          description
        }
        image {
          url
          altText
          width
          height
        }
        products(
          first: $first
          after: $after
          sortKey: $sortKey
          reverse: $reverse
          filters: $filters
        ) {
          filters {
            id
            label
            type
            presentation
            values {
              id
              label
              count
              input
              swatch {
                color
                image {
                  previewImage {
                    url
                    altText
                  }
                }
              }
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            ...ProductCard
          }
        }
        # A lander's "New in" row (Dogs, Cats).
        newest: products(first: $newestCount, sortKey: CREATED, reverse: true)
          @include(if: $withNewest) {
          nodes {
            ...ProductCard
          }
        }
      }
    }
  `,
  [PRODUCT_CARD_FRAGMENT],
);

/**
 * The main menu's collections, to build a collection's family: the lander tiles and which
 * sub-collection links to hide because they have no products yet.
 */
export const COLLECTION_FAMILY_QUERY = gql(
  `
    query CollectionFamily($menu: String!, $countLimit: Int!) {
      menu(handle: $menu) {
        items {
          title
          resource {
            ... on Collection {
              handle
            }
          }
          items {
            title
            resource {
              ... on Collection {
                ...CollectionCard
                # The lander's featured and wide tiles show it; cut short so a long one can't
                # stretch a tile.
                description(truncateAt: 200)
                # Only to count products: the loader turns these ids into a number.
                productCountProbe: products(first: $countLimit) {
                  nodes {
                    id
                  }
                  pageInfo {
                    hasNextPage
                  }
                }
              }
            }
          }
        }
      }
    }
  `,
  [COLLECTION_CARD_FRAGMENT],
);

type FamilyQueryResult = StorefrontApi.ResultOf<typeof COLLECTION_FAMILY_QUERY>;

/**
 * The collection's family, or null when it has none or the menu query fails: the page
 * still works without tiles, showing every sub-collection link.
 */
async function loadCollectionFamily(storefrontClient: CachedStorefrontClient, handle: string) {
  let data: FamilyQueryResult | null | undefined;
  try {
    ({ data } = await storefrontClient.graphql(COLLECTION_FAMILY_QUERY, {
      variables: { menu: MAIN_MENU_HANDLE, countLimit: COLLECTION_PRODUCT_COUNT_LIMIT },
      cache: CATALOGUE_CACHE,
    }));
  } catch {
    return null;
  }
  // Up to 100 product ids per sub-collection stay on the server; the page gets the count.
  const items = (data?.menu?.items ?? []).map((parent) => ({
    title: parent.title,
    resource:
      parent.resource && "handle" in parent.resource ? { handle: parent.resource.handle } : null,
    items: parent.items.map((child) => {
      if (!child.resource || !("productCountProbe" in child.resource)) {
        return { title: child.title, resource: null };
      }
      const { productCountProbe, ...collection } = child.resource;
      return {
        title: child.title,
        resource: { ...collection, productCount: countProbedProducts(productCountProbe) },
      };
    }),
  }));
  return findCollectionFamily(items, handle);
}

type CollectionQueryVariables = StorefrontApi.VariablesOf<typeof COLLECTION_QUERY>;

export async function loadCollectionPage({
  storefrontClient,
  handle,
  request,
  withFamily = false,
}: {
  storefrontClient: CachedStorefrontClient;
  handle: string;
  request: Request;
  /** Also load the menu family (lander tiles, hidden empty links). Pages only, not Load more. */
  withFamily?: boolean;
}) {
  const url = new URL(request.url);
  const browse = parseCollectionParams(url.searchParams);
  const after = url.searchParams.get("after") || undefined;
  // Only a page can be a lander, and only its short view shows the newest products. Whether
  // it's a lander comes from the menu query, run alongside, so a plain collection page
  // fetches them too and drops them here on the server.
  const withNewest = withFamily && !landerShowsEveryProduct(url.searchParams);

  const variables: CollectionQueryVariables = {
    handle,
    first: COLLECTION_PAGE_SIZE,
    after,
    filters:
      browse.filters.length > 0 ? (browse.filters as StorefrontApiProductFilter[]) : undefined,
    sortKey: browse.sortKey,
    reverse: browse.reverse || undefined,
    withNewest,
    newestCount: LANDER_NEW_IN_COUNT,
  };

  const [{ data, errors }, family] = await Promise.all([
    storefrontClient.graphql(COLLECTION_QUERY, { variables, cache: CATALOGUE_CACHE }),
    withFamily ? loadCollectionFamily(storefrontClient, handle) : null,
  ]);

  if (!data?.collection) throw missingRecordResponse("Collection", errors, { after });

  // Set on a lander's short view (Dogs, Cats without `?view=all`); null everywhere else,
  // and when the lander has no products, so the page shows its "Nothing here yet" listing.
  const newest =
    family?.isParent && data.collection.newest?.nodes.length ? data.collection.newest.nodes : null;
  const listing = data.collection.products;

  return {
    collection: data.collection,
    // The short view shows only `newest`, so the listing it fetched alongside stays here.
    products: newest ? [] : listing.nodes,
    availableFilters: newest ? [] : listing.filters,
    pageInfo: newest ? { hasNextPage: false, endCursor: null } : listing.pageInfo,
    currencyCode: data.shop.paymentSettings.currencyCode,
    family,
    newest,
    dataSearch: url.searchParams.toString(),
    origin: url.origin,
  };
}
