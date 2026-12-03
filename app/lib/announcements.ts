// Text for the polite `role="status"` regions that tell screen-reader users about changes
// they can't see happen: a new variant on the product page and products added by Load more.
// Keep each message short; it is read out in full every time it changes.

import type { MoneyV2 } from "@shopify/hydrogen";

import { formatPrice } from "~/lib/money";

/** Announcement for a chosen option value, e.g. "Size M selected, £39.99" or "Size M selected, sold out". */
export function variantSelectedMessage(
  choice: { name: string; value: string },
  variant: { availableForSale: boolean; price: MoneyV2 },
): string {
  const outcome = variant.availableForSale ? formatPrice(variant.price) : "sold out";
  return `${choice.name} ${choice.value} selected, ${outcome}`;
}

/** Announcement after Load more appends products, e.g. "24 more products loaded". */
export function loadedMoreMessage(count: number): string {
  return `${count} more ${count === 1 ? "product" : "products"} loaded`;
}
