// Accessible names for the controls on a cart line (quantity field, +, − and remove).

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
