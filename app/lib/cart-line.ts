// Cart line helpers: the accessible names for each line's controls (quantity field, +, − and
// remove), and what to say when Shopify can't sell a line. Nothing here is edited in admin.

/** The option value Shopify gives a product that has no options. It names nothing. */
const DEFAULT_VARIANT_VALUE = "Default Title";

/**
 * Names a cart line for its controls: the product title, then the variant's option values,
 * so two sizes of one product don't share a name ("Harness, M / Red"). Without a title it
 * falls back to "item", which still reads as a sentence ("Quantity for item").
 */
export function cartLineName(
  productTitle: string | null | undefined,
  optionValues: readonly (string | null | undefined)[] = [],
): string {
  const title = productTitle?.trim() || "item";
  const options = optionValues
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value) && value !== DEFAULT_VARIANT_VALUE);
  return options.length ? `${title}, ${options.join(" / ")}` : title;
}

/** A cart warning as Hydrogen's cart store holds it (`errors.cart` and `errors.lines`). */
export type CartWarningView = { code: string; message: string };

/**
 * What to tell the shopper about a cart warning. Shopify adds a line it can't sell at quantity 0
 * and says so only in a warning, so the stock and location codes get plain copy naming the line.
 * Any other warning keeps Shopify's own message.
 */
export function cartWarningMessage(warning: CartWarningView, lineName?: string): string {
  const name = lineName?.trim() || "This item";
  switch (warning.code) {
    case "MERCHANDISE_OUT_OF_STOCK":
      return `Sorry, ${name} is sold out.`;
    case "MERCHANDISE_NOT_ENOUGH_STOCK":
      return `Sorry, there aren't enough of ${name} in stock, so your cart has fewer than you chose.`;
    case "PRODUCT_UNAVAILABLE_IN_BUYER_LOCATION":
      return `Sorry, ${name} isn't available where you are.`;
    default:
      return warning.message;
  }
}

/**
 * True for a line Shopify kept at quantity 0 because it can't be sold, such as a sold-out item.
 * The cart shows it as unavailable, with only a Remove button, rather than as a £0.00 line.
 */
export function isUnavailableLine(line: { quantity: number }): boolean {
  return line.quantity <= 0;
}
