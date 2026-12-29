// Loads the cards on /collections: every collection with something to sell. Collections are smart
// collections in Shopify admin (Products › Collections), so a new one shows here by itself, and an
// empty one appears once a product gets its tag.
import { gql, type StorefrontApi } from "@shopify/hydrogen";

import { COLLECTION_CARD_FRAGMENT } from "~/components/CollectionCard";
import { COLLECTION_PRODUCT_COUNT_LIMIT, countProbedProducts } from "~/lib/collection-count";
import { missingRecordResponse } from "~/lib/missing-record";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

/** Collections asked for in one request. The page loops until it has them all. */
export const COLLECTIONS_PER_REQUEST = 50;

/** A stop for the loop, far above what the shop has, so a bad cursor can't make it run for ever. */
const MAX_REQUESTS = 5;

/** Shopify makes this collection ("Home page") for its own themes. It isn't one to shop. */
export const INTERNAL_COLLECTION_HANDLE = "frontpage";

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
type CollectionsQueryNode = StorefrontApi.ResultOf<
  typeof COLLECTIONS_QUERY
>["collections"]["nodes"][number];

/** Every collection that has products, in Shopify's order. A failed query is a 503, not a gap. */
export async function loadCollectionsPage({
  storefrontClient,
  request,
}: {
  storefrontClient: CachedStorefrontClient;
  request: Request;
}) {
  const found: CollectionsQueryNode[] = [];
  let after: string | null = null;

  for (let requests = 0; requests < MAX_REQUESTS; requests += 1) {
    const variables: CollectionsQueryVariables = {
      first: COLLECTIONS_PER_REQUEST,
      after,
      countLimit: COLLECTION_PRODUCT_COUNT_LIMIT,
    };
    const { data, errors } = await storefrontClient.graphql(COLLECTIONS_QUERY, {
      variables,
      cache: CATALOGUE_CACHE,
    });
    if (!data?.collections) throw missingRecordResponse("Collections", errors);

    found.push(...data.collections.nodes);
    const { hasNextPage, endCursor } = data.collections.pageInfo;
    if (!hasNextPage || !endCursor) break;
    after = endCursor;
  }

  // Up to 100 product ids per collection stay here; each card gets just its count.
  const collections = found
    .map(({ productCountProbe, ...collection }) => ({
      ...collection,
      productCount: countProbedProducts(productCountProbe),
    }))
    .filter(
      ({ handle, productCount }) => productCount > 0 && handle !== INTERNAL_COLLECTION_HANDLE,
    );

  return { collections, origin: new URL(request.url).origin };
}
