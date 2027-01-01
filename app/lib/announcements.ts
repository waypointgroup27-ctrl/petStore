// Text for the polite `role="status"` regions that tell screen-reader users about changes
// they can't see happen: a new variant on the product page, products added by Load more, and
// cart changes, plus the cart drawer's description. Keep each message short; it is read out in
// full every time it changes.

import type { MoneyV2 } from "@shopify/hydrogen";

import { formatPrice } from "~/lib/money";

/** Announcement for a chosen option value, e.g. "Size M selected, £39.99" or "Size M selected, sold out". */
export function variantSelectedMessage(
  choice: { label: string; value: string },
  variant: { availableForSale: boolean; price: MoneyV2 },
): string {
  const outcome = variant.availableForSale ? formatPrice(variant.price) : "sold out";
  return `${choice.label} ${choice.value} selected, ${outcome}`;
}

/** Announcement after Load more appends products, e.g. "24 more products loaded". */
export function loadedMoreMessage(count: number): string {
  return `${count} more ${count === 1 ? "product" : "products"} loaded`;
}

/** Announcement after an add, e.g. "Harness, M / Red added to your cart." */
export function addedToCartMessage(lineName: string): string {
  return `${lineName} added to your cart.`;
}

/** Announcement after a line's quantity changes, e.g. "Harness, M, quantity 2. Estimated total £78.00." */
export function cartQuantityMessage(lineName: string, quantity: number, total: MoneyV2): string {
  return `${lineName}, quantity ${quantity}. Estimated total ${formatPrice(total)}.`;
}

/** Announcement after a line goes, e.g. "Harness, M removed. Your cart is empty." */
export function removedFromCartMessage(lineName: string, remainingTotal: MoneyV2 | null): string {
  return remainingTotal
    ? `${lineName} removed. Estimated total ${formatPrice(remainingTotal)}.`
    : `${lineName} removed. Your cart is empty.`;
}

/**
 * The cart drawer's description, read when it opens, e.g. "2 items, estimated total £78.00".
 * Without it NVDA reads every piece of text in the dialog, Shop Pay's checkout URL included.
 * A total with no currency (a cart Shopify hasn't priced yet) would read "0.00", so it's left out.
 */
export function cartSummaryMessage(itemCount: number, total: MoneyV2): string {
  if (itemCount <= 0) return "Your cart is empty.";
  const items = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  return total.currencyCode ? `${items}, estimated total ${formatPrice(total)}` : items;
}
