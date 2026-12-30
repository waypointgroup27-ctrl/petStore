// The Checkout button leads to the shop's own checkout address when the deployment has one.
import assert from "node:assert/strict";
import test from "node:test";

import { checkoutHost, checkoutHref } from "../app/lib/checkout-url.ts";

const FROM_SHOPIFY = "https://example.myshopify.com/cart/c/abc123?key=k1&_cs=3";
const ON_CHECKOUT = "https://checkout.example.co.uk/cart/c/abc123?key=k1&_cs=3";

test("the setting gives the checkout host, however it was typed", () => {
  for (const setting of [
    "checkout.example.co.uk",
    "https://checkout.example.co.uk",
    " checkout.example.co.uk ",
    "https://checkout.example.co.uk/",
    "Checkout.Example.co.uk",
  ]) {
    assert.equal(checkoutHost(setting), "checkout.example.co.uk");
  }
  assert.equal(checkoutHost("checkout.example.co.uk:8443"), "checkout.example.co.uk:8443");
});

test("no setting, or one that isn't a plain host name, gives no host", () => {
  for (const setting of [
    undefined,
    "",
    "   ",
    "not a domain",
    "checkout",
    "a$&b.com",
    "file:///x",
    "1",
    "1.2",
    "192.168.0.1",
  ]) {
    assert.equal(checkoutHost(setting), null, String(setting));
  }
});

test("the link moves to the checkout host and keeps its path and query", () => {
  assert.equal(checkoutHref(FROM_SHOPIFY, "checkout.example.co.uk"), ON_CHECKOUT);
});

test("a link that is http, or already on the checkout host, ends up the same", () => {
  assert.equal(
    checkoutHref(FROM_SHOPIFY.replace("https:", "http:"), "checkout.example.co.uk"),
    ON_CHECKOUT,
  );
  assert.equal(checkoutHref(ON_CHECKOUT, "checkout.example.co.uk"), ON_CHECKOUT);
});

test("a link with no path keeps its query", () => {
  assert.equal(
    checkoutHref("https://example.myshopify.com?key=k1", "checkout.example.co.uk"),
    "https://checkout.example.co.uk?key=k1",
  );
});

test("the host is written as it is, whatever characters it holds", () => {
  assert.equal(
    checkoutHref(FROM_SHOPIFY, "a$&b.com"),
    "https://a$&b.com/cart/c/abc123?key=k1&_cs=3",
  );
});

test("without a host the link is Shopify's own", () => {
  for (const none of [undefined, null, ""]) {
    assert.equal(checkoutHref(FROM_SHOPIFY, none), FROM_SHOPIFY);
  }
});

test("a link with no address of its own is returned as it came", () => {
  assert.equal(checkoutHref("/cart/c/abc123", "checkout.example.co.uk"), "/cart/c/abc123");
});
