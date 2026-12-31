// The address of a product page with one variant chosen, such as /products/dog-bed?Size=Small.
import { buildProductSelectionSearchParams, type SelectedOption } from "@shopify/hydrogen";

/**
 * `handle` is for a variant that belongs to another product, and `base` for search parameters to
 * keep. A product without options gets its plain address.
 */
export function variantUrl(
  product: { handle: string; options: readonly { name: string }[] },
  selectedOptions: readonly SelectedOption[],
  handle = product.handle,
  base: URLSearchParams = new URLSearchParams(),
): string {
  const params = buildProductSelectionSearchParams({
    selectedOptions: [...selectedOptions],
    optionNames: product.options.map((option) => option.name),
    base,
  });
  const query = params.toString();
  return `/products/${handle}${query ? `?${query}` : ""}`;
}
