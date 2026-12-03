// Cart line helpers: the accessible names for each line's controls (quantity field, +, − and
// remove), and what to say when Shopify can't sell a line. Nothing here is edited in admin.
import type { CartErrorState, CartWarning } from "@shopify/hydrogen";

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

/**
 * What to tell the shopper about a cart warning. Shopify adds a line it can't sell at quantity 0
 * and says so only in a warning, so the stock and location codes get plain copy naming the line.
 * Without a line name, and for any other warning, Shopify's own message stays: it names the
 * product itself.
 */
export function cartWarningMessage(warning: CartWarning, lineName?: string): string {
  const name = lineName?.trim();
  if (!name) return warning.message;
  switch (warning.code) {
    case "MERCHANDISE_OUT_OF_STOCK":
      return `Sorry, ${name} is sold out.`;
    case "MERCHANDISE_NOT_ENOUGH_STOCK":
      return `Sorry, we don't have as many of ${name} as you chose, so your cart has what's left.`;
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

/**
 * True when the cart holds something to buy. Lines Shopify couldn't sell stay in the cart at
 * quantity 0, so a cart can have lines and nothing to check out.
 */
export function canCheckOut(cart: { totalQuantity: number }): boolean {
  return cart.totalQuantity > 0;
}

/** The parts of a cart line its name is built from (see `cartLineName`). */
export type NameableCartLine = {
  id: string;
  merchandise?: {
    title?: string | null;
    selectedOptions?: ReadonlyArray<{ value: string }> | null;
    product?: { title?: string | null } | null;
  } | null;
};

/** `cartLineName` for a cart line as Hydrogen's cart store holds it. */
export function nameOfCartLine(line: NameableCartLine): string {
  return cartLineName(
    line.merchandise?.product?.title ?? line.merchandise?.title,
    line.merchandise?.selectedOptions?.map((option) => option.value),
  );
}

/** One message in the cart's alert banner. `key` stays the same while the cause does. */
export type CartBannerMessage = { key: string; kind: "error" | "warning"; text: string };

/**
 * Everything the cart's alert banner can say: errors first, then warnings. A line's warnings name
 * the line, and only lines still in the cart count, since a removed line has nothing to explain.
 * Repeated text is shown once.
 */
export function cartBannerMessages(
  errors: CartErrorState,
  lines: readonly NameableCartLine[],
): CartBannerMessage[] {
  const errorTexts = [
    ...errors.network,
    ...errors.cart.userErrors,
    ...[...errors.lines.values()].flatMap((group) => group.userErrors),
  ].map((error) => error.message);
  const messages: CartBannerMessage[] = errorTexts.map((text) => ({
    key: `error:${text}`,
    kind: "error",
    text,
  }));
  for (const warning of errors.cart.warnings) {
    messages.push({
      key: `cart:${warning.code}:${warning.message}`,
      kind: "warning",
      text: cartWarningMessage(warning),
    });
  }
  for (const line of lines) {
    for (const warning of errors.lines.get(line.id)?.warnings ?? []) {
      messages.push({
        key: `${line.id}:${warning.code}`,
        kind: "warning",
        text: cartWarningMessage(warning, nameOfCartLine(line)),
      });
    }
  }
  const seen = new Set<string>();
  return messages.filter(({ text }) => {
    if (seen.has(text)) return false;
    seen.add(text);
    return true;
  });
}

/** What the shopper has dismissed: errors up to a time, and warnings by key. */
export type CartBannerDismissal = { errorsBefore: number; warnings: ReadonlySet<string> };

/**
 * The messages still to show after a dismissal. An error shows again only when a new one has been
 * recorded since (`lastUpdatedAt`). A warning is hidden by its key: Shopify repeats a sold-out
 * line's warning in every cart response, which re-stamps the time, so a time alone would bring
 * it back on every change.
 */
export function visibleCartBannerMessages(
  messages: readonly CartBannerMessage[],
  lastUpdatedAt: number,
  dismissal: CartBannerDismissal,
): CartBannerMessage[] {
  return messages.filter((message) =>
    message.kind === "warning"
      ? !dismissal.warnings.has(message.key)
      : lastUpdatedAt > dismissal.errorsBefore,
  );
}
