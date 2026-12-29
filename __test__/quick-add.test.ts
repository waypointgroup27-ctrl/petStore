// Tests for `lib/quick-add.ts`: checking the options endpoint's answer and matching choices to a
// variant.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { QuickAddOptions, QuickAddPhoto, QuickAddVariant } from "../app/lib/quick-add.ts";

// Resolve the `~/*` tsconfig path alias, so the module runs under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

const { findVariant, initialChoices, quickAddAnswer, quickAddEndpoint, readQuickAddOptions } =
  await import("../app/lib/quick-add.ts");
const { isProductHandle } = await import("../app/lib/product-handle.ts");

const photo = (name: string): QuickAddPhoto => ({
  url: `https://cdn.shopify.com/${name}.jpg`,
  altText: null,
  width: 800,
  height: 800,
});

const variant = (size: string, colour: string, availableForSale: boolean): QuickAddVariant => ({
  id: `gid://shopify/ProductVariant/${size}-${colour}`,
  availableForSale,
  price: { amount: "38.0", currencyCode: "GBP" },
  selectedOptions: [
    { name: "Size", value: size },
    { name: "Colour", value: colour },
  ],
  photo: colour === "Blue" ? photo("blue").url : null,
});

const variants = [
  variant("S", "Green", false),
  variant("M", "Green", true),
  variant("S", "Blue", true),
];
const options: QuickAddOptions = {
  options: [
    { name: "Size", optionValues: [{ name: "S" }, { name: "M" }] },
    { name: "Colour", optionValues: [{ name: "Green" }, { name: "Blue" }] },
  ],
  variants,
  photos: [photo("front"), photo("blue")],
};

test("handles are encoded into the endpoint, special characters included", () => {
  assert.equal(quickAddEndpoint("harness-lite™"), "/api/quick-add/harness-lite%E2%84%A2");
  assert.equal(quickAddEndpoint("a/../b"), "/api/quick-add/a%2F..%2Fb");
});

test("a handle from the URL is checked before it reaches Shopify", () => {
  for (const good of ["harness-lite", "harness-lite™", "a"]) assert.ok(isProductHandle(good), good);
  for (const bad of ["", "a b", "a/../b", "<script>", 'a"b', "a".repeat(256)]) {
    assert.ok(!isProductHandle(bad), bad);
  }
});

const product = (hasNextPage: boolean, images: QuickAddPhoto[]) => ({
  options: options.options,
  images: { nodes: images },
  variants: {
    pageInfo: { hasNextPage },
    nodes: variants.map(({ photo: url, ...rest }) => ({
      ...rest,
      image: url ? photo("blue") : null,
    })),
  },
});

test("a product with more variants than one page lists none, so nothing looks sold out", () => {
  const nothing = { options: [], variants: [], photos: [] };
  assert.deepEqual(quickAddAnswer(product(true, options.photos)), nothing);
});

test("each photo is listed once, with a variant's added when the product's list lacks it", () => {
  assert.deepEqual(quickAddAnswer(product(false, options.photos)), options);
  assert.deepEqual(quickAddAnswer(product(false, [photo("front")])), options);
});

test("a well-formed answer is read as it is", () => {
  assert.deepEqual(readQuickAddOptions(JSON.parse(JSON.stringify(options))), options);
});

test("anything else reads as null, so the sheet offers the product page", () => {
  const bad: unknown[] = [
    null,
    "Not Found",
    [],
    {},
    { ...options, options: "Size" },
    { ...options, options: [{ name: "Size" }] },
    // The loader's answer when there are too many variants to list.
    { options: [], variants: [], photos: [] },
    { ...options, photos: undefined },
    { ...options, photos: [{ url: 1 }] },
    { ...options, variants: [{ ...variants[0], photo: 1 }] },
    { ...options, variants: [null] },
    { ...options, variants: [{ ...variants[0], price: null }] },
    { ...options, variants: [{ ...variants[0], availableForSale: "yes" }] },
    { ...options, variants: [{ ...variants[0], selectedOptions: [{ name: "Size" }] }] },
  ];
  for (const value of bad) assert.equal(readQuickAddOptions(value), null, JSON.stringify(value));
});

test("the variant matches every choice, or there is none", () => {
  assert.equal(findVariant(variants, { Size: "S", Colour: "Blue" }), variants[2]);
  assert.equal(findVariant(variants, { Size: "M", Colour: "Blue" }), null);
  assert.equal(findVariant(variants, { Size: "S" }), null);
});

test("the first variant in stock is chosen to start with", () => {
  assert.deepEqual(initialChoices(variants), { Size: "M", Colour: "Green" });
  // All sold out: the first one, so the sheet can say so.
  assert.deepEqual(initialChoices([variants[0]]), { Size: "S", Colour: "Green" });
  assert.deepEqual(initialChoices([]), {});
});
