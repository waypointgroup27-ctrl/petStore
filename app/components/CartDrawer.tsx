import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
import { Link, useRouteLoaderData } from "react-router";

import { cartSummaryMessage } from "~/lib/announcements";
import { useCart, useCartForm } from "~/lib/cart";
import { cartChangeMessage, recordCartChange, takeCartChange } from "~/lib/cart-announcements";
import { closeCartDrawer, configureOpenCartAction, CART_DRAWER_ID } from "~/lib/cart-drawer";
import {
  canCheckOut,
  cartBannerMessages,
  dismissCartBannerMessages,
  isUnavailableLine,
  nameOfCartLine,
  NOTHING_DISMISSED,
  optionValuesLabel,
  visibleCartBannerMessages,
  type CartBannerDismissal,
} from "~/lib/cart-line";
import { checkoutHref } from "~/lib/checkout-url";
import { fixedWidthImage } from "~/lib/image";
import { lightDismiss } from "~/lib/light-dismiss";
import { useTouchScrollLock } from "~/lib/touch-scroll-lock";
import { announce } from "~/lib/live-announcer";
import { formatPrice } from "~/lib/money";
import { isQuantityText } from "~/lib/quantity";
import { useIsStaging } from "~/lib/staging";
import type { loader as rootLoader } from "~/root";

import { CloseIcon, MinusIcon, PlusIcon, TrashIcon } from "./Icons";
import { publishCartViewed } from "./AnalyticsTrackers";
import { LiveAnnouncer } from "./LiveAnnouncer";
import { CheckoutTurnedOff } from "./StagingNotices";
import { lazyPart, WhenIdle } from "./WhenIdle";

/**
 * The cart's errors and warnings, in one alert. Used in the drawer and on `/cart`. Dismiss hides
 * what's shown: errors until a new failure, warnings until their cause changes. Dismiss removes
 * its own button, so it hands focus to `focusAfterDismiss` (the drawer's or the page's heading)
 * rather than dropping it to <body>.
 */
export function CartErrorBanner({
  className = "",
  focusAfterDismiss,
}: {
  className?: string;
  focusAfterDismiss: string;
}) {
  const errors = useCart((state) => state.errors);
  const lines = useCart((state) => state.data.lines.nodes);
  const [dismissal, setDismissal] = useState<CartBannerDismissal>(NOTHING_DISMISSED);
  const messages = useMemo(
    () => visibleCartBannerMessages(cartBannerMessages(errors, lines), dismissal),
    [errors, lines, dismissal],
  );

  if (messages.length === 0) return null;

  return (
    <div
      className={`border-border bg-surface-secondary rounded p-3 text-sm ${className}`}
      role="alert"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          {messages.map((message) => (
            <p
              key={message.key}
              className={message.kind === "error" ? "text-critical" : "text-on-surface"}
            >
              {message.text}
            </p>
          ))}
        </div>
        <button
          type="button"
          className="button-ghost focus-visible:outline-accent inline-flex min-h-11 min-w-11 items-center justify-center rounded px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => {
            document.getElementById(focusAfterDismiss)?.focus();
            setDismissal(dismissCartBannerMessages(dismissal, messages));
          }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function hasPendingCost(pending: {
  cost?: boolean;
  discountCodes: Set<string>;
  lines: Set<string>;
}): boolean {
  return pending.cost ?? (pending.lines.size > 0 || pending.discountCodes.size > 0);
}

type CartState = Parameters<Parameters<typeof useCart>[0]>[0];

/** True while a line, cost or discount change is in flight, so the cart shows Hydrogen's guess. */
function hasPendingChange(state: CartState): boolean {
  return state.pending.lines.size > 0 || hasPendingCost(state.pending);
}

/** True once nothing in the cart is in flight, revalidation included. */
function isCartSettled(state: CartState): boolean {
  return !hasPendingChange(state) && !("revalidating" in state && state.revalidating === true);
}

/**
 * Speaks the recorded cart change ("added", the new quantity, "removed") once the cart has been
 * busy and has settled again, from the cart drawer's region when it's open, else the page's.
 * Waiting for the settle means the message carries the server's totals, and a failure, which
 * its own alert explains, says nothing here.
 */
function useCartChangeAnnouncements() {
  const settled = useCart(isCartSettled);
  const lines = useCart((state) => state.data.lines.nodes);
  const total = useCart((state) => state.data.cost.totalAmount);
  const errorsUpdatedAt = useCart((state) => state.errors.lastUpdatedAt);
  const sawBusy = useRef(false);

  useEffect(() => {
    if (!settled) {
      sawBusy.current = true;
      return;
    }
    if (!sawBusy.current) return;
    sawBusy.current = false;
    const change = takeCartChange();
    if (!change) return;
    const message = cartChangeMessage(change, { lines, total, errorsUpdatedAt });
    if (message) announce(message);
  }, [settled, lines, total, errorsUpdatedAt]);
}

type CartLineView = {
  id: string;
  quantity: number;
  cost: { totalAmount: { amount: string; currencyCode: string } };
  attributes?: Array<{ key: string; value: string | null }>;
  merchandise?: {
    title?: string | null;
    selectedOptions?: Array<{ name: string; value: string }> | null;
    image?: { url: string; altText?: string | null } | null;
    product?: { title?: string | null; handle?: string | null } | null;
  } | null;
};

export function CartLineItem({
  line,
  emptyCartFocusId,
}: {
  line: CartLineView;
  emptyCartFocusId: string;
}) {
  const { formProps, register } = useCartForm();
  const pendingLines = useCart((state) => state.pending.lines);
  const lineError = useCart((state) => state.errors.lines.get(line.id));
  const merchandise = line.merchandise;
  const product = merchandise?.product;
  const pending = pendingLines.has(line.id);
  const unavailable = isUnavailableLine(line);
  const optionText = optionValuesLabel(merchandise?.selectedOptions?.map((option) => option.value));
  const lineName = nameOfCartLine(line);
  const errorId = `cart-line-error-${line.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  // For an empty box, or one without a number in it: puts the line's quantity back and says it,
  // rather than remove the line or leave the box wrong.
  const keepQuantity = (input: HTMLInputElement) => {
    input.value = String(line.quantity);
    announce(`${lineName}, quantity ${line.quantity}.`);
  };

  // Records the change, for the announcement once it settles. Removing a line unmounts the
  // control that holds focus, so focus moves to the same control on a neighbouring line (or
  // `emptyCartFocusId`) while the line still exists.
  const recordChangeAndKeepFocus = (event: SubmitEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    const intent = event.nativeEvent.submitter?.getAttribute("value");
    const quantityInput = form.querySelector<HTMLInputElement>('input[name="quantity"]');
    if (intent === "set" && quantityInput && !isQuantityText(quantityInput.value)) {
      event.preventDefault();
      keepQuantity(quantityInput);
      return;
    }
    const removesLine =
      intent === "remove" ||
      (intent === "decrease" && line.quantity <= 1) ||
      (intent === "set" && Number(quantityInput?.value) <= 0);
    recordCartChange({ kind: removesLine ? "removed" : "updated", lineName, lineId: line.id });
    if (!removesLine || !form.contains(document.activeElement)) return;

    const item = form.closest("li");
    const neighbour = item?.nextElementSibling ?? item?.previousElementSibling;
    const selector = intent === "set" ? 'input[name="quantity"]' : `button[value="${intent}"]`;
    // An unavailable neighbour has no quantity controls, only Remove.
    const target =
      neighbour?.querySelector<HTMLElement>(selector) ??
      neighbour?.querySelector<HTMLElement>('button[value="remove"]') ??
      document.getElementById(emptyCartFocusId);
    target?.focus();
  };

  return (
    <li
      // Wraps the details under the photo when there's no room beside it (a large default font).
      className="flex flex-wrap gap-3 py-4"
      data-testid="cart-line"
      {...(pending ? { "aria-busy": "true" } : {})}
    >
      <div className="bg-surface-secondary size-20 shrink-0 overflow-hidden">
        {merchandise?.image ? (
          // Decorative: the line's name, with its option, is right beside it. The photo's alt
          // text describes it for the product page and would only repeat the name here.
          <img
            {...fixedWidthImage(merchandise.image.url, 80, 1)}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="type-body-sm text-on-surface font-medium">
          {product?.handle ? (
            <Link
              to={`/products/${product.handle}`}
              className="text-on-surface inline-flex min-h-11 items-center no-underline"
              onClick={() => closeCartDrawer()}
            >
              {product.title ?? merchandise?.title ?? "Product"}
            </Link>
          ) : (
            (product?.title ?? merchandise?.title ?? "Product")
          )}
        </p>
        {optionText ? <p className="text-on-surface-secondary mt-1 text-xs">{optionText}</p> : null}
        {line.attributes
          ?.filter((attr) => !attr.key.startsWith("_") && attr.value != null)
          .map((attr) => (
            <p key={attr.key} className="text-on-surface-secondary mt-1 text-xs italic">
              {attr.key}: {attr.value}
            </p>
          ))}
        {unavailable ? (
          // Shopify keeps a line it can't sell at quantity 0. Say so, rather than show £0.00.
          <p className="text-on-surface mt-2 text-sm font-medium">Unavailable</p>
        ) : (
          <p className="text-on-surface mt-2 text-sm">
            {formatPrice(line.cost.totalAmount)}
            {/* In words, as on the total below: fading the line would make it hard to read. */}
            {pending ? <span aria-hidden="true"> (updating)</span> : null}
          </p>
        )}
        <form
          {...formProps({ beforeSubmit: recordChangeAndKeepFocus })}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <button {...register("set")} />
          <input type="hidden" {...register("lineId", { value: line.id })} />
          {unavailable ? null : (
            <div className="quantity-selector-outlined rounded-input inline-flex items-center">
              <button
                type="submit"
                {...register("decrease")}
                className="text-on-surface-secondary hover:text-on-surface hover:bg-surface-secondary disabled:hover:bg-transparent inline-flex size-12 cursor-pointer items-center justify-center disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-[color,background-color,transform] motion-safe:active:scale-[0.90]"
                aria-label={`Decrease quantity for ${lineName}`}
              >
                <MinusIcon />
              </button>
              <input
                {...register("quantity", { value: line.quantity, interactive: true })}
                className="number-reset text-on-surface h-12 w-12 rounded-none border-0 bg-transparent p-0 text-center text-base"
                aria-label={`Quantity for ${lineName}`}
                aria-describedby={lineError?.userErrors.length ? errorId : undefined}
                aria-invalid={lineError?.userErrors.length ? true : undefined}
                // The browser's own check (Hydrogen's `pattern`) stops anything but digits before
                // the form submits. An empty box passes it, and is caught as the form submits.
                onInvalid={(event) => {
                  event.preventDefault();
                  keepQuantity(event.currentTarget);
                }}
              />
              <button
                type="submit"
                {...register("increase")}
                className="text-on-surface-secondary hover:text-on-surface hover:bg-surface-secondary disabled:hover:bg-transparent inline-flex size-12 cursor-pointer items-center justify-center disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-[color,background-color,transform] motion-safe:active:scale-[0.90]"
                aria-label={`Increase quantity for ${lineName}`}
              >
                <PlusIcon />
              </button>
            </div>
          )}
          <button
            type="submit"
            {...register("remove")}
            className="text-on-surface-secondary hover:text-on-surface inline-flex size-12 items-center justify-center rounded motion-safe:transition-[color,transform] motion-safe:active:scale-[0.90]"
            aria-label={`Remove ${lineName}`}
          >
            <TrashIcon />
          </button>
        </form>
        {lineError?.userErrors.length ? (
          <p id={errorId} className="text-critical mt-2 text-sm" role="alert">
            {lineError.userErrors[0]?.message}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function CartLines() {
  const loading = useCart((state) => state.loading);
  const lines = useCart((state) => state.data.lines.nodes);

  if (loading) {
    return <p className="text-on-surface-secondary type-body-sm">Loading cart…</p>;
  }

  if (lines.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <p className="text-on-surface font-medium">Your cart is empty.</p>
        <p className="text-on-surface-secondary mt-2 text-sm">
          Looks like you haven&apos;t added anything to your cart yet.
        </p>
      </div>
    );
  }

  return (
    <ul role="list" className="divide-border -mt-4 divide-y">
      {lines.map((line) => (
        <CartLineItem key={line.id} line={line} emptyCartFocusId="cart-drawer-title" />
      ))}
    </ul>
  );
}

const ShopPayButton = lazyPart(() => import("./ShopPay").then((module) => module.ShopPayButton));

function CartFooter() {
  const cart = useCart((state) => state.data);
  const pending = useCart((state) => state.pending);
  const revalidating = useCart((state) => "revalidating" in state && state.revalidating === true);
  const staging = useIsStaging();
  const checkoutHost = useRouteLoaderData<typeof rootLoader>("root")?.checkoutHost;
  const hasLines = cart.lines.nodes.length > 0;
  const isPending = hasPendingCost(pending) || revalidating;

  if (!hasLines) return null;

  return (
    <div className="border-border shrink-0 border-t p-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between" aria-busy={isPending}>
          <span className="text-on-surface text-sm font-medium">
            Estimated total
            {isPending ? <span aria-hidden="true"> (updating)</span> : null}
          </span>
          <span
            className={`text-on-surface text-base font-medium ${isPending ? "text-on-surface-secondary" : ""}`}
          >
            {formatPrice(cart.cost.totalAmount)}
          </span>
        </div>
        <p className="text-on-surface-secondary text-xs">
          Taxes and shipping calculated at checkout
        </p>
        {!canCheckOut(cart) ? (
          <p className="text-on-surface text-sm">Nothing in your cart is available to buy.</p>
        ) : staging ? (
          <CheckoutTurnedOff />
        ) : cart.checkoutUrl ? (
          // Side by side on phones, where one full-width button above the other looked heavy.
          <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-3">
            {/* The box keeps the button's place until its code arrives. */}
            <WhenIdle fallback={<div className="min-h-11" />}>
              <ShopPayButton width="100%" borderRadius="2px" />
            </WhenIdle>
            <a
              href={checkoutHref(cart.checkoutUrl, checkoutHost)}
              className="rounded-button button-primary focus-visible:outline-accent inline-flex h-11 w-full items-center justify-center gap-2 px-4 text-sm font-medium no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97]"
            >
              Checkout
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CartDrawer() {
  const totalQuantity = useCart((state) => state.data.totalQuantity);
  const cart = useCart((state) => state.data);
  const loading = useCart((state) => state.loading);
  const changing = useCart(hasPendingChange);
  useCartChangeAnnouncements();
  useTouchScrollLock(CART_DRAWER_ID);

  useEffect(() => {
    configureOpenCartAction();
    const dialog = document.getElementById(CART_DRAWER_ID);
    if (!(dialog instanceof HTMLDialogElement)) return;
    const handleToggle = () => {
      if (dialog.open) publishCartViewed(cart);
    };
    dialog.addEventListener("toggle", handleToggle);
    return () => dialog.removeEventListener("toggle", handleToggle);
  }, [cart]);

  return (
    <dialog
      id={CART_DRAWER_ID}
      className="drawer-right bg-surface text-on-surface"
      aria-labelledby="cart-drawer-title"
      aria-describedby="cart-drawer-summary"
      data-testid="cart-drawer"
      {...lightDismiss}
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center py-2 ps-4 pe-2">
          <div className="flex flex-1 items-center gap-2">
            <h2
              id="cart-drawer-title"
              tabIndex={-1}
              className="text-on-surface text-lg font-medium"
            >
              Cart
            </h2>
            {/* The count is in the dialog's description, so it isn't read twice. */}
            <span className="cart-count-badge" aria-hidden="true">
              {totalQuantity}
            </span>
          </div>
          <button
            type="button"
            commandfor={CART_DRAWER_ID}
            command="close"
            className="button-icon focus-visible:outline-accent inline-flex size-icon-target cursor-pointer items-center justify-center rounded font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,opacity,transform] motion-safe:active:scale-[0.97]"
            aria-label="Close"
            onClick={() => closeCartDrawer()}
          >
            <CloseIcon />
          </button>
        </div>
        <p id="cart-drawer-summary" className="sr-only">
          {/* Quick add opens the drawer before Shopify answers, when the count and total are
              still the old ones (or Hydrogen's guess, which has no total). Its result is
              announced once the cart settles. */}
          {loading
            ? "Loading cart"
            : changing
              ? "Updating cart"
              : cartSummaryMessage(totalQuantity, cart.cost.totalAmount)}
        </p>
        <LiveAnnouncer />
        <CartErrorBanner className="mx-4 mb-2" focusAfterDismiss="cart-drawer-title" />
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">
          <CartLines />
        </div>
        <CartFooter />
      </div>
    </dialog>
  );
}
