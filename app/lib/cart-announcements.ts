// What to tell screen-reader users once a cart change has finished: "added", the new quantity,
// or "removed". The control that starts a change records it (`recordCartChange`); the cart
// drawer, which is on every page, speaks the message once the cart has settled (`CartDrawer.tsx`),
// through `announce` (`lib/live-announcer.ts`). A failed change says nothing here: its error
// alert already says what happened. The product page's Add to cart announces its own adds,
// because its form doesn't mark the cart busy (`routes/product.tsx`). Nothing here is edited in
// Shopify admin.

import type { MoneyV2 } from "@shopify/hydrogen";

import {
  addedToCartMessage,
  cartQuantityMessage,
  removedFromCartMessage,
} from "~/lib/announcements";

/** A change older than this when the cart settles is dropped rather than announced late. */
export const CART_CHANGE_STALE_MS = 20_000;

/**
 * A cart change a shopper started, the cart line's name for the message, and when it started (in
 * milliseconds since the epoch). A quantity change or removal names its line.
 */
export type CartChange =
  | { kind: "added"; lineName: string; at: number }
  | { kind: "updated" | "removed"; lineName: string; lineId: string; at: number };

// Omit that keeps a union a union (a plain Omit merges its members and loses `lineId`).
type WithoutTime<C> = C extends unknown ? Omit<C, "at"> : never;

/** A change as a control records it; the time is added then. */
export type StartedCartChange = WithoutTime<CartChange>;

/** The cart as it is once nothing is pending. */
export type SettledCart = {
  lines: readonly { id: string; quantity: number }[];
  total: MoneyV2;
  /** `errors.lastUpdatedAt` from the cart state: when the store last recorded any error. */
  errorsUpdatedAt: number;
};

let recorded: CartChange | null = null;

/** Records the change a control has just started. A newer change replaces an older one. */
export function recordCartChange(change: StartedCartChange, now = Date.now()): void {
  recorded = { ...change, at: now };
}

/** True when the cart recorded an error or warning after the change started. */
export function failedSince(change: Pick<CartChange, "at">, errorsUpdatedAt: number): boolean {
  return errorsUpdatedAt >= change.at;
}

/** Returns the recorded change, if any, and forgets it. */
export function takeCartChange(): CartChange | null {
  const change = recorded;
  recorded = null;
  return change;
}

/**
 * The message for a change once the cart has settled, or `null` when there's nothing to say:
 * the change failed or got a warning (its alert speaks instead), or it's stale.
 */
export function cartChangeMessage(
  change: CartChange,
  cart: SettledCart,
  now = Date.now(),
): string | null {
  if (failedSince(change, cart.errorsUpdatedAt)) return null;
  if (now - change.at > CART_CHANGE_STALE_MS) return null;
  const remainingTotal = cart.lines.length > 0 ? cart.total : null;

  switch (change.kind) {
    case "added":
      return addedToCartMessage(change.lineName);
    case "removed":
      return removedFromCartMessage(change.lineName, remainingTotal);
    case "updated": {
      const line = cart.lines.find((candidate) => candidate.id === change.lineId);
      // Taking the quantity to 0 removes the line.
      if (!line) return removedFromCartMessage(change.lineName, remainingTotal);
      return cartQuantityMessage(change.lineName, line.quantity, cart.total);
    }
  }
}
