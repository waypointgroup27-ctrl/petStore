import { gql, type StorefrontApi } from "@shopify/hydrogen";

import { COLLECTION_CARD_FRAGMENT } from "~/components/CollectionCard";
import { COLLECTION_PRODUCT_COUNT_LIMIT, countProbedProducts } from "~/lib/collection-count";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

export const COLLECTIONS_PAGE_SIZE = 12;

export const COLLECTIONS_QUERY = gql(
  `
    query CollectionsList($first: Int!, $after: String, $countLimit: Int!) {
      collections(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          ...CollectionCard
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
  `,
  [COLLECTION_CARD_FRAGMENT],
);

type CollectionsQueryVariables = StorefrontApi.VariablesOf<typeof COLLECTIONS_QUERY>;

export async function loadCollectionsPage({
  storefrontClient,
  request,
}: {
  storefrontClient: CachedStorefrontClient;
  request: Request;
}) {
  const url = new URL(request.url);
  const variables: CollectionsQueryVariables = {
    first: COLLECTIONS_PAGE_SIZE,
    after: url.searchParams.get("after") || null,
    countLimit: COLLECTION_PRODUCT_COUNT_LIMIT,
  };

  const { data } = await storefrontClient.graphql(COLLECTIONS_QUERY, {
    variables,
    cache: CATALOGUE_CACHE,
  });

  // Up to 100 product ids per collection stay here; each card gets just its count.
  const nodes = (data?.collections.nodes ?? []).map(({ productCountProbe, ...collection }) => ({
    ...collection,
    productCount: countProbedProducts(productCountProbe),
  }));

  return {
    collections: {
      nodes,
      pageInfo: data?.collections.pageInfo ?? { hasNextPage: false, endCursor: null },
    },
    origin: url.origin,
  };
}
