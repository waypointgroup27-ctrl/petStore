import { gql } from "@shopify/hydrogen";

import { DocPage } from "~/components/DocPage";
import { addHeadingAnchors } from "~/lib/heading-anchors";
import { tidyMerchantHtml } from "~/lib/merchant-html";
import { metaDescription } from "~/lib/meta-description";
import { missingRecordResponse } from "~/lib/missing-record";
import { policyQueryFlags } from "~/lib/policy";
import { pageMeta } from "~/lib/seo";
import { storefrontClientContext } from "~/lib/storefront";
import { SHOP_CACHE } from "~/lib/storefront-cache";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/policy";

// The `@include` flags (from `policyQueryFlags`) select the one policy the page shows.
const POLICY_QUERY = gql(`
  query PawvenPolicy(
    $privacy: Boolean!
    $terms: Boolean!
    $refund: Boolean!
    $shipping: Boolean!
    $subscription: Boolean!
  ) {
    shop {
      privacyPolicy @include(if: $privacy) { ...PolicyFields }
      termsOfService @include(if: $terms) { ...PolicyFields }
      refundPolicy @include(if: $refund) { ...PolicyFields }
      shippingPolicy @include(if: $shipping) { ...PolicyFields }
      subscriptionPolicy @include(if: $subscription) { title handle body }
    }
  }

  fragment PolicyFields on ShopPolicy {
    title
    handle
    body
  }
`);

export function meta({ data, error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error || !data) return [];
  const { policy } = data;
  return pageMeta({
    rootMatch: matches[0],
    path: `/policies/${policy.handle}`,
    title: policy.title,
    description:
      data.description ?? `The ${policy.title} of ${getShopNameFromRootMatch(matches[0])}.`,
  });
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const flags = policyQueryFlags(params.handle);
  if (!flags) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  const { data, errors } = await storefrontClient.graphql(POLICY_QUERY, {
    variables: flags,
    cache: SHOP_CACHE,
  });
  const shop = data?.shop;
  const policy = [
    shop?.privacyPolicy,
    shop?.termsOfService,
    shop?.refundPolicy,
    shop?.shippingPolicy,
    shop?.subscriptionPolicy,
  ].find((candidate) => candidate?.handle === params.handle);

  // A policy that hasn't been written in admin doesn't exist: 404. A failed query: 503.
  if (!policy) throw missingRecordResponse("Policy", errors);
  const { html, headings } = addHeadingAnchors(tidyMerchantHtml(policy.body));
  return {
    policy: { handle: policy.handle, title: policy.title, body: html, headings },
    description: metaDescription({ html }),
  };
}

export default function PolicyRoute({ loaderData }: Route.ComponentProps) {
  const { policy } = loaderData;
  return <DocPage title={policy.title} body={policy.body} headings={policy.headings} />;
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
