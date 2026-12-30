// One product's options, variants and photos as JSON, for quick add on product cards
// (`components/QuickAddSheet.tsx`). Errors answer with their status, and the sheet then links to
// the product page instead.
import { gql } from "@shopify/hydrogen";

import { missingRecordResponse } from "~/lib/missing-record";
import { isProductHandle } from "~/lib/product-handle";
import { quickAddAnswer, type QuickAddOptions } from "~/lib/quick-add";
import { storefrontClientContext } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";

import type { Route } from "./+types/api.quick-add";

const QUICK_ADD_QUERY = gql(`
  query QuickAddProduct($handle: String!) {
    product(handle: $handle) {
      options {
        name
        optionValues {
          name
        }
      }
      images(first: 10) {
        nodes {
          url
          altText
          width
          height
        }
      }
      variants(first: 50) {
        pageInfo {
          hasNextPage
        }
        nodes {
          id
          availableForSale
          price {
            amount
            currencyCode
          }
          selectedOptions {
            name
            value
          }
          image {
            url
            altText
            width
            height
          }
        }
      }
    }
  }
`);

export async function loader({ context, params }: Route.LoaderArgs): Promise<QuickAddOptions> {
  if (!isProductHandle(params.handle)) throw new Response("Not Found", { status: 404 });
  const storefrontClient = context.get(storefrontClientContext);
  const { data, errors } = await storefrontClient.graphql(QUICK_ADD_QUERY, {
    variables: { handle: params.handle },
    cache: CATALOGUE_CACHE,
  });
  const product = data?.product;
  if (!product) throw missingRecordResponse("Product", errors);
  return quickAddAnswer(product);
}
