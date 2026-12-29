// Cart line helpers: the accessible names for each line's controls (quantity field, +, − and
// remove), the option values shown under its title, and what to say when Shopify can't sell a
// line. The product page shares the check for a product with no options. Nothing here is edited
// in admin.
import type { CartErrorState, CartNetworkEntry, CartWarning } from "@shopify/hydrogen";

/** The option value Shopify gives a product that has no options. It names nothing. */
const DEFAULT_VARIANT_VALUE = "Default Title";

/**
 * True for the option Shopify gives a product that has none ("Title: Default Title"), so there's
 * nothing to choose or show. A real option with a single value ("Color: Black") isn't one.
 */
export function isPlaceholderOption(option: { values: readonly { name: string }[] }): boolean {
  return option.values.length === 1 && option.values[0]?.name === DEFAULT_VARIANT_VALUE;
}

/** A variant's option values as one label ("M / Red"). Empty for a product without options. */
export function optionValuesLabel(
  optionValues: readonly (string | null | undefined)[] = [],
): string {
  return optionValues
    .map((value) => value?.trim())
    .filter((value) => value && value !== DEFAULT_VARIANT_VALUE)
    .join(" / ");
}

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
  const options = optionValuesLabel(optionValues);
  return options ? `${title}, ${options}` : title;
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

/** Said for a cart request that never reached the shop. */
export const CART_CONNECTION_MESSAGE =
  "We couldn't reach the shop. Check your connection and try again.";

/**
 * Copy for a failed cart request. With an HTTP status, Hydrogen's message is already plain
 * ("Something went wrong updating your cart…"). Without one it's the browser's own, such as
 * "Failed to fetch" or "Load failed", so say what that means instead.
 */
export function cartNetworkMessage(entry: CartNetworkEntry): string {
  return entry.status === undefined ? CART_CONNECTION_MESSAGE : entry.message;
}

/**
 * One message in the cart's alert banner. A warning's `key` stays the same while its cause does.
 * An error's `sources` are the error entries behind it: Hydrogen records each new failure as a
 * new entry, and keeps an old one until its line changes again.
 */
export type CartBannerMessage = {
  key: string;
  kind: "error" | "warning";
  text: string;
  sources: readonly object[];
};

/**
 * Everything the cart's alert banner can say: errors first, then warnings. A line's warnings name
 * the line, and only lines still in the cart count, since a removed line has nothing to explain.
 * Repeated text is shown once.
 */
export function cartBannerMessages(
  errors: CartErrorState,
  lines: readonly NameableCartLine[],
): CartBannerMessage[] {
  const errorsByText = new Map<string, object[]>();
  const addError = (source: object, text: string) => {
    const sources = errorsByText.get(text);
    if (sources) sources.push(source);
    else errorsByText.set(text, [source]);
  };
  for (const entry of errors.network) addError(entry, cartNetworkMessage(entry));
  for (const error of errors.cart.userErrors) addError(error, error.message);
  for (const group of errors.lines.values()) {
    for (const error of group.userErrors) addError(error, error.message);
  }

  const messages: CartBannerMessage[] = [...errorsByText].map(([text, sources]) => ({
    key: `error:${text}`,
    kind: "error",
    text,
    sources,
  }));
  for (const warning of errors.cart.warnings) {
    messages.push({
      key: `cart:${warning.code}:${warning.message}`,
      kind: "warning",
      text: cartWarningMessage(warning),
      sources: [],
    });
  }
  for (const line of lines) {
    for (const warning of errors.lines.get(line.id)?.warnings ?? []) {
      messages.push({
        key: `${line.id}:${warning.code}`,
        kind: "warning",
        text: cartWarningMessage(warning, nameOfCartLine(line)),
        sources: [],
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

/** What the shopper has dismissed: error entries, and warnings by key. */
export type CartBannerDismissal = {
  errors: ReadonlySet<object>;
  warnings: ReadonlySet<string>;
};

/** Nothing dismissed yet. */
export const NOTHING_DISMISSED: CartBannerDismissal = { errors: new Set(), warnings: new Set() };

/**
 * The messages still to show after a dismissal. An error shows again only for a new failure, a
 * new entry. A warning is hidden by its key: Shopify repeats a sold-out line's warning in every
 * cart response, so it comes back as a new object each time.
 */
export function visibleCartBannerMessages(
  messages: readonly CartBannerMessage[],
  dismissal: CartBannerDismissal,
): CartBannerMessage[] {
  return messages.filter((message) =>
    message.kind === "warning"
      ? !dismissal.warnings.has(message.key)
      : message.sources.some((source) => !dismissal.errors.has(source)),
  );
}

/** `dismissal` plus everything in `shown`, for the banner's Dismiss button. */
export function dismissCartBannerMessages(
  dismissal: CartBannerDismissal,
  shown: readonly CartBannerMessage[],
): CartBannerDismissal {
  return {
    errors: new Set([...dismissal.errors, ...shown.flatMap((message) => message.sources)]),
    warnings: new Set([
      ...dismissal.warnings,
      ...shown.filter((message) => message.kind === "warning").map((message) => message.key),
    ]),
  };
}
