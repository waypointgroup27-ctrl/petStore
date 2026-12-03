import { gql } from "@shopify/hydrogen";
import { isRouteErrorResponse } from "react-router";

import { tidyMerchantHtml } from "~/lib/merchant-html";
import { missingRecordResponse } from "~/lib/missing-record";
import { storefrontClientContext } from "~/lib/storefront";
import { CONTENT_CACHE } from "~/lib/storefront-cache";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/page";

const PAGE_QUERY = gql(`
  query PawvenPage($handle: String!) {
    page(handle: $handle) {
      id
      title
      body
      seo {
        title
        description
      }
    }
  }
`);

export function meta({ data, error, matches }: Route.MetaArgs) {
  const shopName = getShopNameFromRootMatch(matches[0]);
  const page = data?.page;
  if (!page) {
    // The loader threw: 404 when the page doesn't exist, 503 when the query failed.
    const notFound = isRouteErrorResponse(error) && error.status === 404;
    return [
      { title: formatPageTitle(notFound ? "Page not found" : "Something went wrong", shopName) },
    ];
  }
  return [
    { title: page.seo?.title || formatPageTitle(page.title, shopName) },
    ...(page.seo?.description ? [{ name: "description", content: page.seo.description }] : []),
  ];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const handle = params.handle;
  if (!handle) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  const { data, errors } = await storefrontClient.graphql(PAGE_QUERY, {
    variables: { handle },
    cache: CONTENT_CACHE,
  });
  if (!data?.page) throw missingRecordResponse("Page", errors);

  return { page: { ...data.page, body: tidyMerchantHtml(data.page.body) } };
}

export default function PageRoute({ loaderData }: Route.ComponentProps) {
  const { page } = loaderData;

  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <article className="max-w-page px-margin mx-auto w-full py-14 md:py-24">
        <div className="mx-auto max-w-[44rem]">
          <h1 className="type-display text-on-surface mb-8 md:mb-12">{page.title}</h1>
          <div
            className="richtext pw-prose text-on-surface"
            dangerouslySetInnerHTML={{ __html: page.body }}
          />
        </div>
      </article>
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
