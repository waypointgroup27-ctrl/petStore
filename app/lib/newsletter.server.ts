// Newsletter sign-up, server side: the `api/newsletter` action's logic. The Storefront API has
// no email-marketing mutation, so this writes customers through the Admin API with a token from
// a custom app that has the `write_customers` scope (env PRIVATE_ADMIN_API_TOKEN, set per
// environment in Shopify admin › Hydrogen › Environments and variables). Sign-ups are double
// opt-in: customers are saved as PENDING and Shopify subscribes them only when they confirm by
// email, which needs Settings › Notifications › Customer notifications › Marketing double opt-in
// switched on in Shopify admin.
import { isStaging, type Env } from "~/lib/env";
import {
  NEWSLETTER_EMAIL_FIELD,
  NEWSLETTER_HONEYPOT_FIELD,
  NEWSLETTER_MESSAGES,
  NEWSLETTER_SERVER_BUDGET_MS,
  customerEmailSearchQuery,
  decideConsent,
  findExactCustomer,
  isHoneypotFilled,
  isSignupFromThisSite,
  normaliseEmail,
  pendingConsent,
  type CustomerSearchNode,
  type NewsletterResult,
} from "~/lib/newsletter";
import { getStoreDomain } from "~/lib/shop";

/** The Admin API version the sign-up calls. */
export const ADMIN_API_VERSION = "2026-10";
// A real sign-up is a few hundred bytes. Refuse anything far bigger before parsing it.
const MAX_BODY_BYTES = 8 * 1024;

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

/** The action's answer: an HTTP status and the JSON body the form reads. */
export type NewsletterResponse = { status: number; result: NewsletterResult };

type SignupEnv = Pick<Env, "APP_ENV" | "PRIVATE_ADMIN_API_TOKEN" | "PUBLIC_STORE_DOMAIN">;

/**
 * Handles one sign-up POST. It never throws: every outcome is an answer the form can show.
 * Checks run cheapest first, and nothing reaches the Admin API unless the request came from this
 * site, the honeypot is empty, the email is valid, this isn't staging and a token exists.
 */
export async function handleNewsletterSignup(
  request: Request,
  env: SignupEnv,
  now: () => Date = () => new Date(),
): Promise<NewsletterResponse> {
  if (!isSignupFromThisSite(request)) return answer(403, false, NEWSLETTER_MESSAGES.crossSite);

  const form = await readForm(request);
  if (!form) return answer(400, false, NEWSLETTER_MESSAGES.invalidEmail);

  // A bot gets the same answer as a person, so it can't tell it was caught.
  if (isHoneypotFilled(form.get(NEWSLETTER_HONEYPOT_FIELD))) {
    return answer(200, true, NEWSLETTER_MESSAGES.accepted);
  }

  const email = normaliseEmail(form.get(NEWSLETTER_EMAIL_FIELD));
  if (!email) return answer(400, false, NEWSLETTER_MESSAGES.invalidEmail);

  // Staging reads the production store: never write real customers from it.
  if (isStaging(env)) return answer(503, false, NEWSLETTER_MESSAGES.staging);

  const token = env.PRIVATE_ADMIN_API_TOKEN;
  if (!token) return answer(503, false, NEWSLETTER_MESSAGES.unavailable);

  try {
    // One deadline for every Admin API call this sign-up makes.
    const deadline = AbortSignal.timeout(NEWSLETTER_SERVER_BUDGET_MS);
    await requestSubscription(getStoreDomain(env), token, email, now(), deadline);
    return answer(200, true, NEWSLETTER_MESSAGES.accepted);
  } catch (error) {
    // Only fixed text and error names: never the email or Shopify's own error messages.
    console.error("Newsletter sign-up failed:", describeFailure(error));
    return answer(502, false, NEWSLETTER_MESSAGES.failed);
  }
}

function answer(status: number, ok: boolean, message: string): NewsletterResponse {
  return { status, result: { ok, message } };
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
