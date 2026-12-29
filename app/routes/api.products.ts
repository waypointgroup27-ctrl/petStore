// The next page of products for Load more, as JSON. The browser asks for `/api/products` plus the
// listing page's own path and query (`lib/load-more.ts`), so `/api/products/collections/dogs?after=…`
// runs the same loader as `/collections/dogs?after=…`, and `/api/products/search?q=…` as `/search`.
// Errors answer with their status (404, 502, 503, or 500 if the Storefront API is down): the
// browser shows its own message next to the button.
import { loadCollectionPage } from "~/lib/collection";
import { loadMoreSource } from "~/lib/load-more";
import { loadSearchPage } from "~/lib/search";
import { storefrontClientContext } from "~/lib/storefront";

import type { Route } from "./+types/api.products";

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const source = loadMoreSource(params["*"]);
  if (!source) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  const { products, pageInfo } =
    source.kind === "search"
      ? await loadSearchPage({ storefrontClient, request, loadMore: true })
      : await loadCollectionPage({
          storefrontClient,
          handle: source.handle,
          request,
          loadMore: true,
        });
  return { products, pageInfo };
}
