import { gql } from "@shopify/hydrogen/customer-account";
import { Link, useNavigation } from "react-router";

import { customerAccountContext } from "~/lib/customer-account";
import { formatPrice } from "~/lib/money";
import { pageMeta } from "~/lib/seo";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/account";

const ORDERS_PAGE_SIZE = 10;

const ACCOUNT_QUERY = gql(`
  query AccountPage($first: Int, $after: String, $last: Int, $before: String) {
    customer {
      firstName
      lastName
      emailAddress {
        emailAddress
      }
      orders(
        first: $first
        after: $after
        last: $last
        before: $before
        sortKey: PROCESSED_AT
        reverse: true
      ) {
        nodes {
          id
          name
          processedAt
          financialStatus
          statusPageUrl
          totalPrice {
            amount
            currencyCode
          }
        }
        pageInfo {
          hasNextPage
          hasPreviousPage
          startCursor
          endCursor
        }
      }
    }
  }
`);

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const buttonClass =
  "rounded-button focus-visible:outline-accent inline-flex h-11 items-center justify-center px-5 text-sm font-medium no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97]";

export function meta({ error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [];
  // No path: robots.txt keeps account pages out of search engines (routes/robots.ts).
  return pageMeta({
    rootMatch: matches[0],
    title: "Account",
    description: `Sign in to your ${getShopNameFromRootMatch(matches[0])} account to see your orders.`,
  });
}

export async function loader({ context, request }: Route.LoaderArgs) {
  const customerAccount = context.get(customerAccountContext);
  if (!customerAccount) return { status: "unavailable" } as const;

  const { client, session, sessionManager, requestContext } = customerAccount;
  // Reading the token marks the response as personalized, so it is never cached.
  const accessToken = await session.getOrRefreshAccessToken(sessionManager, requestContext);
  const searchParams = new URL(request.url).searchParams;
  if (!accessToken) {
    return { status: "signed-out", loginFailed: searchParams.get("login") === "failed" } as const;
  }

  const before = searchParams.get("before");
  const variables = before
    ? { last: ORDERS_PAGE_SIZE, before }
    : { first: ORDERS_PAGE_SIZE, after: searchParams.get("after") };

  try {
    const { data, errors } = await client.graphql(ACCOUNT_QUERY, { accessToken, variables });
    if (errors || !data.customer) {
      console.error(
        `Account query failed: ${errors?.map(({ message }) => message).join("; ") ?? "no customer"}`,
      );
      return { status: "error" } as const;
    }
    return { status: "signed-in", customer: data.customer } as const;
  } catch (error) {
    console.error(
      `Account query failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
    return { status: "error" } as const;
  }
}

export default function AccountRoute({ loaderData }: Route.ComponentProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="max-w-page px-margin mx-auto w-full flex-1 py-12"
    >
      <h1 className="type-display text-on-surface mb-8">Account</h1>
      {loaderData.status === "unavailable" ? <Unavailable /> : null}
      {loaderData.status === "signed-out" ? <SignIn loginFailed={loaderData.loginFailed} /> : null}
      {loaderData.status === "error" ? (
        <>
          <p role="alert" className="border-border bg-surface-secondary rounded border p-4">
            We couldn&apos;t load your account. Try again later.
          </p>
          <LogoutForm />
        </>
      ) : null}
      {loaderData.status === "signed-in" ? <Customer customer={loaderData.customer} /> : null}
    </main>
  );
}

/** Shown when `createRequestCustomerAccount` finds a setting missing, or over plain HTTP. */
function Unavailable() {
  return (
    <section className="border-border rounded border p-8" aria-labelledby="unavailable-heading">
      <h2 id="unavailable-heading" className="type-heading-md text-on-surface mb-3">
        Sign-in isn&apos;t available right now
      </h2>
      <p className="text-on-surface-secondary max-w-xl">
        Please try again later. The rest of the shop still works as usual.
      </p>
      {/* Vite drops this from the production build, so shoppers never see it. */}
      {import.meta.env.DEV ? (
        <p className="text-on-surface-secondary mt-4 max-w-xl text-sm">
          Developers: Customer Accounts need a real store, <code>SHOP_ID</code>,{" "}
          <code>PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID</code>, <code>SESSION_SECRET</code>, and HTTPS
          (use <code>npm run dev:https</code> locally).
        </p>
      ) : null}
    </section>
  );
}

function SignIn({ loginFailed }: { loginFailed: boolean }) {
  return (
    <section className="border-border rounded border p-8" aria-labelledby="sign-in-heading">
      <h2 id="sign-in-heading" className="type-heading-md text-on-surface mb-3">
        Sign in
      </h2>
      <p className="text-on-surface-secondary mb-6 max-w-xl">Sign in to see your orders.</p>
      {loginFailed ? (
        <p role="alert" className="border-border bg-surface-secondary mb-6 rounded border p-4">
          We couldn&apos;t sign you in. Try again.
        </p>
      ) : null}
      {/* A plain <a>: the OAuth redirect needs a full page navigation. */}
      <a href="/account/login" className={`button-primary ${buttonClass}`}>
        Sign in
      </a>
    </section>
  );
}

function LogoutForm() {
  // A plain <form>: the logout redirect needs a full page navigation.
  return (
    <form method="post" action="/account/logout" className="mt-6">
      <button type="submit" className={`button-outline cursor-pointer ${buttonClass}`}>
        Log out
      </button>
    </form>
  );
}

type Customer = Extract<Route.ComponentProps["loaderData"], { status: "signed-in" }>["customer"];

function Customer({ customer }: { customer: Customer }) {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ");

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
      <section aria-labelledby="profile-heading">
        <h2 id="profile-heading" className="type-heading-md text-on-surface mb-3">
          {name || "Your account"}
        </h2>
        {customer.emailAddress?.emailAddress ? (
          <p className="text-on-surface-secondary">{customer.emailAddress.emailAddress}</p>
        ) : null}
        <LogoutForm />
      </section>
      <Orders orders={customer.orders} />
    </div>
  );
}

function Orders({ orders }: { orders: Customer["orders"] }) {
  const navigation = useNavigation();
  const isPaging = navigation.state === "loading" && navigation.location?.pathname === "/account";
  const { pageInfo } = orders;

  return (
    <section aria-labelledby="orders-heading">
      <h2 id="orders-heading" className="type-heading-md text-on-surface mb-4">
        Orders
      </h2>
      {orders.nodes.length === 0 ? (
        <div>
          <p className="text-on-surface font-medium">You haven&apos;t placed any orders yet.</p>
          <Link to="/collections" className={`button-primary mt-6 ${buttonClass}`}>
            Start shopping
          </Link>
        </div>
      ) : (
        <ul role="list" aria-busy={isPaging} className="divide-border divide-y">
          {orders.nodes.map((order) => (
            <li key={order.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-4">
              <a
                href={order.statusPageUrl}
                className="text-on-surface font-medium underline-offset-4 hover:underline"
              >
                Order {order.name}
              </a>
              <time dateTime={order.processedAt} className="text-on-surface-secondary text-sm">
                {dateFormat.format(new Date(order.processedAt))}
              </time>
              <span className="text-on-surface-secondary text-sm">
                {formatStatus(order.financialStatus)}
              </span>
              <span className="text-on-surface ms-auto font-medium">
                {formatPrice(order.totalPrice)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {pageInfo.hasPreviousPage || pageInfo.hasNextPage ? (
        <nav aria-label="Orders pagination" className="mt-6 flex flex-wrap justify-between gap-4">
          {pageInfo.hasPreviousPage && pageInfo.startCursor ? (
            <Link
              to={`?before=${encodeURIComponent(pageInfo.startCursor)}`}
              preventScrollReset
              className={`button-outline ${buttonClass}`}
            >
              Newer orders
            </Link>
          ) : (
            <span />
          )}
          {pageInfo.hasNextPage && pageInfo.endCursor ? (
            <Link
              to={`?after=${encodeURIComponent(pageInfo.endCursor)}`}
              preventScrollReset
              className={`button-outline ${buttonClass}`}
            >
              Older orders
            </Link>
          ) : null}
          {/* Under the button just pressed. The line is always there, so nothing moves. */}
          <p
            role="status"
            className="text-on-surface-secondary min-h-lh basis-full text-center text-sm"
          >
            {isPaging ? "Loading orders…" : ""}
          </p>
        </nav>
      ) : null}
    </section>
  );
}

function formatStatus(status: string | null | undefined) {
  if (!status) return "";
  const text = status.toLowerCase().replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
