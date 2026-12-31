import { createContext } from "react-router";

export type Env = {
  MOCK_SHOP?: string;
  PRIVATE_STOREFRONT_API_TOKEN?: string;
  PUBLIC_CHECKOUT_DOMAIN?: string;
  PUBLIC_STORE_DOMAIN?: string;
  PUBLIC_STOREFRONT_ID?: string;
  PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID?: string;
  SESSION_SECRET?: string;
  SHOP_ID?: string;
  /**
   * Which deployment this is. Set to `staging` (Staging environment only) in Shopify admin's
   * Hydrogen environment variables; unset elsewhere. See docs/resilience-and-staging.md §2d.
   */
  APP_ENV?: string;
  /** Usage counting (docs/usage.md): the collector's address, and this shop's key there. */
  USAGE_ENDPOINT?: string;
  USAGE_KEY?: string;
  /** `on` to follow the journeys of shoppers who accept analytics cookies. */
  USAGE_JOURNEYS?: string;
};

export const envContext = createContext<Env>();

/**
 * True on the staging deployment, which reads the production store: anything that writes to
 * real customers or orders must check this first. Case and surrounding spaces are ignored, so a
 * value typed in admin as "Staging " still switches those writes off.
 */
export function isStaging(env: Pick<Env, "APP_ENV">): boolean {
  return env.APP_ENV?.trim().toLowerCase() === "staging";
}
