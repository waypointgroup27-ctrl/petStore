import { handleShopifyRedirects, handleShopifyRoutes } from "@shopify/hydrogen";
import { ShopifyScripts } from "@shopify/hydrogen/react";
import { useEffect, type ReactNode } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useNavigate,
  useRouteLoaderData,
  type ShouldRevalidateFunction,
} from "react-router";

import { CartAnalyticsTracker, PageViewedTracker } from "~/components/AnalyticsTrackers";
import { AnnouncementBar } from "~/components/AnnouncementBar";
import { CartDrawer } from "~/components/CartDrawer";
import { LiveAnnouncer } from "~/components/LiveAnnouncer";
import { Footer } from "~/components/Footer";
import { Header } from "~/components/Header";
import { QuickAddProvider } from "~/components/QuickAdd";
import { StagingBanner } from "~/components/StagingNotices";
import { lazyPart, WhenIdle } from "~/components/WhenIdle";
import { useArrowGroups } from "~/lib/arrow-groups";
import { CartProvider } from "~/lib/cart";
import { cartHandlers } from "~/lib/cart-handlers";
import { checkoutHost } from "~/lib/checkout-url";
import { useNonce } from "~/lib/csp";
import { createRequestCustomerAccount, customerAccountContext } from "~/lib/customer-account";
import { envContext, isStaging } from "~/lib/env";
import { listenForLightDismiss } from "~/lib/light-dismiss";
import { withoutEmptyCollections } from "~/lib/menu";
import { usePageFocus } from "~/lib/page-focus";
import { predictiveSearchHandlers } from "~/lib/predictive-search-handlers";
import { loadRootLayout } from "~/lib/root-layout";
import { buildSearchTiles, loadSearchTiles } from "~/lib/search-tiles";
import { ROUTE_ERROR_COPY, routeErrorKind, useOnline } from "~/lib/route-error";
import { routeTemplates } from "~/lib/route-templates";
import { createEphemeralSessionManager } from "~/lib/session";
import { analyticsConsent, resolveShopIdentity, shouldUseMockShop } from "~/lib/shop";
import { SITE_ICON_LINKS, THEME_COLOUR } from "~/lib/site-icons";
import { refuseCheckoutOnStaging } from "~/lib/staging";
import { createRequestStorefrontClient, storefrontClientContext } from "~/lib/storefront";
import { usageMode } from "~/lib/usage/relay.server";
import { whenIdle } from "~/lib/when-idle";

import type { Route } from "./+types/root";

import appStylesHref from "./app.css?url";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: appStylesHref },
  ...SITE_ICON_LINKS,
];

export const middleware: Route.MiddlewareFunction[] = [
  async ({ context, request }, next) => {
    const env = context.get(envContext);
    // Before handleShopifyRoutes, which would redirect these into a real checkout.
    const refusal = refuseCheckoutOnStaging(env, request);
    if (refusal) return refusal;

    const storefrontClient = createRequestStorefrontClient(
      request,
      env,
      context.cache,
      context.waitUntil,
    );
    const requestContext = storefrontClient.requestContext;
    const customerAccount = await createRequestCustomerAccount(request, env, requestContext);
    const sessionManager =
      customerAccount?.customerAccount.sessionManager ?? createEphemeralSessionManager(request);

    const shopifyRoute = handleShopifyRoutes({
      request,
      requestContext,
      sessionManager,
      storefrontClient,
      routeTemplates,
      handlers: customerAccount
        ? [cartHandlers, predictiveSearchHandlers, customerAccount.handlers]
        : [cartHandlers, predictiveSearchHandlers],
    });

    if (shopifyRoute) return shopifyRoute;

    context.set(storefrontClientContext, storefrontClient);
    context.set(customerAccountContext, customerAccount?.customerAccount ?? null);

    const response = await next();
    const sessionHeaders = new Headers((await sessionManager.commit?.()) ?? undefined);
    for (const [name, value] of sessionHeaders) response.headers.append(name, value);
    if (response.status === 404) {
      const redirect = await handleShopifyRedirects({
        request,
        storefrontClient,
        routeTemplates,
      });

      if (redirect) return redirect;
    }

    requestContext.applyResponseHeaders(response.headers);
    return response;
  },
];

export async function loader({ context, request }: Route.LoaderArgs) {
  const env = context.get(envContext);
  const storefrontClient = context.get(storefrontClientContext);
  const [cartResult, layout, searchTiles] = await Promise.all([
    cartHandlers.get({ storefrontClient, request }),
    loadRootLayout(storefrontClient),
    loadSearchTiles(storefrontClient),
  ]);

  return {
    // For canonical and sharing URLs (lib/seo.ts): wherever this request was served from, so a
    // custom domain needs no code change.
    origin: new URL(request.url).origin,
    cartData: cartResult.data,
    shopInfo: layout.shopInfo,
    shopIdentity: resolveShopIdentity(env, layout.shopId),
    currency: layout.currency,
    menus: layout.menus,
    searchTiles: buildSearchTiles(withoutEmptyCollections(layout.menus.main), searchTiles),
    policies: layout.policies,
    locale: storefrontClient.locale,
    staging: isStaging(env),
    // Whether this deployment counts how its pages are used (docs/usage.md).
    usage: usageMode(env),
    // The shop's own checkout address (lib/checkout-url.ts). Not with the mock.shop demo: that
    // address doesn't know its carts.
    checkoutHost: shouldUseMockShop(env) ? null : checkoutHost(env.PUBLIC_CHECKOUT_DOMAIN),
  };
}

/**
 * The root loader runs again only after an action, such as a cart change. Its data
 * doesn't depend on the URL: the cart store reads `cartData` once, and the rest changes only
 * in Shopify admin. Not re-running it on navigation also keeps a
 * failed navigation (offline, say) on the page route's error boundary, inside the layout:
 * React Router fetches every loader in one request, and an error on the root's share of it
 * would show the root boundary instead, with no header or footer. That includes Try again,
 * which navigates to the same URL.
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({
  formMethod,
  defaultShouldRevalidate,
}) => (formMethod && formMethod !== "GET" ? defaultShouldRevalidate : false);

export function Layout({ children }: { children: ReactNode }) {
  const nonce = useNonce();
  const navigate = useNavigate();
  // Absent when the root loader failed (error page only).
  const rootData = useRouteLoaderData<typeof loader>("root");

  return (
    <html lang="en-GB" data-usage={rootData?.usage}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={THEME_COLOUR} />
        {rootData ? (
          <ShopifyScripts
            nonce={nonce}
            i18n={{ ...rootData.locale, currency: rootData.currency }}
            shop={rootData.shopIdentity.scriptShop}
            analytics={{ channel: rootData.shopIdentity.analyticsShop.channel }}
            shopifyAnalytics={rootData.shopIdentity.shopifyAnalytics}
            consent={analyticsConsent}
            navigate={navigate}
            routes={routeTemplates}
          />
        ) : null}
        <Meta />
        <Links nonce={nonce} />
      </head>
      <body className="bg-surface text-on-surface font-body flex min-h-svh flex-col antialiased">
        <a
          href="#main-content"
          className="focus-visible:bg-interactive focus-visible:text-interactive-text sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:start-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded focus-visible:px-4 focus-visible:py-2"
        >
          Skip to content
        </a>
        {/* In the layout, so the root error page shows it too (when the root loader ran). */}
        <StagingBanner />
        {children}
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

// Until it loads, the header's search button is a link to the search page.
const SearchDrawer = lazyPart(() =>
  import("~/components/SearchDrawer").then((module) => module.SearchDrawer),
);

let countingStarted = false;
/** Counts how pages are used (docs/usage.md). A deployment that isn't set up for it fetches nothing. */
function startCountingUse(): void {
  if (countingStarted || !document.documentElement.dataset.usage) return;
  countingStarted = true;
  Promise.all([import("~/lib/usage/tracker"), import("~/lib/usage-names")])
    .then(([{ startUsageIfOn }, { USAGE_NAMES }]) => startUsageIfOn(USAGE_NAMES))
    // The page works the same without it.
    .catch(() => {});
}

export default function App({ loaderData }: Route.ComponentProps) {
  useArrowGroups();
  usePageFocus();
  useEffect(() => listenForLightDismiss(document), []);
  useEffect(() => whenIdle(startCountingUse), []);

  return (
    <CartProvider initialData={loaderData.cartData}>
      <PageViewedTracker />
      <CartAnalyticsTracker />
      <QuickAddProvider>
        <AnnouncementBar />
        <Header
          shopInfo={loaderData.shopInfo}
          menu={withoutEmptyCollections(loaderData.menus.main)}
        />
        <Outlet />
        <Footer
          shopInfo={loaderData.shopInfo}
          menus={loaderData.menus}
          policies={loaderData.policies}
          countsUsage={loaderData.usage !== undefined}
        />
        <CartDrawer />
        <WhenIdle>
          <SearchDrawer />
        </WhenIdle>
      </QuickAddProvider>
      {/* The page's live region for `announce` (lib/live-announcer.ts), used when no dialog is open. */}
      <LiveAnnouncer />
    </CartProvider>
  );
}

const rootErrorLinkClass =
  "rounded-button focus-visible:outline-accent inline-flex h-11 items-center justify-center px-5 text-sm font-medium no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97]";

/**
 * The last resort, when the app shell itself failed (the root loader or the layout), so there's
 * no header or footer. Both links are plain `<a>`s: a full page load works even if the app's
 * JavaScript is what broke. Page routes have their own boundary (`components/NotFound.tsx`).
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const location = useLocation();
  const copy = ROUTE_ERROR_COPY[routeErrorKind(error, useOnline())];
  const stack = import.meta.env.DEV && error instanceof Error ? error.stack : undefined;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="max-w-page px-margin mx-auto w-full flex-1 py-12"
    >
      <title>{copy.title}</title>
      <h1 className="type-display text-on-surface">{copy.title}</h1>
      <p className="text-on-surface-secondary mt-4 max-w-[48ch]">{copy.message}</p>
      <div className="mt-8 flex flex-wrap gap-4">
        {copy.canRetry ? (
          <a
            href={`${location.pathname}${location.search}`}
            className={`button-primary ${rootErrorLinkClass}`}
          >
            Try again
          </a>
        ) : null}
        <a href="/" className={`button-outline ${rootErrorLinkClass}`}>
          Go to the homepage
        </a>
      </div>
      {stack ? (
        // Wrapped, not scrolled: a scrolling box would need to take keyboard focus.
        <pre className="border-border mt-6 w-full rounded border p-4 text-sm break-words whitespace-pre-wrap">
          <code>{stack}</code>
        </pre>
      ) : null}
    </main>
  );
}
