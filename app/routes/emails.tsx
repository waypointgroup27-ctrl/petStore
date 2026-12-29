// The email sign-up page, linked from the footer. A shopper signs in on Shopify's page (which
// proves the address is theirs), comes back here, and presses one button to get the shop's emails
// or to stop them (lib/email-sign-up.server.ts). The form is a plain one, so it works without
// JavaScript, and the page that comes back shows what is now true. It promises only what the
// footer does: no discount and no timetable, because neither is decided.
import type { ReactNode } from "react";
import { Link, useRouteLoaderData } from "react-router";

import { customerAccountContext } from "~/lib/customer-account";
import {
  EMAILS_PATH,
  EMAIL_CHANGE_FIELD,
  emailProblemMessage,
  type EmailChange,
} from "~/lib/email-sign-up";
import { changeEmailSignUp, loadEmailSignUp } from "~/lib/email-sign-up.server";
import { envContext } from "~/lib/env";
import { pageMeta } from "~/lib/seo";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";
import { buttonClass } from "~/lib/ui";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/emails";

const PRIVACY_POLICY_HANDLE = "privacy-policy";

/** What a press of the button led to, where the page's own title wouldn't say. */
const TITLES: Partial<Record<Route.ComponentProps["loaderData"]["status"], string>> = {
  "signed-up": "You're signed up",
  stopped: "The emails are stopped",
};

export function meta({ data, matches }: Route.MetaArgs) {
  // The loader threw: the ErrorBoundary renders its own <title>.
  if (!data) return [];
  return pageMeta({
    rootMatch: matches[0],
    // The page loads afresh after a press, so its title is the first thing a screen reader says.
    title: data.problem ? "Check your email sign-up" : (TITLES[data.status] ?? "Email sign-up"),
    description: `Get emails from ${getShopNameFromRootMatch(matches[0])} about new arrivals and life with pets, and stop them whenever you like.`,
    path: EMAILS_PATH,
  });
}

export function loader({ context, request }: Route.LoaderArgs) {
  return loadEmailSignUp(request, context.get(envContext), context.get(customerAccountContext));
}

export function action({ context, request }: Route.ActionArgs) {
  return changeEmailSignUp(request, context.get(envContext), context.get(customerAccountContext));
}

export default function EmailsRoute({ loaderData }: Route.ComponentProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="max-w-page px-margin mx-auto w-full flex-1 py-12"
    >
      <h1 className="type-display text-on-surface mb-4">Email sign-up</h1>
      <p className="text-on-surface-secondary mb-8 max-w-xl">
        New arrivals, thoughtful finds and a little inspiration for life with pets. You can stop the
        emails whenever you like, here or with the link in each one.
      </p>
      <section className="border-border rounded border p-8" aria-labelledby="emails-heading">
        {loaderData.problem ? (
          <p role="alert" className="border-border bg-surface-secondary mb-6 rounded border p-4">
            {emailProblemMessage(loaderData.problem)}
          </p>
        ) : null}
        <SignUp data={loaderData} />
        <PrivacyLink />
      </section>
    </main>
  );
}

function SignUp({ data }: { data: Route.ComponentProps["loaderData"] }) {
  switch (data.status) {
    case "unavailable":
      return (
        <>
          <Heading>Email sign-up isn&apos;t available right now</Heading>
          <Text>Please try again later. The rest of the shop still works as usual.</Text>
        </>
      );
    case "staging":
      return (
        <>
          <Heading>Email sign-up is turned off on staging</Heading>
          <Text>On the live shop, this is where a shopper signs in.</Text>
        </>
      );
    case "signed-out":
      return (
        <>
          <Heading>First, sign in</Heading>
          <Text>
            You&apos;ll sign in on a Shopify page, then come back here to sign up or to stop the
            emails. That way, only you can change what you get.
          </Text>
          {/* A plain <a>: the OAuth redirect needs a full page navigation. */}
          <a
            href={`/account/login?return_to=${EMAILS_PATH}`}
            className={buttonClass("primary", "mt-6")}
          >
            Sign in
          </a>
        </>
      );
    case "error":
      return (
        <>
          <Heading>We couldn&apos;t check</Heading>
          <p role="alert" className="max-w-xl">
            We couldn&apos;t see whether you&apos;re signed up just now. Reload the page to try
            again.
          </p>
        </>
      );
    case "no-address":
      return (
        <>
          <Heading>Your account has no email address</Heading>
          <Text>There is nowhere to send the emails until it has one.</Text>
        </>
      );
    case "signed-up":
      return (
        <>
          <Heading>You&apos;re signed up</Heading>
          <Text>
            Our emails go to <Address>{data.email}</Address>.
          </Text>
          <ChangeForm change="stop" />
        </>
      );
    case "pending":
      return (
        <>
          <Heading>Not confirmed yet</Heading>
          <Text>
            <Address>{data.email}</Address> is waiting to be confirmed before we send our emails to
            it. If you have an email asking you to confirm it, use the link inside. If not, press
            &ldquo;Send me the emails&rdquo;.
          </Text>
          <ChangeForm change="sign-up" />
          <ChangeForm change="stop" />
        </>
      );
    case "stopped":
      return (
        <>
          <Heading>The emails are stopped</Heading>
          <Text>
            We won&apos;t send our emails to <Address>{data.email}</Address>. If you change your
            mind, press the button.
          </Text>
          <ChangeForm change="sign-up" />
        </>
      );
    case "not-signed-up":
      return (
        <>
          <Heading>Get our emails</Heading>
          <Text>
            Press the button and we&apos;ll send our emails to <Address>{data.email}</Address>.
          </Text>
          <ChangeForm change="sign-up" />
        </>
      );
  }
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 id="emails-heading" className="type-heading-md text-on-surface mb-3">
      {children}
    </h2>
  );
}

function Text({ children }: { children: ReactNode }) {
  return <p className="text-on-surface-secondary max-w-xl">{children}</p>;
}

/** Breaks anywhere only if it must, so a long address never widens a 320px screen. */
function Address({ children }: { children: string }) {
  return <span className="text-on-surface font-medium wrap-anywhere">{children}</span>;
}

function ChangeForm({ change }: { change: EmailChange }) {
  const signUp = change === "sign-up";
  return (
    <form method="post" action={EMAILS_PATH} className="mt-6">
      <button
        type="submit"
        name={EMAIL_CHANGE_FIELD}
        value={change}
        className={buttonClass(signUp ? "primary" : "secondary", "cursor-pointer")}
      >
        {signUp ? "Send me the emails" : "Stop the emails"}
      </button>
    </form>
  );
}

/** Once the policy is written in Shopify admin (the root loader lists the ones that are). */
function PrivacyLink() {
  const policies = useRouteLoaderData<typeof rootLoader>("root")?.policies ?? [];
  if (!policies.some(({ handle }) => handle === PRIVACY_POLICY_HANDLE)) return null;
  return (
    <p className="text-on-surface-secondary mt-6 max-w-xl">
      Our{" "}
      <Link
        to={`/policies/${PRIVACY_POLICY_HANDLE}`}
        className="text-on-surface underline underline-offset-4"
      >
        privacy policy
      </Link>{" "}
      says how we use your details.
    </p>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
