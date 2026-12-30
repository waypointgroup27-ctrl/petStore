import { ShopPayButton } from "@shopify/hydrogen/react";
import { useEffect } from "react";
import { Link, useRouteLoaderData } from "react-router";

import { publishCartViewed } from "~/components/AnalyticsTrackers";
import { CartErrorBanner, CartLineItem } from "~/components/CartDrawer";
import { EmptyPanel, PET_ACTIONS } from "~/components/EmptyPanel";
import { PaymentMethodIcon } from "~/components/PaymentMethodIcon";
import { CheckoutTurnedOff } from "~/components/StagingNotices";
import { useCart } from "~/lib/cart";
import { canCheckOut } from "~/lib/cart-line";
import { checkoutHref } from "~/lib/checkout-url";
import { formatPrice } from "~/lib/money";
import { pageMeta } from "~/lib/seo";
import { useIsStaging } from "~/lib/staging";
import { buttonClass } from "~/lib/ui";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/cart";

export function meta({ error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [];
  // No path: robots.txt keeps the cart out of search engines (routes/robots.ts).
  return pageMeta({
    rootMatch: matches[0],
    title: "Cart",
    description: `See what’s in your ${getShopNameFromRootMatch(matches[0])} cart, change it, or check out.`,
  });
}

export default function CartRoute() {
  const cart = useCart((state) => state.data);
  const loading = useCart((state) => state.loading);
  const staging = useIsStaging();
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const paymentMethods = rootData?.shopInfo.paymentMethods ?? [];
  const lines = cart.lines.nodes;

  useEffect(() => {
    publishCartViewed(cart);
  }, [cart]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="max-w-page px-margin mx-auto w-full flex-1 pt-10 pb-20 md:pb-28"
    >
      <h1
        id="cart-page-title"
        tabIndex={-1}
        className="font-heading text-on-surface mb-8 text-[clamp(2rem,1.55rem_+_1.8vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em]"
      >
        Your cart
      </h1>
      {loading ? <p className="text-on-surface-secondary">Loading cart…</p> : null}
      {!loading && lines.length === 0 ? (
        <EmptyPanel heading="Your cart is empty" actions={PET_ACTIONS}>
          Find something for your dog or cat.
        </EmptyPanel>
      ) : null}
      {lines.length > 0 ? (
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
          <div className="lg:col-span-2 empty:hidden">
            <CartErrorBanner focusAfterDismiss="cart-page-title" />
          </div>
          <section aria-labelledby="cart-items-heading">
            <h2 id="cart-items-heading" className="sr-only">
              Items
            </h2>
            <ul role="list" className="divide-border border-border divide-y border-y">
              {lines.map((line) => (
                <CartLineItem key={line.id} line={line} emptyCartFocusId="cart-page-title" />
              ))}
            </ul>
            <p className="mt-6">
              <Link to="/collections/all" className="pw-text-link text-on-surface">
                Continue shopping
              </Link>
            </p>
          </section>
          <aside
            className="bg-surface-secondary grid gap-4 rounded-[2px] p-6 lg:sticky lg:top-24"
            aria-labelledby="cart-summary-heading"
          >
            <h2
              id="cart-summary-heading"
              className="font-heading text-on-surface text-lg font-semibold"
            >
              Order summary
            </h2>
            <dl className="grid gap-2">
              <div className="flex justify-between gap-4">
                <dt className="text-on-surface-secondary">Delivery</dt>
                <dd className="text-on-surface">At checkout</dd>
              </div>
              <div className="border-border font-heading text-on-surface flex justify-between gap-4 border-t pt-3 text-lg font-semibold">
                <dt>Estimated total</dt>
                <dd>{formatPrice(cart.cost.totalAmount)}</dd>
              </div>
            </dl>
            <p className="text-on-surface-secondary text-sm">
              Delivery, taxes and any discounts are worked out at checkout.
            </p>
            {!canCheckOut(cart) ? (
              <p className="text-on-surface text-sm">Nothing in your cart is available to buy.</p>
            ) : staging ? (
              <CheckoutTurnedOff className="bg-surface" />
            ) : cart.checkoutUrl ? (
              <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-3">
                <a
                  href={checkoutHref(cart.checkoutUrl, rootData?.checkoutHost)}
                  className={buttonClass("primary", "w-full")}
                >
                  Checkout
                </a>
                <ShopPayButton width="100%" borderRadius="2px" />
              </div>
            ) : null}
            {paymentMethods.length > 0 ? (
              <ul
                role="list"
                aria-label="We accept"
                className="flex flex-wrap items-center justify-center gap-2"
              >
                {paymentMethods.map((method) => (
                  <li key={method} className="max-w-full">
                    <PaymentMethodIcon method={method} />
                  </li>
                ))}
              </ul>
            ) : null}
          </aside>
        </div>
      ) : null}
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
