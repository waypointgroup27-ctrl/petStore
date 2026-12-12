import { gql } from "@shopify/hydrogen";

import { DocPage } from "~/components/DocPage";
import { addHeadingAnchors } from "~/lib/heading-anchors";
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

export function meta({ data, matches }: Route.MetaArgs) {
  const shopName = getShopNameFromRootMatch(matches[0]);
  const page = data?.page;
  // The loader threw (404 or 503): the ErrorBoundary renders its own <title>.
  if (!page) return [];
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

  const { html, headings } = addHeadingAnchors(tidyMerchantHtml(data.page.body));
  return { page: { ...data.page, body: html, headings } };
}

export default function PageRoute({ loaderData }: Route.ComponentProps) {
  const { page } = loaderData;
  return <DocPage title={page.title} body={page.body} headings={page.headings} />;
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
