// Tests for `lib/product-card-data.ts`: product cards read back as JSON in the browser.
import assert from "node:assert/strict";
import test from "node:test";

import type { ProductCardData } from "../app/components/ProductCard.tsx";
import {
  isProductCardData,
  productDescriptor,
  readProductCards,
} from "../app/lib/product-card-data.ts";

const money = { amount: "24.0", currencyCode: "GBP" } as const;

// Typed as the fragment's result, so `tsc` fails if the fixture drifts from PRODUCT_CARD_FRAGMENT.
const CARD: ProductCardData = {
  handle: "y-front-harness",
  title: "Y-Front Harness",
  productType: "Harness",
  descriptor: { value: "Padded dog harness" },
  featuredImage: { url: "https://cdn.shopify.com/a.jpg", altText: null, width: 800, height: 1000 },
  images: {
    nodes: [{ url: "https://cdn.shopify.com/a.jpg", altText: "Front", width: 800, height: 1000 }],
  },
  availableForSale: true,
  variants: {
    nodes: [
      {
        id: "gid://shopify/ProductVariant/1",
        availableForSale: true,
        selectedOptions: [{ value: "Default Title" }],
      },
    ],
  },
  priceRange: { minVariantPrice: money, maxVariantPrice: money },
  compareAtPriceRange: { minVariantPrice: money },
};

// The JSON round trip the browser sees.
const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

test("a card from the fragment passes, after a JSON round trip", () => {
  assert.equal(isProductCardData(json(CARD)), true);
});

test("optional parts may be null, and extra fields such as search's __typename are fine", () => {
  const card = { ...CARD, descriptor: null, featuredImage: null, __typename: "Product" };
  assert.equal(isProductCardData(json(card)), true);
});

test("a card missing a field the card reads, or with the wrong type, fails", () => {
  const broken: unknown[] = [
    null,
    "y-front-harness",
    [],
    { ...CARD, handle: 42 },
    { ...CARD, title: undefined },
    { ...CARD, availableForSale: "yes" },
    { ...CARD, featuredImage: { url: "https://cdn.shopify.com/a.jpg" } },
    { ...CARD, images: { nodes: "none" } },
    { ...CARD, images: { nodes: [{ altText: null }] } },
    { ...CARD, variants: { nodes: [{ availableForSale: true }] } },
    { ...CARD, variants: { nodes: [{ id: "v", availableForSale: true }] } },
    { ...CARD, priceRange: { minVariantPrice: money } },
    { ...CARD, compareAtPriceRange: { minVariantPrice: { amount: 24 } } },
    { ...CARD, descriptor: { value: null } },
  ];
  for (const value of broken) assert.equal(isProductCardData(json(value)), false);
});

test("readProductCards returns the list only when every card is valid", () => {
  assert.deepEqual(readProductCards(json({ products: [CARD, CARD] })), [CARD, CARD]);
  assert.deepEqual(readProductCards({ products: [] }), []);
  assert.equal(readProductCards({ products: [CARD, { handle: "x" }] }), null);
  assert.equal(readProductCards({ products: "none" }), null);
  assert.equal(readProductCards({}), null);
  assert.equal(readProductCards(null), null);
  assert.equal(readProductCards("Unexpected Server Error"), null);
});

test("the line under the name is the descriptor, else the product type, never a bare number", () => {
  assert.equal(productDescriptor(CARD), "Padded dog harness");
  assert.equal(productDescriptor({ descriptor: null, productType: " Harness " }), "Harness");
  // As imported: "0" and "4" showed under the product's name.
  assert.equal(productDescriptor({ descriptor: null, productType: "0" }), null);
  assert.equal(
    productDescriptor({ descriptor: { value: "4" }, productType: "Dog bed" }),
    "Dog bed",
  );
  assert.equal(productDescriptor({ descriptor: { value: " " }, productType: "" }), null);
});
