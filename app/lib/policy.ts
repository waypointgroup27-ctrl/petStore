// Shop policies, written in Shopify admin under Settings › Policies. Shopify gives each kind
// of policy a fixed handle, so the policy page can fetch just the one it shows. A policy with no
// text in admin doesn't exist: its page is a 404, so nothing may link to it. The helpers below take
// the root loader's `policies` (the ones that exist), so a link comes back once its policy is written.
import type { NavItem } from "~/lib/menu";

type PolicyFlag = "privacy" | "terms" | "refund" | "shipping" | "subscription";

/** The policy query's `@include` variables: `true` only for the policy to fetch. */
export type PolicyQueryFlags = Record<PolicyFlag, boolean>;

const POLICY_FLAGS = new Map<string, PolicyFlag>([
  ["privacy-policy", "privacy"],
  ["terms-of-service", "terms"],
  ["refund-policy", "refund"],
  ["shipping-policy", "shipping"],
  ["subscription-policy", "subscription"],
]);

/**
 * The `@include` variables that fetch only the policy with this handle, or `null` for a handle
 * Shopify never gives a policy (the page is then a 404 without a query).
 */
export function policyQueryFlags(handle: string): PolicyQueryFlags | null {
  const wanted = POLICY_FLAGS.get(handle);
  if (!wanted) return null;
  return {
    privacy: wanted === "privacy",
    terms: wanted === "terms",
    refund: wanted === "refund",
    shipping: wanted === "shipping",
    subscription: wanted === "subscription",
  };
}

type PublishedPolicies = readonly { handle: string }[];

function policyExists(policies: PublishedPolicies, handle: string): boolean {
  return policies.some((policy) => policy.handle === handle);
}

/**
 * A menu without its links to policies that don't exist. Any items under such a link take its
 * place, so they aren't lost with it.
 */
export function withoutMissingPolicies(
  menu: readonly NavItem[],
  policies: PublishedPolicies,
): NavItem[] {
  return menu.flatMap((item) => {
    const items = withoutMissingPolicies(item.items, policies);
    const handle = item.external ? undefined : /^\/policies\/([^/?#]+)/.exec(item.to)?.[1];
    return handle && !policyExists(policies, handle) ? items : [{ ...item, items }];
  });
}

const RETURNS_POLICY = { to: "/policies/refund-policy", text: "returns & refunds" };
const DELIVERY_POLICY = { to: "/policies/shipping-policy", text: "delivery information" };

/** What the product page can say about delivery and returns, given the policies that exist. */
export function deliveryAndReturns(policies: PublishedPolicies): {
  /** The heading: it only promises something about returns when there's a policy to read. */
  title: string;
  /** Where "Read our returns policy" goes, or `null` to leave that line out. */
  returnsPolicy: string | null;
  /** The pages "For full details, see our …" names. Empty: leave the sentence out. */
  pages: { to: string; text: string }[];
} {
  const returns = policyExists(policies, "refund-policy");
  const delivery = policyExists(policies, "shipping-policy");
  return {
    title: returns ? "Delivery & returns" : "Delivery",
    returnsPolicy: returns ? RETURNS_POLICY.to : null,
    pages: [...(delivery ? [DELIVERY_POLICY] : []), ...(returns ? [RETURNS_POLICY] : [])],
  };
}
