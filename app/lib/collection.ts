import { gql, parseCollectionParams, type StorefrontApi } from "@shopify/hydrogen";
import { redirect } from "react-router";

import { COLLECTION_CARD_FRAGMENT } from "~/components/CollectionCard";
import { PRODUCT_CARD_FRAGMENT } from "~/components/ProductCard";
import { COLLECTION_PRODUCT_COUNT_LIMIT, countProbedProducts } from "~/lib/collection-count";
import { findCollectionFamily } from "~/lib/collection-family";
import {
  isOnSale,
  listingFilters,
  SALE_FACTS_FRAGMENT,
  SALE_PRODUCT_LIMIT,
  splitSaleFilter,
} from "~/lib/listing-filters";
import { MAIN_MENU_HANDLE } from "~/lib/menu";
import { missingRecordResponse } from "~/lib/missing-record";
import { settlePriceParams, unpricedVariables, withFullPriceRange } from "~/lib/price-range";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

/**
 * Products per page. Above the usual 24 so a whole pet's range (about 25 today) loads at once,
 * with no Load more: on a small shop, paging hides products shoppers would otherwise scroll to.
 * 48 fills whole rows at two, three and four columns.
 */
export const COLLECTION_PAGE_SIZE = 48;

export const COLLECTION_QUERY = gql(
  `
    query CollectionPage(
      $handle: String!
      $first: Int!
      $after: String
      $sortKey: ProductCollectionSortKeys
      $reverse: Boolean
      $filters: [ProductFilter!]
      $withPriceRange: Boolean!
      $filtersButPrice: [ProductFilter!]
      $saleFilters: [ProductFilter!]
      $saleLimit: Int!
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
        # The price range whatever price is picked, for the slider (lib/price-range.ts).
        unpriced: products(first: 1, filters: $filtersButPrice, sortKey: PRICE)
          @include(if: $withPriceRange) {
          nodes {
            priceRange {
              minVariantPrice {
                amount
              }
            }
          }
          filters {
            type
            values {
              input
            }
          }
        }
        # To find and count what's on sale (lib/listing-filters.ts).
        saleFacts: products(first: $saleLimit, filters: $saleFilters)
          @include(if: $withPriceRange) {
          nodes {
            ...SaleFacts
          }
        }
      }
    }
  `,
  [PRODUCT_CARD_FRAGMENT, SALE_FACTS_FRAGMENT],
);

/**
 * The main menu's collections, to build a collection's family: the category links, their
 * counts, and which to hide because they have no products yet.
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
              image {
                url
                altText
                width
                height
              }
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
          items {
            title
            resource {
              ... on Collection {
                ...CollectionCard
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
  // Up to 100 product ids per collection stay on the server; the page gets the count.
  const items = (data?.menu?.items ?? []).map((parent) => ({
    title: parent.title,
    resource:
      parent.resource && "productCountProbe" in parent.resource
        ? {
            handle: parent.resource.handle,
            image: parent.resource.image ?? null,
            productCount: countProbedProducts(parent.resource.productCountProbe),
          }
        : null,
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
  loadMore = false,
}: {
  storefrontClient: CachedStorefrontClient;
  handle: string;
  request: Request;
  /** Only the products are wanted: leave out the menu family and the slider's full range. */
  loadMore?: boolean;
}) {
  const url = new URL(request.url);
  const settled = settlePriceParams(url.searchParams);
  if (settled) throw redirect(`${url.pathname}?${settled}`);
  const browse = parseCollectionParams(url.searchParams);
  const { onSale, filters, saleFilters, active } = splitSaleFilter(browse.filters);
  // Sale products come all at once: they're picked out here, so Shopify can't page them.
  const after = onSale ? undefined : url.searchParams.get("after") || undefined;

  const variables: CollectionQueryVariables = {
    handle,
    first: onSale ? SALE_PRODUCT_LIMIT : COLLECTION_PAGE_SIZE,
    after,
    filters,
    sortKey: browse.sortKey,
    reverse: browse.reverse || undefined,
    ...unpricedVariables(active, loadMore),
    saleFilters,
    saleLimit: SALE_PRODUCT_LIMIT,
  };

  const [{ data, errors }, family] = await Promise.all([
    storefrontClient.graphql(COLLECTION_QUERY, { variables, cache: CATALOGUE_CACHE }),
    loadMore ? null : loadCollectionFamily(storefrontClient, handle),
  ]);

  if (!data?.collection) throw missingRecordResponse("Collection", errors, { after });

  // The first two stay on the server: only the slider's scale and the filters' counts need them.
  const { unpriced, saleFacts, products: listing, ...collection } = data.collection;

  return {
    collection,
    products: onSale ? listing.nodes.filter(isOnSale) : listing.nodes,
    availableFilters: listingFilters({
      filters: withFullPriceRange(
        listing.filters,
        unpriced?.filters,
        unpriced?.nodes[0]?.priceRange.minVariantPrice.amount,
      ),
      products: saleFacts?.nodes ?? [],
      active,
      onSale,
      handle: collection.handle,
    }),
    pageInfo: onSale ? { hasNextPage: false, endCursor: null } : listing.pageInfo,
    currencyCode: data.shop.paymentSettings.currencyCode,
    family,
    dataSearch: url.searchParams.toString(),
    origin: url.origin,
  };
}
