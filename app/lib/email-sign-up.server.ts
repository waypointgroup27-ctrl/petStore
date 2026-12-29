// Signing up for the shop's marketing emails, and stopping them (routes/emails.tsx), through
// Shopify's Customer Account API. Only a signed-in customer can do either, and only for their own
// address: Shopify's sign-in proves it is theirs, so nobody can sign up somebody else, and pressing
// the button is the explicit consent UK GDPR and PECR ask for. Shopify keeps the list
// (admin › Customers).
//
// Why not a form that takes any address: Shopify sends its "please confirm" email only for the
// Online Store's own form, never for a customer an app creates, so an address typed here could not
// be checked.
//
// Another site can't send the form for a signed-in customer: their session cookie is SameSite=Lax,
// and React Router refuses a POST whose Origin isn't ours.
import { gql } from "@shopify/hydrogen/customer-account";
import { redirect } from "react-router";

import type { CustomerAccount } from "~/lib/customer-account";
import {
  EMAILS_PATH,
  EMAIL_CHANGE_FIELD,
  EMAIL_PROBLEM_PARAM,
  emailProblem,
  parseEmailChange,
  signUpState,
  type EmailChange,
  type EmailProblem,
  type SignUpState,
} from "~/lib/email-sign-up";
import { isStaging, type Env } from "~/lib/env";

export const EMAIL_SIGN_UP_QUERY = gql(`
  query EmailSignUp {
    customer {
      emailAddress {
        emailAddress
        marketingState
      }
    }
  }
`);

export const EMAIL_SIGN_UP_MUTATION = gql(`
  mutation EmailSignUpStart {
    customerEmailMarketingSubscribe {
      userErrors {
        code
      }
    }
  }
`);

export const EMAIL_STOP_MUTATION = gql(`
  mutation EmailSignUpStop {
    customerEmailMarketingUnsubscribe {
      userErrors {
        code
      }
    }
  }
`);

/** What the page shows. `problem` is what went wrong with the last press of its button. */
export type EmailSignUpPage = { problem: EmailProblem | null } & (
  | { status: "unavailable" | "staging" | "signed-out" | "error" | "no-address" }
  | { status: SignUpState; email: string }
);

type Account = Pick<CustomerAccount, "client" | "session" | "sessionManager" | "requestContext">;

/** The page's data: whether the shopper is signed in, and whether their address is signed up. */
export async function loadEmailSignUp(
  request: Request,
  env: Pick<Env, "APP_ENV">,
  account: Account | null,
): Promise<EmailSignUpPage> {
  const problem = emailProblem(new URL(request.url).searchParams.get(EMAIL_PROBLEM_PARAM));
  if (!account) return { status: "unavailable", problem };
  // Reading the token marks the response as personalized, so it is never cached.
  const accessToken = await readAccessToken(account);
  // No "Sign in" on staging: a first sign-in there would make a customer in the live shop.
  if (!accessToken) return { status: isStaging(env) ? "staging" : "signed-out", problem };

  try {
    const { data, errors } = await account.client.graphql(EMAIL_SIGN_UP_QUERY, { accessToken });
    if (errors || !data.customer) {
      console.error(`Email sign-up query failed: ${errors?.[0]?.message ?? "no customer"}`);
      return { status: "error", problem };
    }
    const address = data.customer.emailAddress;
    if (!address?.emailAddress) return { status: "no-address", problem };
    return { status: signUpState(address.marketingState), email: address.emailAddress, problem };
  } catch (error) {
    console.error(`Email sign-up query failed: ${errorName(error)}`);
    return { status: "error", problem };
  }
}

/**
 * Signs the customer up, or stops the emails, and sends them back to the page, which shows what
 * is now true. The address in the URL only ever gains a fixed word for what went wrong.
 */
export async function changeEmailSignUp(
  request: Request,
  env: Pick<Env, "APP_ENV">,
  account: Account | null,
): Promise<Response> {
  const change = parseEmailChange(await readChange(request));
  if (!change || !account) return backToPage("failed");
  // Staging reads the live shop's customers: never change them from it.
  if (isStaging(env)) return backToPage("staging");

  try {
    // None when they have signed out since the page loaded, and when Shopify couldn't renew it.
    const accessToken = await readAccessToken(account);
    const failure = accessToken
      ? await askShopify(change, account, accessToken)
      : "no access token";
    if (failure === null) return backToPage(null);
    console.error(`Email sign-up change failed: ${failure}`);
  } catch (error) {
    console.error(`Email sign-up change failed: ${errorName(error)}`);
  }
  return backToPage("failed");
}

/** Asks for the change. Answers `null` when it worked, else what to log, which names no customer. */
async function askShopify(
  change: EmailChange,
  { client }: Account,
  accessToken: string,
): Promise<string | null> {
  if (change === "stop") {
    const { data, errors } = await client.graphql(EMAIL_STOP_MUTATION, { accessToken });
    return failureOf(errors, data?.customerEmailMarketingUnsubscribe?.userErrors);
  }
  const { data, errors } = await client.graphql(EMAIL_SIGN_UP_MUTATION, { accessToken });
  return failureOf(errors, data?.customerEmailMarketingSubscribe?.userErrors);
}

function failureOf(
  errors: readonly { message: string }[] | undefined,
  userErrors: readonly { code: string | null }[] | undefined,
): string | null {
  if (errors?.length) return errors[0]?.message ?? "unknown error";
  if (!userErrors) return "no answer";
  // Pressed twice, or signed up elsewhere since the page loaded: it is what they asked for.
  const real = userErrors.filter(({ code }) => code !== "CUSTOMER_ALREADY_SUBSCRIBED");
  return real.length > 0 ? (real[0]?.code ?? "unknown error") : null;
}

function readAccessToken({ session, sessionManager, requestContext }: Account) {
  return session.getOrRefreshAccessToken(sessionManager, requestContext);
}

async function readChange(request: Request): Promise<unknown> {
  try {
    return (await request.formData()).get(EMAIL_CHANGE_FIELD);
  } catch {
    return null;
  }
}

function backToPage(problem: EmailProblem | null): Response {
  return redirect(problem ? `${EMAILS_PATH}?${EMAIL_PROBLEM_PARAM}=${problem}` : EMAILS_PATH, 303);
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown error";
}
