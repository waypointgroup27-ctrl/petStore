// Newsletter sign-up, server side: the `api/newsletter` action's logic. The Storefront API has
// no email-marketing mutation, so this writes customers through the Admin API with a token from
// a custom app that has the `write_customers` scope (env PRIVATE_ADMIN_API_TOKEN, set per
// environment in Shopify admin › Hydrogen › Environments and variables). Sign-ups are double
// opt-in: customers are saved as PENDING and Shopify subscribes them only when they confirm by
// email, which needs Settings › Notifications › Customer notifications › Marketing double opt-in
// switched on in Shopify admin. Also here: the per-IP rate limit, the response-time floor, and
// where a sign-up posted without JavaScript is sent back to.
import { isStaging, type Env } from "~/lib/env";
import {
  NEWSLETTER_EMAIL_FIELD,
  NEWSLETTER_ENDPOINT,
  NEWSLETTER_HONEYPOT_FIELD,
  NEWSLETTER_INPUT_ID,
  NEWSLETTER_MIN_RESPONSE_MS,
  NEWSLETTER_OUTCOME_PARAM,
  NEWSLETTER_SERVER_BUDGET_MS,
  customerEmailSearchQuery,
  decideConsent,
  findExactCustomer,
  isHoneypotFilled,
  isSignupFromThisSite,
  newsletterResult,
  newsletterStatus,
  normaliseEmail,
  pendingConsent,
  type CustomerSearchNode,
  type NewsletterOutcome,
  type NewsletterResult,
} from "~/lib/newsletter";
import { createRateLimiter, rateLimitKey, type RateLimiter } from "~/lib/rate-limit";
import { safeRedirect } from "~/lib/safe-redirect";
import { getStoreDomain } from "~/lib/shop";

/** The Admin API version the sign-up calls. */
export const ADMIN_API_VERSION = "2026-10";
// A real sign-up is a few hundred bytes. Refuse anything far bigger before parsing it.
const MAX_BODY_BYTES = 8 * 1024;

/**
 * The shopper's IP, set by Oxygen on every request (mini-oxygen sets `127.0.0.1` in development).
 * `x-forwarded-for` is not used as a fallback: a client can write it, and so pick its own key.
 */
export const BUYER_IP_HEADER = "oxygen-buyer-ip";
/** Sign-up attempts allowed per IP (per /64 for IPv6) in any `NEWSLETTER_RATE_WINDOW_MS`. */
export const NEWSLETTER_RATE_LIMIT = 5;
export const NEWSLETTER_RATE_WINDOW_MS = 10 * 60_000;
// 10,000 keys of at most 5 timestamps each: a few MB at most, of an isolate's 128 MB.
const NEWSLETTER_RATE_MAX_KEYS = 10_000;

/**
 * This isolate's sign-up counts. Best effort only (see `lib/rate-limit.ts`): it slows a naive
 * script that keeps hitting one isolate, not a script spread across isolates or addresses.
 */
const signupLimiter = createRateLimiter({
  limit: NEWSLETTER_RATE_LIMIT,
  windowMs: NEWSLETTER_RATE_WINDOW_MS,
  maxKeys: NEWSLETTER_RATE_MAX_KEYS,
});

const FIND_CUSTOMERS = `
  query NewsletterFindCustomer($query: String!) {
    customers(first: 5, query: $query) {
      nodes {
        id
        defaultEmailAddress { emailAddress marketingState }
      }
    }
  }
`;

const CREATE_CUSTOMER = `
  mutation NewsletterCustomerCreate($input: CustomerInput!) {
    customerCreate(input: $input) {
      customer { id }
      userErrors { field message }
    }
  }
`;

const UPDATE_CONSENT = `
  mutation NewsletterConsentUpdate($input: CustomerEmailMarketingConsentUpdateInput!) {
    customerEmailMarketingConsentUpdate(input: $input) {
      customer { id }
      userErrors { field message }
    }
  }
`;

/** The action's answer: the outcome, its HTTP status and the JSON body the form reads. */
export type NewsletterResponse = {
  outcome: NewsletterOutcome;
  status: number;
  result: NewsletterResult;
};

type SignupEnv = Pick<Env, "APP_ENV" | "PRIVATE_ADMIN_API_TOKEN" | "PUBLIC_STORE_DOMAIN">;

/** What a sign-up depends on besides the request, replaceable in tests. */
export type SignupOptions = {
  /** The clock: the consent timestamp and the response-time floor. */
  now?: () => Date;
  /** Waits `ms` milliseconds, for the response-time floor. */
  sleep?: (ms: number) => Promise<void>;
  /** Defaults to this isolate's shared limiter. */
  limiter?: RateLimiter;
};

/**
 * Handles one sign-up POST. It never throws: every outcome is an answer the form can show.
 * Checks run cheapest first, and nothing reaches the Admin API unless the request came from this
 * site, its IP is under the rate limit, the email is valid, this isn't staging, a token exists
 * and the honeypot is empty.
 *
 * A bot caught by the honeypot must not be able to tell. So the rate limit counts it like anyone
 * else, the honeypot is checked last, after every check whose answer a person could also get,
 * and its "accepted" waits for the same response-time floor as a real sign-up
 * (`NEWSLETTER_MIN_RESPONSE_MS`).
 */
export async function handleNewsletterSignup(
  request: Request,
  env: SignupEnv,
  { now = () => new Date(), sleep = wait, limiter = signupLimiter }: SignupOptions = {},
): Promise<NewsletterResponse> {
  const startedAt = now().getTime();

  if (!isSignupFromThisSite(request)) return answer("crossSite");

  // With no IP there's nothing to count by. Oxygen always sends one, so this only skips the
  // limit on a host that doesn't, rather than putting every shopper in one shared count.
  const key = rateLimitKey(request.headers.get(BUYER_IP_HEADER));
  if (key !== null && !limiter.attempt(key, startedAt)) return answer("rateLimited");

  const form = await readForm(request);
  if (!form) return answer("invalidEmail");

  const email = normaliseEmail(form.get(NEWSLETTER_EMAIL_FIELD));
  if (!email) return answer("invalidEmail");

  // Staging reads the production store: never write real customers from it.
  if (isStaging(env)) return answer("staging");

  const token = env.PRIVATE_ADMIN_API_TOKEN;
  if (!token) return answer("unavailable");

  const outcome = isHoneypotFilled(form.get(NEWSLETTER_HONEYPOT_FIELD))
    ? "accepted"
    : await subscribe(env, token, email, now());
  const remaining = startedAt + NEWSLETTER_MIN_RESPONSE_MS - now().getTime();
  if (remaining > 0) await sleep(remaining);
  return answer(outcome);
}

function answer(outcome: NewsletterOutcome): NewsletterResponse {
  return { outcome, status: newsletterStatus(outcome), result: newsletterResult(outcome) };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function subscribe(
  env: SignupEnv,
  token: string,
  email: string,
  now: Date,
): Promise<NewsletterOutcome> {
  try {
    // One deadline for every Admin API call this sign-up makes.
    const deadline = AbortSignal.timeout(NEWSLETTER_SERVER_BUDGET_MS);
    await requestSubscription(getStoreDomain(env), token, email, now, deadline);
    return "accepted";
  } catch (error) {
    // Only fixed text and error names: never the email or Shopify's own error messages.
    console.error("Newsletter sign-up failed:", describeFailure(error));
    return "failed";
  }
}

/**
 * True when the request wants a page back rather than JSON. A form posted without JavaScript
 * lists `text/html` in `Accept`, and the browser shows whatever comes back. The footer form's
 * `fetch` asks for `application/json`. Anything else, such as a script accepting any type, keeps
 * the JSON answer, which is cheaper than redirecting it into a full page render.
 */
export function wantsPage(request: Request): boolean {
  const types = (request.headers.get("Accept") ?? "").split(",").flatMap((range) => {
    const [type, ...params] = range.split(";").map((part) => part.trim().toLowerCase());
    // q=0 means "not this type".
    return params.some((param) => /^q=0(?:\.0*)?$/.test(param)) ? [] : [type];
  });
  return types.includes("text/html") && !types.includes("application/json");
}

/**
 * Where a sign-up without JavaScript goes back to: the page the form was on, with the outcome in
 * `?newsletter=` and `#newsletter-email`, so the footer shows the message and the browser
 * scrolls to the form and focuses its input. Only the fixed outcome key goes in the URL, never
 * the email. The page comes from `Referer`, and only when that is on this origin; otherwise, or
 * with no `Referer`, it's the homepage.
 */
export function newsletterReturnPath(request: Request, outcome: NewsletterOutcome): string {
  const target = new URL(returnPage(request), request.url);
  target.searchParams.set(NEWSLETTER_OUTCOME_PARAM, outcome);
  target.hash = NEWSLETTER_INPUT_ID;
  return `${target.pathname}${target.search}${target.hash}`;
}

function returnPage(request: Request): string {
  const referer = request.headers.get("Referer");
  if (!referer) return "/";
  let page: URL;
  try {
    page = new URL(referer);
  } catch {
    return "/";
  }
  if (page.origin !== new URL(request.url).origin) return "/";
  // The endpoint has no page of its own to go back to.
  if (page.pathname.replace(/\/+$/, "").toLowerCase() === NEWSLETTER_ENDPOINT) return "/";
  // Still same-origin, but `safeRedirect` also refuses paths a browser would read as another host.
  return safeRedirect(`${page.pathname}${page.search}`, request.url, "/");
}

async function readForm(request: Request): Promise<FormData | null> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null;
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

/** Finds the exact customer for `email`, then creates them or asks them to confirm. */
async function requestSubscription(
  shopDomain: string,
  token: string,
  email: string,
  now: Date,
  deadline: AbortSignal,
): Promise<void> {
  const found = await adminGraphql(
    shopDomain,
    token,
    FIND_CUSTOMERS,
    { query: customerEmailSearchQuery(email) },
    deadline,
  );
  const decision = decideConsent(findExactCustomer(parseCustomerSearch(found), email));

  switch (decision.action) {
    case "none":
      return;
    case "create": {
      const created = await adminGraphql(
        shopDomain,
        token,
        CREATE_CUSTOMER,
        { input: { email, emailMarketingConsent: pendingConsent(now), tags: ["newsletter"] } },
        deadline,
      );
      assertMutationSucceeded(created, "customerCreate");
      return;
    }
    case "request-confirmation": {
      const updated = await adminGraphql(
        shopDomain,
        token,
        UPDATE_CONSENT,
        { input: { customerId: decision.customerId, emailMarketingConsent: pendingConsent(now) } },
        deadline,
      );
      assertMutationSucceeded(updated, "customerEmailMarketingConsentUpdate");
    }
  }
}

/** A failure whose message is fixed text, safe to log. */
class SignupError extends Error {}

/** Posts one Admin API operation and returns its `data`, unvalidated. */
async function adminGraphql(
  shopDomain: string,
  token: string,
  query: string,
  variables: Record<string, unknown>,
  deadline: AbortSignal,
): Promise<unknown> {
  const response = await fetch(
    `https://${shopDomain}/admin/api/${ADMIN_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
      signal: deadline,
    },
  );
  if (!response.ok) throw new SignupError(`Admin API responded ${response.status}`);
  const body: unknown = await response.json();
  if (field(body, "errors") !== undefined) throw new SignupError("Admin API returned errors");
  return field(body, "data");
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  return Object.entries(value).find(([name]) => name === key)?.[1];
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseCustomerSearch(data: unknown): CustomerSearchNode[] {
  const nodes: unknown = field(field(data, "customers"), "nodes");
  if (!Array.isArray(nodes)) throw new SignupError("Unexpected customers response");
  return nodes.map((node: unknown) => {
    const id = field(node, "id");
    if (typeof id !== "string") throw new SignupError("Unexpected customers response");
    const address = field(node, "defaultEmailAddress");
    return {
      id,
      emailAddress: nullableString(field(address, "emailAddress")),
      marketingState: nullableString(field(address, "marketingState")),
    };
  });
}

function assertMutationSucceeded(data: unknown, mutation: string): void {
  const payload = field(data, mutation);
  const userErrors = field(payload, "userErrors");
  if (!Array.isArray(userErrors)) throw new SignupError(`Unexpected ${mutation} response`);
  if (userErrors.length > 0) {
    // Field paths only: Shopify's messages could quote the input.
    const fields = userErrors.map((error: unknown) => String(field(error, "field") ?? "none"));
    throw new SignupError(`${mutation} user errors on: ${fields.join("; ")}`);
  }
  if (typeof field(field(payload, "customer"), "id") !== "string") {
    throw new SignupError(`${mutation} returned no customer`);
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof SignupError) return error.message;
  if (error instanceof Error) return error.name;
  return "unknown error";
}
