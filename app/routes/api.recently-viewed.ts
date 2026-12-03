// Product cards for the "Recently viewed" row on product pages. The browser keeps
// the handles in localStorage and asks this route for card data in that order.
// It never throws: a failed query answers an empty list (`lib/recently-viewed.ts`).
import { gql } from "@shopify/hydrogen";

import { PRODUCT_CARD_FRAGMENT } from "~/components/ProductCard";
import { loadRecentlyViewed, parseRecentlyViewedHandles } from "~/lib/recently-viewed";
import { storefrontClientContext } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

import type { Route } from "./+types/api.recently-viewed";

// One exact lookup per handle (see `loadRecentlyViewed`).
const RECENT_PRODUCT_QUERY = gql(
  `
    query RecentlyViewedProduct($handle: String!) {
      product(handle: $handle) {
        ...ProductCard
      }
    }
  `,
  [PRODUCT_CARD_FRAGMENT],
);

export async function loader({ context, request }: Route.LoaderArgs) {
  const handles = parseRecentlyViewedHandles(new URL(request.url).searchParams.get("handles"));
  const storefrontClient = context.get(storefrontClientContext);
  const products = await loadRecentlyViewed(handles, (variables) =>
    storefrontClient.graphql(RECENT_PRODUCT_QUERY, { variables, cache: CATALOGUE_CACHE }),
  );
  return { products };
}
