// What a shopper types in a quantity box, as a quantity the cart can use. A box can be empty or
// half typed while someone edits it, so these decide what counts in the meantime, for the product
// page's box (`routes/product.tsx`) and each cart line's (`components/CartDrawer.tsx`).

/** The fewest the product page adds, and what an empty box counts as. */
export const MIN_QUANTITY = 1;
/** The most the product page adds at once. */
export const MAX_QUANTITY = 99;

/** `quantity`, or the nearest one the product page can add. */
export function clampQuantity(quantity: number): number {
  return Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, quantity));
}

/**
 * The quantity the product page adds for what's in its box: always a whole number it can add.
 * An empty box counts as one, never as the last number typed, so nobody buys more than they see.
 */
export function quantityFromText(text: string): number {
  const typed = Math.trunc(Number(text));
  return Number.isNaN(typed) ? MIN_QUANTITY : clampQuantity(typed);
}

/**
 * Whether a cart line's box holds a quantity to send. "0" is one, and removes the line. An empty
 * box isn't: Hydrogen would read it as 0 and remove the line too.
 */
export function isQuantityText(text: string): boolean {
  return /^\d+$/.test(text);
}
