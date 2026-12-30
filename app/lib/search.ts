import { gql, parseCollectionParams, type StorefrontApi } from "@shopify/hydrogen";
import { redirect } from "react-router";

import type { BrowseFilter } from "~/components/CollectionBrowse";
import { PRODUCT_CARD_FRAGMENT } from "~/components/ProductCard";
import {
  isOnSale,
  listingFilters,
  SALE_FACTS_FRAGMENT,
  SALE_PRODUCT_LIMIT,
  splitSaleFilter,
} from "~/lib/listing-filters";
import { missingRecordResponse } from "~/lib/missing-record";
import { settlePriceParams, unpricedVariables, withFullPriceRange } from "~/lib/price-range";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

export const SEARCH_PAGE_SIZE = 9;

export const SEARCH_QUERY = gql(
  `
    query SearchPage(
      $term: String!
      $first: Int!
      $after: String
      $sortKey: SearchSortKeys
      $reverse: Boolean
      $productFilters: [ProductFilter!]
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
      search(
        query: $term
        types: [PRODUCT]
        first: $first
        after: $after
        sortKey: $sortKey
        reverse: $reverse
        productFilters: $productFilters
      ) {
        totalCount
        productFilters {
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
          __typename
          ... on Product {
            ...ProductCard
          }
        }
      }
      # The price range whatever price is picked, for the slider (lib/price-range.ts).
      unpriced: search(
        query: $term
        types: [PRODUCT]
        first: 1
        productFilters: $filtersButPrice
        sortKey: PRICE
      ) @include(if: $withPriceRange) {
        nodes {
          __typename
          ... on Product {
            priceRange {
              minVariantPrice {
                amount
              }
            }
          }
        }
        productFilters {
          type
          values {
            input
          }
        }
      }
      # To find and count what's on sale (lib/listing-filters.ts).
      saleFacts: search(
        query: $term
        types: [PRODUCT]
        first: $saleLimit
        productFilters: $saleFilters
      ) @include(if: $withPriceRange) {
        nodes {
          __typename
          ... on Product {
            ...SaleFacts
          }
        }
      }
    }
  `,
  [PRODUCT_CARD_FRAGMENT, SALE_FACTS_FRAGMENT],
);

type SearchQueryResult = StorefrontApi.ResultOf<typeof SEARCH_QUERY>;
type SearchQueryVariables = StorefrontApi.VariablesOf<typeof SEARCH_QUERY>;
type SearchNode = SearchQueryResult["search"]["nodes"][number];
type SearchProductNode = Extract<SearchNode, { __typename: "Product" }>;
type SearchPageInfo = SearchQueryResult["search"]["pageInfo"];
type SearchCurrencyCode = SearchQueryResult["shop"]["paymentSettings"]["currencyCode"];

/** "26 results found for “dog”". `total` is every match, not just the page that's loaded. */
export function searchCountText(total: number, term: string): string {
  return `${total} ${total === 1 ? "result" : "results"} found for “${term}”`;
}

type SearchPageEmptyData = {
  performed: false;
  searchTerm: string;
  products: [];
  availableFilters: [];
  pageInfo: { hasNextPage: false; endCursor: null };
  currencyCode: null;
  totalCount: 0;
  dataSearch: string;
  origin: string;
};

type SearchPagePerformedData = {
  performed: true;
  searchTerm: string;
  products: SearchProductNode[];
  availableFilters: BrowseFilter[];
  pageInfo: SearchPageInfo;
  currencyCode: SearchCurrencyCode;
  totalCount: number;
  dataSearch: string;
  origin: string;
};

export type SearchPageData = SearchPageEmptyData | SearchPagePerformedData;

export async function loadSearchPage({
  storefrontClient,
  request,
  loadMore = false,
}: {
  storefrontClient: CachedStorefrontClient;
  request: Request;
  /** Only the products are wanted: leave out the slider's full range. */
  loadMore?: boolean;
}): Promise<SearchPageData> {
  const url = new URL(request.url);
  const searchTerm = (url.searchParams.get("q") ?? "").trim();

  if (!searchTerm) {
    return {
      performed: false,
      searchTerm,
      products: [],
      availableFilters: [],
      pageInfo: { hasNextPage: false, endCursor: null },
      currencyCode: null,
      totalCount: 0,
      dataSearch: url.searchParams.toString(),
      origin: url.origin,
    };
  }

  const settled = settlePriceParams(url.searchParams);
  if (settled) throw redirect(`${url.pathname}?${settled}`);
  const browse = parseCollectionParams(url.searchParams);
  const { onSale, filters, saleFilters, active } = splitSaleFilter(browse.filters);
  // Sale products come all at once: they're picked out here, so Shopify can't page them.
  const after = onSale ? undefined : url.searchParams.get("after") || undefined;
  const sortKey = browse.sortKey === "PRICE" ? "PRICE" : "RELEVANCE";

  const variables: SearchQueryVariables = {
    term: searchTerm,
    first: onSale ? SALE_PRODUCT_LIMIT : SEARCH_PAGE_SIZE,
    after,
    productFilters: filters,
    sortKey,
    reverse: sortKey === "PRICE" ? browse.reverse || undefined : undefined,
    ...unpricedVariables(active, loadMore),
    saleFilters,
    saleLimit: SALE_PRODUCT_LIMIT,
  };

  const { data, errors } = await storefrontClient.graphql(SEARCH_QUERY, {
    variables,
    cache: CATALOGUE_CACHE,
  });

  // Logs Shopify's messages only, never the search term.
  if (!data?.search) throw missingRecordResponse("Search", errors, { after });

  const products = data.search.nodes.filter(
    (node): node is SearchProductNode =>
      node.__typename === "Product" && (!onSale || isOnSale(node)),
  );

  const cheapest = data.unpriced?.nodes[0];

  return {
    performed: true,
    searchTerm,
    products,
    availableFilters: listingFilters({
      filters: withFullPriceRange(
        data.search.productFilters,
        data.unpriced?.productFilters,
        cheapest?.__typename === "Product" ? cheapest.priceRange.minVariantPrice.amount : undefined,
      ),
      products: (data.saleFacts?.nodes ?? []).filter((node) => node.__typename === "Product"),
      active,
      onSale,
    }),
    pageInfo: onSale ? { hasNextPage: false, endCursor: null } : data.search.pageInfo,
    currencyCode: data.shop.paymentSettings.currencyCode,
    totalCount: onSale ? products.length : data.search.totalCount,
    dataSearch: url.searchParams.toString(),
    origin: url.origin,
  };
}
