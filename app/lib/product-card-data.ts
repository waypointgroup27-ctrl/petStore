// Checks product card data that the browser reads back as JSON from this app's own resource routes
// (`api.recently-viewed.ts`, `api.products.ts`), so a broken or unexpected answer is dropped
// instead of crashing the card. The shape is `PRODUCT_CARD_FRAGMENT` in `components/ProductCard.tsx`.
import type { ProductCardData } from "~/components/ProductCard";

type Check = (value: unknown) => boolean;

/** Whether `value` is a plain JSON object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString: Check = (value) => typeof value === "string";
const isNullableString: Check = (value) => value === null || typeof value === "string";
const isNullableNumber: Check = (value) => value === null || typeof value === "number";
const isBoolean: Check = (value) => typeof value === "boolean";

function hasFields(value: unknown, fields: Record<string, Check>): boolean {
  return isRecord(value) && Object.entries(fields).every(([key, check]) => check(value[key]));
}

/** Whether `value` is a price as the Storefront API sends it. */
export const isMoney: Check = (value) =>
  hasFields(value, { amount: isString, currencyCode: isString });

/** Whether `value` is an image with its URL, alt text and size. */
export const isImage: Check = (value) =>
  hasFields(value, {
    url: isString,
    altText: isNullableString,
    width: isNullableNumber,
    height: isNullableNumber,
  });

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
  featuredImage: nullable(isImage),
  images: isNodes(isImage),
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

/** `value` when it has words. Some suppliers send a number such as "0" as the product type. */
export function readableLabel(value: string | null | undefined): string | null {
  const label = value?.trim();
  return label && /\p{L}/u.test(label) ? label : null;
}

/** Plain-language line under the (often branded) product name, e.g. "Y-Front Dog Harness". */
export function productDescriptor(product: {
  productType?: string | null;
  descriptor?: { value?: string | null } | null;
}): string | null {
  return readableLabel(product.descriptor?.value) ?? readableLabel(product.productType);
}
