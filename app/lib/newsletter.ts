// Newsletter sign-up rules shared by the footer form (`components/NewsletterForm.tsx`) and the
// `api/newsletter` action (`lib/newsletter.server.ts`): input checks, abuse checks, the Admin API
// customer search, the consent decision and the copy. Pure, with no secrets, so it runs in the
// browser, the worker and `node:test`. Nothing here is edited in Shopify admin.
import { isCrossSiteRequest } from "~/lib/cross-site";

/** What the action answers with (as JSON), and what the form shows. */
export type NewsletterResult = { ok: boolean; message: string };

export const NEWSLETTER_ENDPOINT = "/api/newsletter";
export const NEWSLETTER_EMAIL_FIELD = "email";
/** Honeypot input: hidden from people and assistive tech, but naive bots fill every field. */
export const NEWSLETTER_HONEYPOT_FIELD = "website";
/** How long the form waits for the action before telling the shopper to try again. */
export const NEWSLETTER_TIMEOUT_MS = 15_000;
/**
 * How long the server may spend on one sign-up's Admin API calls, all of them together: a search,
 * then a create or a consent update. Shorter than `NEWSLETTER_TIMEOUT_MS`, so the server answers
 * before the form gives up, and the form's "try again" is rarely wrong. It can't be never: a write
 * Shopify has already received still lands after the server stops waiting. Trying again is then
 * harmless, because a pending customer is left as they are.
 */
export const NEWSLETTER_SERVER_BUDGET_MS = 12_000;

/**
 * Every message the sign-up can show. `accepted` is deliberately the same whether or not the
 * address already belongs to a customer, so the form can't be used to find out who has an account.
 */
export const NEWSLETTER_MESSAGES = {
  accepted:
    "Thank you. If you're not already on our list, we've emailed you a link to confirm your subscription.",
  invalidEmail: "Please enter a valid email address.",
  crossSite: "Please sign up using the form on our website.",
  staging: "Sign-up is turned off on staging.",
  unavailable: "Sign-up isn't available just yet. Please check back soon.",
  failed: "Something went wrong. Please try again in a moment.",
  offline:
    "You're offline. Your email is still here: press Subscribe again when you're back online.",
  timeout: "That took too long. Please press Subscribe to try again.",
  network: "We couldn't reach the shop just now. Please press Subscribe to try again.",
} as const;

// RFC 5321 limits.
const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_PART_LENGTH = 64;
// The WHATWG grammar browsers use for `type="email"`, lower case only because the address is
// normalised first, and with at least one dot in the domain. It has no spaces, quotes,
// backslashes, colons or brackets, so an accepted address can't change an Admin API search.
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * The submitted email, trimmed and lower-cased, or `null` if it isn't a usable address.
 * Takes `unknown` because a form field can be missing, a string or a `File`.
 */
export function normaliseEmail(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_EMAIL_LENGTH * 2) return null;
  const email = value.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH) return null;
  if (email.indexOf("@") > MAX_LOCAL_PART_LENGTH) return null;
  return EMAIL_PATTERN.test(email) ? email : null;
}

/**
 * True when a sign-up POST came from a page on this site. It refuses everything
 * `isCrossSiteRequest` refuses, so other sites can't post sign-ups through a visitor's browser.
 * Unlike that shared check, it also refuses a request with neither `Origin` nor `Sec-Fetch-Site`:
 * every current browser sends one of them on a POST, so such a request is a script, and this
 * public write endpoint has no use for scripts. Scripts can still forge the headers, which is
 * why the honeypot exists and why rate limiting is listed as a known gap.
 */
export function isSignupFromThisSite(request: Request): boolean {
  if (isCrossSiteRequest(request)) return false;
  return request.headers.has("Origin") || request.headers.has("Sec-Fetch-Site");
}

/**
 * True when the honeypot field has anything in it (or isn't text at all). People can't see or
 * reach it, so only bots fill it. A missing field counts as empty, so a page rendered before
 * this field existed still works.
 */
export function isHoneypotFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  return typeof value !== "string" || value.length > 0;
}

/**
 * Admin API `customers` search string for one address. `email` is a tokenised search field, so
 * shopify.dev says to quote the address for an exact match. Any `\` or `"` is backslash-escaped
 * so input can never close the phrase and add search terms of its own.
 */
export function customerEmailSearchQuery(email: string): string {
  return `email:"${email.replace(/["\\]/g, (char) => `\\${char}`)}"`;
}

/** One customer from the Admin API search, already validated. */
export type CustomerSearchNode = {
  id: string;
  emailAddress: string | null;
  marketingState: string | null;
};

/** The customer whose address is exactly the one submitted. */
export type CustomerMatch = { id: string; marketingState: string | null };

/**
 * The search result whose address equals `email` (case-insensitively), or `null`. A tokenised
 * search can return near misses, and a near miss must never have its consent changed.
 */
export function findExactCustomer(
  customers: readonly CustomerSearchNode[],
  email: string,
): CustomerMatch | null {
  const match = customers.find(
    (customer) => customer.emailAddress?.trim().toLowerCase() === email.trim().toLowerCase(),
  );
  return match ? { id: match.id, marketingState: match.marketingState } : null;
}

/**
 * What to do with a sign-up:
 * - `create`: no customer has this address. Create one, pending confirmation.
 * - `request-confirmation`: a customer exists and isn't subscribed (never was, or unsubscribed).
 *   Mark them pending. They only become subscribed if they confirm from their inbox, so nobody
 *   who unsubscribed is ever put back on the list by someone else typing their address.
 * - `none`: already subscribed, already pending (don't send another confirmation), or a state
 *   Shopify sets itself (`INVALID`, `REDACTED`) or one this code doesn't know.
 */
export type ConsentDecision =
  | { action: "create" }
  | { action: "request-confirmation"; customerId: string }
  | { action: "none" };

/** Decides the consent change for a sign-up from the matching customer, if any. */
export function decideConsent(customer: CustomerMatch | null): ConsentDecision {
  if (!customer) return { action: "create" };
  switch (customer.marketingState) {
    case "NOT_SUBSCRIBED":
    case "UNSUBSCRIBED":
      return { action: "request-confirmation", customerId: customer.id };
    default:
      return { action: "none" };
  }
}

/** Admin API `CustomerEmailMarketingConsentInput` for a double opt-in sign-up. */
export type PendingConsent = {
  marketingState: "PENDING";
  marketingOptInLevel: "CONFIRMED_OPT_IN";
  consentUpdatedAt: string;
};

/**
 * Consent for a sign-up made at `now`: pending, with confirmed (double) opt-in. Never
 * `SUBSCRIBED`: Shopify moves the customer there only when they confirm by email.
 */
export function pendingConsent(now: Date): PendingConsent {
  return {
    marketingState: "PENDING",
    marketingOptInLevel: "CONFIRMED_OPT_IN",
    consentUpdatedAt: now.toISOString(),
  };
}

/** The action's JSON body, validated, or `null` if it isn't a `NewsletterResult`. */
export function parseNewsletterResult(value: unknown): NewsletterResult | null {
  if (typeof value !== "object" || value === null) return null;
  if (!("ok" in value) || !("message" in value)) return null;
  const { ok, message } = value;
  if (typeof ok !== "boolean" || typeof message !== "string" || message === "") return null;
  return { ok, message };
}

/** Why a submit failed before the action could answer. */
export type NewsletterFailure = "offline" | "timeout" | "network" | "server";

/**
 * Classifies a failed `fetch` (or an unreadable answer). `online` is `navigator.onLine`: `false`
 * is reliable, `true` doesn't prove a connection, so a `TypeError` while "online" is a network
 * failure, not "offline".
 */
export function classifyNewsletterFailure(error: unknown, online: boolean): NewsletterFailure {
  if (!online) return "offline";
  if (typeof error === "object" && error !== null && "name" in error) {
    if (error.name === "TimeoutError") return "timeout";
    if (error.name === "TypeError") return "network";
  }
  return "server";
}

/** The message shown next to the form for a failed submit. */
export function newsletterFailureMessage(failure: NewsletterFailure): string {
  switch (failure) {
    case "offline":
      return NEWSLETTER_MESSAGES.offline;
    case "timeout":
      return NEWSLETTER_MESSAGES.timeout;
    case "network":
      return NEWSLETTER_MESSAGES.network;
    case "server":
      return NEWSLETTER_MESSAGES.failed;
  }
}
