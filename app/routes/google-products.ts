// /google-products.xml: every product, for Google Merchant Center to read once a day. What's in it:
// lib/product-list.ts. Its address is set in Merchant Center (Settings › Data sources). Staging
// (APP_ENV=staging) has none, like the sitemap.
import { envContext, isStaging } from "~/lib/env";
import { missingRecordResponse } from "~/lib/missing-record";
import { loadProductList, productListXml, type ListedProduct } from "~/lib/product-list";
import { storefrontClientContext } from "~/lib/storefront";

import type { Route } from "./+types/google-products";

export async function loader({ context, request }: Route.LoaderArgs) {
  if (isStaging(context.get(envContext))) return new Response("Not Found", { status: 404 });

  let products: ListedProduct[];
  try {
    products = await loadProductList(context.get(storefrontClientContext));
  } catch (error) {
    // After a 503 Google keeps the list it has.
    const message = error instanceof Error ? error.message : String(error);
    return missingRecordResponse("Product list", [{ message }]);
  }

  return new Response(productListXml(new URL(request.url).origin, products), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": `public, max-age=${10 * 60}`,
    },
  });
}
