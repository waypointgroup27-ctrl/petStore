// Error pages rendered inside the normal layout, so the header, footer and skip link stay
// available (WCAG 3.2.3 consistent navigation). `NotFound` is the catch-all route's 404, and
// `RouteErrorBoundary` is every page route's ErrorBoundary. The copy is in `lib/route-error.ts`;
// nothing here is edited in Shopify admin.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigation, useRouteError, useRouteLoaderData } from "react-router";

import {
  ROUTE_ERROR_COPY,
  noteRetry,
  routeErrorKind,
  STILL_FAILING_MESSAGE,
  useOnline,
  type RouteErrorKind,
} from "~/lib/route-error";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";
import { buttonClass } from "~/lib/ui";
import type { loader as rootLoader } from "~/root";

const SUGGESTIONS = [
  { to: "/collections/all", label: "Shop all" },
  { to: "/collections/dogs", label: "Dogs" },
  { to: "/collections/cats", label: "Cats" },
  { to: "/collections/home-living", label: "Home & Living" },
];

function ErrorPage({ kind, actions }: { kind: RouteErrorKind; actions?: ReactNode }) {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const copy = ROUTE_ERROR_COPY[kind];

  return (
    <main id="main-content" tabIndex={-1} className="flex-1">
      {/* The only <title> on an error page: route `meta` functions return none when they error. */}
      <title>
        {formatPageTitle(copy.title, getShopNameFromRootMatch({ loaderData: rootData }))}
      </title>
      <div className="max-w-page px-margin mx-auto w-full py-12 md:py-20">
        <div className="bg-surface-secondary px-margin grid justify-items-center gap-5 rounded-[2px] py-14 text-center md:py-20">
          <h1 className="font-heading text-on-surface text-[clamp(2rem,1.55rem_+_1.8vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance">
            {copy.title}
          </h1>
          <p className="text-on-surface-secondary max-w-[48ch] text-lg leading-relaxed">
            {copy.message}
          </p>
          {actions}
          {kind === "not-found" ? (
            <form
              action="/search"
              method="get"
              role="search"
              aria-label="Search"
              className="mt-2 grid w-full max-w-[30rem] gap-1.5 text-start"
            >
              <label htmlFor="not-found-search" className="text-on-surface text-sm font-semibold">
                Search products
              </label>
              <div className="flex gap-2">
                <input
                  id="not-found-search"
                  type="search"
                  name="q"
                  className="h-12 min-w-0 flex-1"
                />
                <button type="submit" className={buttonClass("primary", "cursor-pointer")}>
                  Search
                </button>
              </div>
            </form>
          ) : null}
          <nav aria-label="Suggested pages" className="mt-4">
            <ul role="list" data-arrow-group className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="pw-pill">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </main>
  );
}

/** The 404 page, inside the layout. */
export function NotFound() {
  return <ErrorPage kind="not-found" />;
}

/**
 * Try again: a real link to the current URL. With JavaScript it's a client navigation to the
 * same URL, which re-runs the page's loaders and, if they succeed, replaces this error page
 * while keeping the layout. Without JavaScript it reloads the page.
 */
function TryAgain({ error }: { error: unknown }) {
  const location = useLocation();
  const navigation = useNavigation();
  // The error on screen when Try again was pressed. A different one means the retry failed too.
  const [retried, setRetried] = useState<{ error: unknown } | null>(null);
  const retrying = retried?.error === error && navigation.state !== "idle";
  const failedAgain = retried !== null && retried.error !== error;

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
      <Link
        to={`${location.pathname}${location.search}`}
        replace
        onClick={() => {
          setRetried({ error });
          noteRetry();
        }}
        className={buttonClass("primary")}
      >
        Try again
      </Link>
      <p role="status" className="text-on-surface-secondary text-sm">
        {retrying ? "Trying again…" : failedAgain ? STILL_FAILING_MESSAGE : ""}
      </p>
    </div>
  );
}

/**
 * Route ErrorBoundary: not found, offline or unavailable, inside the layout. The HTTP status is
 * whatever the loader threw (404, 502, 503 …); this only chooses what the shopper reads.
 */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const location = useLocation();
  const online = useOnline();
  // Whether the shopper was online when this error happened. Reconnecting later doesn't turn
  // "You're offline" into "Something went wrong": the page still failed for being offline.
  const [seen, setSeen] = useState({ error, online });
  if (seen.error !== error) setSeen({ error, online });
  const kind = routeErrorKind(error, seen.error === error ? seen.online : online);
  const notFound = kind === "not-found";
  // Once per error in the browser, not on every render. The server logs its own errors.
  useEffect(() => {
    if (!notFound) console.error(error);
  }, [error, notFound]);
  // After a client-side navigation the error page replaces the main content and focus falls to
  // <body>, so a screen reader says nothing: move it to the page. Not on a first page load
  // (`location.key` is "default"), where focus belongs at the top, before the skip link.
  useEffect(() => {
    if (location.key === "default" || document.activeElement !== document.body) return;
    document.getElementById("main-content")?.focus();
  }, [error, location.key]);
  return (
    <ErrorPage
      kind={kind}
      actions={
        ROUTE_ERROR_COPY[kind].canRetry ? (
          // Keyed by URL: React keeps this boundary mounted from /collections/a to /collections/b,
          // and "Still couldn't load" must not follow the shopper there. Not location.key, which
          // Try again's own navigation changes.
          <TryAgain key={`${location.pathname}${location.search}`} error={error} />
        ) : null
      }
    />
  );
}
