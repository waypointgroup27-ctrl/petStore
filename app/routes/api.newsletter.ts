// Newsletter sign-up. The Storefront API has no email-marketing mutation, so this
// action uses the Admin API with a token from a custom app that has the
// `write_customers` scope (env PRIVATE_ADMIN_API_TOKEN). Without the token the form
// reports that sign-up isn't available yet instead of pretending to succeed.
import { data } from "react-router";

import { envContext } from "~/lib/env";
import { getStoreDomain } from "~/lib/shop";

import type { Route } from "./+types/api.newsletter";

export type NewsletterResult = { ok: boolean; message: string };

const ADMIN_API_VERSION = "2026-10";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CREATE_CUSTOMER = `
  mutation NewsletterCustomerCreate($input: CustomerInput!) {
    customerCreate(input: $input) {
      customer { id }
      userErrors { field message }
    }
  }
`;

const FIND_CUSTOMER = `
  query NewsletterFindCustomer($query: String!) {
    customers(first: 1, query: $query) { nodes { id } }
  }
`;

const UPDATE_CONSENT = `
  mutation NewsletterConsentUpdate($input: CustomerEmailMarketingConsentUpdateInput!) {
    customerEmailMarketingConsentUpdate(input: $input) {
      userErrors { field message }
    }
  }
`;

type AdminResponse<T> = { data?: T; errors?: { message: string }[] };

async function adminGraphql<T>(
  shopDomain: string,
  token: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<AdminResponse<T>> {
  const response = await fetch(
    `https://${shopDomain}/admin/api/${ADMIN_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
    },
  );
  if (!response.ok) throw new Error(`Admin API responded ${response.status}`);
  return (await response.json()) as AdminResponse<T>;
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();

  if (!EMAIL_PATTERN.test(email)) {
    return data<NewsletterResult>(
      { ok: false, message: "Please enter a valid email address." },
      { status: 400 },
    );
  }

  const env = context.get(envContext);
  const token = env.PRIVATE_ADMIN_API_TOKEN;
  if (!token) {
    return data<NewsletterResult>(
      { ok: false, message: "Sign-up isn't available just yet. Please check back soon." },
      { status: 503 },
    );
  }

  const shopDomain = getStoreDomain(env);
  const consent = {
    marketingState: "SUBSCRIBED",
    marketingOptInLevel: "SINGLE_OPT_IN",
    consentUpdatedAt: new Date().toISOString(),
  };

  try {
    const created = await adminGraphql<{
      customerCreate: { customer: { id: string } | null; userErrors: { message: string }[] };
    }>(shopDomain, token, CREATE_CUSTOMER, {
      input: { email, emailMarketingConsent: consent, tags: ["newsletter"] },
    });

    if (!created.data?.customerCreate.customer) {
      // Most often the email already belongs to a customer: update their consent instead.
      const found = await adminGraphql<{ customers: { nodes: { id: string }[] } }>(
        shopDomain,
        token,
        FIND_CUSTOMER,
        { query: `email:${email}` },
      );
      const customerId = found.data?.customers.nodes[0]?.id;
      if (!customerId) throw new Error("Customer could not be created or found");

      const updated = await adminGraphql<{
        customerEmailMarketingConsentUpdate: { userErrors: { message: string }[] };
      }>(shopDomain, token, UPDATE_CONSENT, {
        input: { customerId, emailMarketingConsent: consent },
      });
      if (updated.data?.customerEmailMarketingConsentUpdate.userErrors.length) {
        throw new Error(updated.data.customerEmailMarketingConsentUpdate.userErrors[0]!.message);
      }
    }

    return data<NewsletterResult>({ ok: true, message: "Thank you, you're on the list." });
  } catch (error) {
    console.error("Newsletter sign-up failed", error);
    return data<NewsletterResult>(
      { ok: false, message: "Something went wrong. Please try again in a moment." },
      { status: 502 },
    );
  }
}
