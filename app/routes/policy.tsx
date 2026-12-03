import { gql } from "@shopify/hydrogen";

import { tidyMerchantHtml } from "~/lib/merchant-html";
import { missingRecordResponse } from "~/lib/missing-record";
import { policyQueryFlags } from "~/lib/policy";
import { storefrontClientContext } from "~/lib/storefront";
import { SHOP_CACHE } from "~/lib/storefront-cache";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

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

export function meta({ data, matches }: Route.MetaArgs) {
  // The loader threw: the ErrorBoundary renders its own <title>.
  if (!data) return [];
  return [{ title: formatPageTitle(data.policy.title, getShopNameFromRootMatch(matches[0])) }];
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
  return { policy: { title: policy.title, body: tidyMerchantHtml(policy.body) } };
}

export default function PolicyRoute({ loaderData }: Route.ComponentProps) {
  const { policy } = loaderData;

  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <article className="max-w-page px-margin mx-auto w-full py-14 md:py-24">
        <div className="mx-auto max-w-[44rem]">
          <h1 className="type-display text-on-surface mb-8 md:mb-12">{policy.title}</h1>
          <div
            className="richtext pw-prose text-on-surface"
            dangerouslySetInnerHTML={{ __html: policy.body }}
          />
        </div>
      </article>
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
