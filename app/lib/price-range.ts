// The price filter's slider on collection and search pages (`PriceRangeFacet` in
// `components/CollectionBrowse.tsx`): how far it runs, and what its handles and boxes mean.
// Prices come from Shopify's price filter, which is always on; nothing is set in admin. Pure, so
// it's tested without React.
import { parseCollectionParams, type ProductFilter } from "@shopify/hydrogen";
import type { ProductFilter as StorefrontApiProductFilter } from "@shopify/hydrogen/storefront-api-types";

import type { BrowseFilter } from "~/components/CollectionBrowse";

/** The URL parameters Hydrogen reads the price limits from. */
export const PRICE_MIN_PARAM = "filter.v.price.gte";
export const PRICE_MAX_PARAM = "filter.v.price.lte";

/** One filter of the `unpriced` selection in the listing queries: only what the scale needs. */
type UnpricedFilter = { type?: string | null; values: readonly { input: string }[] };

/** What's in the Min and Max boxes. Empty means no limit. */
export type PriceDraft = { min: string; max: string };

/** What a price filter puts in the boxes. */
export function draftFromPrice(price: ProductFilter["price"]): PriceDraft {
  return { min: String(price?.min ?? ""), max: String(price?.max ?? "") };
}

/** Whether the boxes hold a minimum above their maximum. */
export function isCrossed({ min, max }: PriceDraft): boolean {
  return min !== "" && max !== "" && Number(min) > Number(max);
}

/**
 * The range the boxes mean. Two prices are a range whichever box each one is in: "£80 to £20"
 * would find nothing. A negative price is no limit.
 */
export function settleDraft(draft: PriceDraft): PriceDraft {
  const min = Number(draft.min) < 0 ? "" : draft.min;
  const max = Number(draft.max) < 0 ? "" : draft.max;
  return isCrossed({ min, max }) ? { min: max, max: min } : { min, max };
}

/** Whether both hold the same amounts, however they're written ("50." and "50"). */
export function samePrices(a: PriceDraft, b: PriceDraft): boolean {
  const same = (x: string, y: string) => (x === "" || y === "" ? x === y : Number(x) === Number(y));
  return same(a.min, b.min) && same(a.max, b.max);
}

/**
 * A listing's URL parameters with its price limits settled (`settleDraft`), or null when they
 * already are. The filter only makes settled ones, but a typed or shared link can hold anything.
 */
export function settlePriceParams(params: URLSearchParams): URLSearchParams | null {
  const { filters } = parseCollectionParams(params);
  const asked = draftFromPrice(filters.find((filter) => filter.price != null)?.price);
  const settled = settleDraft(asked);
  if (samePrices(asked, settled)) return null;
  const result = new URLSearchParams(params);
  for (const [name, value] of [
    [PRICE_MIN_PARAM, settled.min],
    [PRICE_MAX_PARAM, settled.max],
  ]) {
    if (value === "") result.delete(name);
    else result.set(name, value);
  }
  return result;
}

/**
 * The query variables for the listing without its price limits, which gives the slider its scale.
 * Not asked for by Load more (`loadMore`), which keeps the filters already on screen. A later page
 * opened on its own (`?after=`) does ask: it draws its own slider.
 */
export function unpricedVariables(filters: readonly ProductFilter[], loadMore: boolean) {
  const others = filters.filter((filter) => filter.price == null);
  return {
    withPriceRange: !loadMore,
    filtersButPrice: others.length > 0 ? (others as StorefrontApiProductFilter[]) : undefined,
  };
}

/** The prices in a price filter's `input`, or null when it has no usable maximum. */
function readPriceInput(input: string | null | undefined): { min: number; max: number } | null {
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
  return { min: "min" in price && typeof price.min === "number" ? price.min : 0, max: price.max };
}

/**
 * `filters` with the price filter's range taken from the same listing without its price limits:
 * its price filter (`unpriced`) and its cheapest product's price. Shopify answers a "£20 to £50"
 * listing with a range of £20 to £50, so the slider would shrink to whatever was last picked, and
 * it gives £0 as the lowest price whatever the products cost.
 */
export function withFullPriceRange<Filter extends BrowseFilter>(
  filters: readonly Filter[],
  unpriced: readonly UnpricedFilter[] | null | undefined,
  cheapest?: string,
): Filter[] {
  const range = readPriceInput(
    unpriced?.find((filter) => filter.type === "PRICE_RANGE")?.values[0]?.input,
  );
  if (!range) return [...filters];
  const min = Number(cheapest) || range.min;
  const input = JSON.stringify({ price: { min, max: range.max } });
  return filters.map((filter) =>
    filter.type === "PRICE_RANGE"
      ? { ...filter, values: filter.values.map((value) => ({ ...value, input })) }
      : filter,
  );
}

/** The slider's scale in whole pounds. */
export type PriceScale = {
  /** The top end: the dearest price, rounded up so it's never cut off. */
  ceiling: number;
  /** The highest useful minimum: the dearest price, rounded down. Above it nothing matches. */
  topMin: number;
  /** The lowest useful maximum: the cheapest price, rounded up. Below it nothing matches. */
  bottomMax: number;
};

/** Null when there's no usable price, or too little range to slide along. */
export function priceScale(filter: Pick<BrowseFilter, "values">): PriceScale | null {
  const range = readPriceInput(filter.values[0]?.input);
  if (!range) return null;
  const ceiling = Math.ceil(range.max);
  if (ceiling < 2) return null;
  // Without the cheapest price (a later page), £1 still keeps "up to £0" off the slider.
  return { ceiling, topMin: Math.floor(range.max), bottomMax: Math.max(1, Math.ceil(range.min)) };
}

/**
 * The amount each handle stands for, as it's announced: exactly what's in its box, even beyond
 * the end of the track, or the end of the track when the box is empty.
 */
export function handleAmounts(draft: PriceDraft, ceiling: number): { low: number; high: number } {
  const { min, max } = settleDraft(draft);
  const amount = (value: string, empty: number) => {
    const typed = value.trim() === "" ? empty : Number(value);
    return Number.isFinite(typed) ? typed : empty;
  };
  const low = amount(min, 0);
  return { low, high: Math.max(low, amount(max, ceiling)) };
}

/** Where the handles sit for what's in the boxes: on the track, and never crossed. */
export function handlePositions(draft: PriceDraft, ceiling: number): { low: number; high: number } {
  const { low, high } = handleAmounts(draft, ceiling);
  return { low: Math.min(low, ceiling), high: Math.min(high, ceiling) };
}

/**
 * Where a handle at `from` goes when its input reads `value`. The input holds whole pounds, so at
 * £20.50 it reads 21, and one step right would read 22: a step goes to the next whole pound.
 */
function nextStop(from: number, value: number): number {
  const held = Math.round(from);
  if (value === held + 1) return Math.floor(from) + 1;
  if (value === held - 1) return Math.ceil(from) - 1;
  return value;
}

/**
 * The boxes after a handle moves to `value`. A handle stops at the other one, and where going
 * further would find nothing: the minimum at the dearest price, the maximum at the cheapest. (A
 * price typed beyond those stays; the handle just doesn't go further.) At its own end of the
 * track it means "no limit", so its box empties.
 */
export function moveHandle(
  draft: PriceDraft,
  handle: "min" | "max",
  value: number,
  { ceiling, topMin, bottomMax }: PriceScale,
): PriceDraft {
  const { low, high } = handlePositions(draft, ceiling);
  const boxes = settleDraft(draft);
  if (handle === "min") {
    const min = Math.min(nextStop(low, value), high, Math.max(topMin, low));
    return { ...boxes, min: min <= 0 ? "" : String(min) };
  }
  const max = Math.max(nextStop(high, value), low, Math.min(bottomMax, high));
  return { ...boxes, max: max >= ceiling ? "" : String(max) };
}
