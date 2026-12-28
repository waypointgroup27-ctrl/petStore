// The price filter's slider on collection and search pages (`PriceRangeFacet` in
// `components/CollectionBrowse.tsx`): how far it runs, and what its handles mean. Prices come
// from Shopify's price filter, which is always on; nothing is set in admin. Pure, so it's tested
// without React.
import type { ProductFilter } from "@shopify/hydrogen";
import type { ProductFilter as StorefrontApiProductFilter } from "@shopify/hydrogen/storefront-api-types";

import type { BrowseFilter } from "~/components/CollectionBrowse";

/** What's in the Min and Max boxes. Empty means no limit. */
export type PriceDraft = { min: string; max: string };

/**
 * The query variables for the listing without its price limits. Asked for only when there are
 * some: otherwise the listing itself has the whole range.
 */
export function unpricedVariables(filters: readonly ProductFilter[]) {
  const others = filters.filter((filter) => filter.price == null);
  return {
    priced: others.length < filters.length,
    filtersButPrice: others.length > 0 ? (others as StorefrontApiProductFilter[]) : undefined,
  };
}

/**
 * `filters` with the price filter's range taken from `unpriced`: the same listing without its
 * price limits. Shopify answers a "£20 to £50" listing with a range of £20 to £50, so the slider
 * would shrink to whatever was last picked.
 */
export function withFullPriceRange<Filter extends BrowseFilter>(
  filters: readonly Filter[],
  unpriced: readonly Pick<BrowseFilter, "type" | "values">[] | null | undefined,
): Filter[] {
  const input = unpriced?.find((filter) => filter.type === "PRICE_RANGE")?.values[0]?.input;
  return filters.map((filter) =>
    input && filter.type === "PRICE_RANGE"
      ? { ...filter, values: filter.values.map((value) => ({ ...value, input })) }
      : filter,
  );
}

/**
 * The slider's top end in whole pounds: the dearest price, rounded up so it's never cut off. Null
 * when there's no usable price, or too little range to slide along.
 */
export function priceCeiling(filter: Pick<BrowseFilter, "values">): number | null {
  const input = filter.values[0]?.input;
  if (!input) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("price" in parsed)) return null;
  const { price } = parsed;
  if (typeof price !== "object" || price === null || !("max" in price)) return null;
  if (typeof price.max !== "number" || !Number.isFinite(price.max)) return null;
  const ceiling = Math.ceil(price.max);
  return ceiling >= 2 ? ceiling : null;
}

/** Where the handles sit for what's in the boxes: on the track, and never crossed. */
export function handlePositions(draft: PriceDraft, ceiling: number): { low: number; high: number } {
  const onTrack = (value: string, empty: number) => {
    const amount = value.trim() === "" ? empty : Number(value);
    return Number.isFinite(amount) ? Math.min(Math.max(amount, 0), ceiling) : empty;
  };
  const low = onTrack(draft.min, 0);
  return { low, high: Math.max(low, onTrack(draft.max, ceiling)) };
}

/**
 * The boxes after a handle moves to `value`. A handle stops at the other one, and at its own end
 * of the track it means "no limit", so its box empties.
 */
export function moveHandle(
  draft: PriceDraft,
  handle: "min" | "max",
  value: number,
  ceiling: number,
): PriceDraft {
  const { low, high } = handlePositions(draft, ceiling);
  if (handle === "min") {
    const min = Math.min(value, high);
    return { ...draft, min: min <= 0 ? "" : String(min) };
  }
  const max = Math.max(value, low);
  return { ...draft, max: max >= ceiling ? "" : String(max) };
}
