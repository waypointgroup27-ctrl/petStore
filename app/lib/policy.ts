// Shop policies, written in Shopify admin under Settings › Policies. Shopify gives each kind
// of policy a fixed handle, so the policy page can fetch just the one it shows.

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
