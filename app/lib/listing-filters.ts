// The filters on collection and search pages that Shopify can't answer alone. Which filters show,
// their order and names are set in Shopify admin › Apps › Search & Discovery › Filters; their
// values are the products' Pet, Type, Size, Colour and Brand fields (Products › a product ›
// Metafields). Shopify has no "on sale" filter, so this adds one, worked out from live prices: a
// tag or field saying "on sale" would go stale. Pure, so it's tested without React.
import { gql, isFilterInputActive, type ProductFilter } from "@shopify/hydrogen";
import type { ProductFilter as StorefrontApiProductFilter } from "@shopify/hydrogen/storefront-api-types";

import type { BrowseFilter, BrowseFilterValue } from "~/components/CollectionBrowse";
import { compareMoney } from "~/lib/money";

/** The most products the Storefront API lists at once: sale products past these are missed. */
export const SALE_PRODUCT_LIMIT = 250;

/** No product has this field. Written like one, it travels in the URL as Shopify's filters do. */
const ON_SALE = { namespace: "custom", key: "on_sale", value: "true" };

/** The product fields used as filters, all in the `custom` namespace. */
const FACT_KEYS = ["pet", "type", "size", "colour", "brand"] as const;

const SIZE_ORDER = ["Extra small", "Small", "Medium", "Large", "Extra large"];

/** What the sale filter needs to know about a product, to count it. */
export const SALE_FACTS_FRAGMENT = /* @__PURE__ */ gql(`
  fragment SaleFacts on Product {
    variants(first: 100) {
      nodes {
        availableForSale
        price {
          amount
        }
      }
    }
    priceRange {
      minVariantPrice {
        amount
        currencyCode
      }
    }
    compareAtPriceRange {
      minVariantPrice {
        amount
        currencyCode
      }
    }
    pet: metafield(namespace: "custom", key: "pet") {
      value
    }
    type: metafield(namespace: "custom", key: "type") {
      value
    }
    size: metafield(namespace: "custom", key: "size") {
      value
    }
    colour: metafield(namespace: "custom", key: "colour") {
      value
    }
    brand: metafield(namespace: "custom", key: "brand") {
      value
    }
  }
`);

type Money = { amount: string; currencyCode: string };
type Priced = {
  priceRange: { minVariantPrice: Money };
  compareAtPriceRange: { minVariantPrice: Money };
};
type Variant = { availableForSale: boolean; price: { amount: string } };
export type SaleFacts = Priced & {
  variants: { nodes: readonly Variant[] };
} & { [Key in (typeof FACT_KEYS)[number]]?: { value: string } | null };

/** Whether a product's card shows the Sale badge and a crossed-out price. */
export function isOnSale({ priceRange, compareAtPriceRange }: Priced): boolean {
  return compareMoney(compareAtPriceRange.minVariantPrice, priceRange.minVariantPrice) > 0;
}

export function isOnSaleFilter({ productMetafield }: ProductFilter): boolean {
  return (
    productMetafield?.namespace === ON_SALE.namespace &&
    productMetafield.key === ON_SALE.key &&
    productMetafield.value === ON_SALE.value
  );
}

/** The value of one of the product fields above that a filter asks for, or null. */
function factFilter(filter: ProductFilter) {
  const { namespace, key, value } = filter.productMetafield ?? {};
  const known = FACT_KEYS.find((name) => namespace === "custom" && name === key);
  return known && value != null ? { key: known, value } : null;
}

/** Filters that share a name widen each other; those with different names narrow the list. */
function filterName(filter: ProductFilter): string | null {
  if (filter.price) return "price";
  if (filter.available != null) return "available";
  return factFilter(filter)?.key ?? null;
}

/** A list field holds JSON (`["Small","Medium"]`), a single one the text itself. */
export function factValues(value: string | undefined): string[] {
  if (!value) return [];
  if (!value.startsWith("[")) return [value];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function matches(product: SaleFacts, variant: Variant, filter: ProductFilter): boolean {
  const { price, available } = filter;
  if (price) {
    const amount = Number(variant.price.amount);
    return amount >= (price.min ?? 0) && amount <= (price.max ?? Infinity);
  }
  if (available != null) return variant.availableForSale === available;
  const fact = factFilter(filter);
  return !fact || factValues(product[fact.key]?.value).includes(fact.value);
}

/** The product's variants that fit. As Shopify does, one variant has to fit stock and price both. */
function matchingVariants(product: SaleFacts, filters: readonly ProductFilter[]): Variant[] {
  const names = [...new Set(filters.map(filterName))];
  return product.variants.nodes.filter((variant) =>
    names.every((name) =>
      filters.some((each) => filterName(each) === name && matches(product, variant, each)),
    ),
  );
}

function countMatching(products: readonly SaleFacts[], filters: readonly ProductFilter[]): number {
  return products.filter((product) => matchingVariants(product, filters).length > 0).length;
}

/** The URL's filters, split into the sale filter and those Shopify answers. */
export function splitSaleFilter(filters: readonly ProductFilter[]) {
  const others = filters.filter((filter) => !isOnSaleFilter(filter));
  const onSale = others.length < filters.length;
  // Every sale product is needed to count each filter's values, whatever else is ticked. Filters
  // that can't be matched here (a typed `filter.p.tag=…`) still narrow them.
  const forCounts = onSale ? others.filter((filter) => filterName(filter) === null) : others;
  return {
    onSale,
    filters: forStorefront(others),
    saleFilters: forStorefront(forCounts),
    active: others,
  };
}

function forStorefront(filters: ProductFilter[]) {
  return filters.length > 0 ? (filters as StorefrontApiProductFilter[]) : undefined;
}

function readInput(input: string | null | undefined): ProductFilter | null {
  try {
    return input ? (JSON.parse(input) as ProductFilter) : null;
  } catch {
    return null;
  }
}

/** Shopify's counts are for every product: with the sale filter on, count sale products only. */
function countSaleProducts<Filter extends BrowseFilter>(
  filter: Filter,
  products: readonly SaleFacts[],
  active: readonly ProductFilter[],
): Filter {
  if (filter.type === "PRICE_RANGE") {
    const others = active.filter((each) => !each.price);
    const prices = products.flatMap((product) =>
      matchingVariants(product, others).map(({ price }) => Number(price.amount)),
    );
    if (prices.length === 0) return filter;
    const input = JSON.stringify({ price: { min: Math.min(...prices), max: Math.max(...prices) } });
    return { ...filter, values: filter.values.map((value) => ({ ...value, input })) };
  }
  const values = filter.values.flatMap((value) => {
    const asked = readInput(value.input);
    const name = asked && filterName(asked);
    if (!asked || !name) return [value];
    const others = active.filter((each) => filterName(each) !== name);
    const count = countMatching(products, [...others, asked]);
    // A ticked value stays, so it can be unticked.
    return count > 0 || isFilterInputActive([...active], value.input ?? "")
      ? [{ ...value, count }]
      : [];
  });
  return { ...filter, values };
}

function sizeRank({ label }: BrowseFilterValue): number {
  const rank = SIZE_ORDER.indexOf(label);
  return rank === -1 ? SIZE_ORDER.length : rank;
}

/**
 * The page's filters: "On sale" first when anything is, then Search & Discovery's. Sizes run from
 * small to large. `handle` is the collection's: a dog or cat page leaves out Pet, and a sale page
 * On sale, as every product there has it.
 */
export function listingFilters<Filter extends BrowseFilter>({
  filters,
  products,
  active,
  onSale,
  handle = "",
}: {
  filters: readonly Filter[];
  /** What `saleFilters` found. */
  products: readonly SaleFacts[];
  active: readonly ProductFilter[];
  onSale: boolean;
  handle?: string;
}): BrowseFilter[] {
  const saleProducts = products.filter(isOnSale);
  const shown = filters
    .filter(({ id }) => id !== "filter.p.m.custom.pet" || !/^(?:dog|cat)s?(?:-|$)/.test(handle))
    .map((filter) => (onSale ? countSaleProducts(filter, saleProducts, active) : filter))
    .map((filter) =>
      filter.id === "filter.p.m.custom.size"
        ? { ...filter, values: [...filter.values].sort((a, b) => sizeRank(a) - sizeRank(b)) }
        : filter,
    )
    .filter(({ values }) => values.length > 0);

  const count = countMatching(saleProducts, active);
  if (/(?:^|-)sale$/.test(handle) || (count === 0 && !onSale)) return shown;
  const input = JSON.stringify({ productMetafield: ON_SALE });
  const value = { id: "on-sale", label: "On sale", count, input };
  return [{ id: "on-sale", label: "Offers", type: "LIST", values: [value] }, ...shown];
}
