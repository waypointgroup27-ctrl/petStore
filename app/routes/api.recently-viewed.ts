// Product cards for the "Recently viewed" row on product pages. The browser keeps
// the handles in localStorage and asks this route for card data in that order.
import { gql } from "@shopify/hydrogen";

import { PRODUCT_CARD_FRAGMENT } from "~/components/ProductCard";
import { storefrontClientContext } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

import type { Route } from "./+types/api.recently-viewed";

const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{0,254}$/;

const RECENT_QUERY = gql(
  `
    query RecentlyViewed($query: String!, $first: Int!) {
      products(first: $first, query: $query) {
        nodes {
          ...ProductCard
        }
      }
    }
  `,
  [PRODUCT_CARD_FRAGMENT],
);

export async function loader({ context, request }: Route.LoaderArgs) {
  const handles = (new URL(request.url).searchParams.get("handles") ?? "")
    .split(",")
    .map((handle) => handle.trim().toLowerCase())
    .filter((handle) => HANDLE_PATTERN.test(handle))
    .slice(0, 8);

  if (handles.length === 0) return { products: [] };

  const storefrontClient = context.get(storefrontClientContext);
  const { data } = await storefrontClient.graphql(RECENT_QUERY, {
    variables: {
      first: handles.length,
      query: handles.map((handle) => `handle:${handle}`).join(" OR "),
    },
    cache: CATALOGUE_CACHE,
  });

  const byHandle = new Map(
    (data?.products.nodes ?? []).map((product) => [product.handle, product]),
  );
  return { products: handles.flatMap((handle) => byHandle.get(handle) ?? []) };
}
