// The shop's name, logo and payment methods for the layout and page titles (`lib/storefront-shop.ts`).
import assert from "node:assert/strict";
import test from "node:test";

import {
  FALLBACK_SHOP_NAME,
  formatPageTitle,
  getPaymentMethodLabels,
  getShopNameFromRootMatch,
  normalizeStorefrontShop,
  type StorefrontShopQueryData,
} from "../app/lib/storefront-shop.ts";

const shop = (changes: Partial<StorefrontShopQueryData> = {}): StorefrontShopQueryData => ({
  name: "Skye & Yogi",
  brand: null,
  paymentSettings: { acceptedCardBrands: [], supportedDigitalWallets: [] },
  ...changes,
});

const image = { url: "https://cdn.example/logo.svg", altText: null, width: 200, height: 50 };

test("lists cards, then wallets, each once", () => {
  assert.deepEqual(
    getPaymentMethodLabels({
      acceptedCardBrands: ["VISA", "MASTERCARD"],
      supportedDigitalWallets: ["ANDROID_PAY", "GOOGLE_PAY", "SHOPIFY_PAY"],
    }),
    ["Visa", "Mastercard", "Google Pay", "Shop Pay"],
  );
});

test("leaves out a payment method it has no name for", () => {
  // Shopify can add one before this site's types know about it.
  const paymentSettings = JSON.parse(
    `{"acceptedCardBrands":["VISA","NEW_CARD","toString"],"supportedDigitalWallets":[]}`,
  );
  assert.deepEqual(getPaymentMethodLabels(paymentSettings), ["Visa"]);
});

test("never shows an empty shop name", () => {
  assert.equal(normalizeStorefrontShop(shop({ name: "  Skye & Yogi " })).name, "Skye & Yogi");
  assert.equal(normalizeStorefrontShop(shop({ name: "  " })).name, FALLBACK_SHOP_NAME);
});

test("the logo's alt text is its own, else its image's, else none", () => {
  const altOf = (alt: string | null, altText: string | null) =>
    normalizeStorefrontShop(shop({ brand: { logo: { alt, image: { ...image, altText } } } })).logo
      ?.altText;
  assert.equal(altOf("Our logo", "The file"), "Our logo");
  assert.equal(altOf(" ", "The file"), "The file");
  assert.equal(altOf(null, null), null);
  assert.equal(normalizeStorefrontShop(shop()).logo, null);
  assert.equal(normalizeStorefrontShop(shop({ brand: { logo: null } })).logo, null);
});

test("a page's title ends with the shop's name, even when the layout failed to load", () => {
  const name = getShopNameFromRootMatch({ loaderData: { shopInfo: { name: "Skye & Yogi" } } });
  assert.equal(formatPageTitle("Dogs", name), "Dogs · Skye & Yogi");
  for (const match of [undefined, null, {}, { loaderData: null }, { loaderData: {} }]) {
    assert.equal(getShopNameFromRootMatch(match), FALLBACK_SHOP_NAME);
  }
});
