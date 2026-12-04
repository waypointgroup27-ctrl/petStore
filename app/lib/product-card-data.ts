// Checks product card data that the browser reads back as JSON from this app's own resource routes
// (`api.recently-viewed.ts`, `api.products.ts`), so a broken or unexpected answer is dropped
// instead of crashing the card. The shape is `PRODUCT_CARD_FRAGMENT` in `components/ProductCard.tsx`.
import type { ProductCardData } from "~/components/ProductCard";

type Check = (value: unknown) => boolean;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString: Check = (value) => typeof value === "string";
const isNullableString: Check = (value) => value === null || typeof value === "string";
const isNullableNumber: Check = (value) => value === null || typeof value === "number";
const isBoolean: Check = (value) => typeof value === "boolean";

function hasFields(value: unknown, fields: Record<string, Check>): boolean {
  return isRecord(value) && Object.entries(fields).every(([key, check]) => check(value[key]));
}

const isMoney: Check = (value) => hasFields(value, { amount: isString, currencyCode: isString });

function isNodes(check: Check): Check {
  return (value) =>
    hasFields(value, {
      nodes: (nodes) => Array.isArray(nodes) && nodes.every(check),
    });
}

function nullable(check: Check): Check {
  return (value) => value === null || check(value);
}

const PRODUCT_CARD_FIELDS: Record<string, Check> = {
  handle: isString,
  title: isString,
  productType: isString,
  descriptor: nullable((value) => hasFields(value, { value: isString })),
  featuredImage: nullable((value) =>
    hasFields(value, {
      url: isString,
      altText: isNullableString,
      width: isNullableNumber,
      height: isNullableNumber,
    }),
  ),
  images: isNodes((value) =>
    hasFields(value, {
      url: isString,
      altText: isNullableString,
      width: isNullableNumber,
      height: isNullableNumber,
    }),
  ),
  availableForSale: isBoolean,
  variants: isNodes((value) =>
    hasFields(value, {
      id: isString,
      availableForSale: isBoolean,
      selectedOptions: (options) =>
        Array.isArray(options) && options.every((option) => hasFields(option, { value: isString })),
    }),
  ),
  priceRange: (value) => hasFields(value, { minVariantPrice: isMoney, maxVariantPrice: isMoney }),
  compareAtPriceRange: (value) => hasFields(value, { minVariantPrice: isMoney }),
};

/**
 * Whether a JSON value has every field a product card reads. Extra fields (such as search's
 * `__typename`) are allowed. Currency codes are checked as strings, not against Shopify's list.
 */
export function isProductCardData(value: unknown): value is ProductCardData {
  return hasFields(value, PRODUCT_CARD_FIELDS);
}

/** `value.products` when it's a list of product cards, else `null` (one bad card fails it all). */
export function readProductCards(value: unknown): ProductCardData[] | null {
  if (!isRecord(value) || !Array.isArray(value.products)) return null;
  const products: unknown[] = value.products;
  return products.every(isProductCardData) ? products : null;
}
