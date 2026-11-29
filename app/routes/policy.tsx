import { gql } from "@shopify/hydrogen";

import { storefrontClientContext } from "~/lib/storefront";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/policy";

const POLICIES_QUERY = gql(`
  query PawvenPolicies {
    shop {
      privacyPolicy { ...PolicyFields }
      termsOfService { ...PolicyFields }
      refundPolicy { ...PolicyFields }
      shippingPolicy { ...PolicyFields }
      subscriptionPolicy { id title handle body }
    }
  }

  fragment PolicyFields on ShopPolicy {
    id
    title
    handle
    body
  }
`);

export function meta({ data, matches }: Route.MetaArgs) {
  const shopName = getShopNameFromRootMatch(matches[0]);
  return [{ title: formatPageTitle(data?.policy.title ?? "Policy", shopName) }];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const storefrontClient = context.get(storefrontClientContext);
  const { data } = await storefrontClient.graphql(POLICIES_QUERY);
  const shop = data?.shop;
  const policy = [
    shop?.privacyPolicy,
    shop?.termsOfService,
    shop?.refundPolicy,
    shop?.shippingPolicy,
    shop?.subscriptionPolicy,
  ].find((candidate) => candidate?.handle === params.handle);

  // Policies that haven't been written in admin don't exist; show a real 404.
  if (!policy) throw new Response("Not Found", { status: 404 });
  return { policy: { title: policy.title, body: policy.body } };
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
