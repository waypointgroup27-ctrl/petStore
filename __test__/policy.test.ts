import assert from "node:assert/strict";
import test from "node:test";

import type { NavItem } from "../app/lib/menu.ts";
import { deliveryAndReturns, policyQueryFlags, withoutMissingPolicies } from "../app/lib/policy.ts";

const REFUND = { handle: "refund-policy" };
const SHIPPING = { handle: "shipping-policy" };

const link = (to: string, items: NavItem[] = []): NavItem => ({
  id: to,
  title: to,
  to,
  external: !to.startsWith("/"),
  items,
});
const paths = (menu: NavItem[]) => menu.map((item) => item.to);

test("selects only the requested policy", () => {
  assert.deepEqual(policyQueryFlags("privacy-policy"), {
    privacy: true,
    terms: false,
    refund: false,
    shipping: false,
    subscription: false,
  });
  assert.deepEqual(policyQueryFlags("subscription-policy"), {
    privacy: false,
    terms: false,
    refund: false,
    shipping: false,
    subscription: true,
  });
});

test("each Shopify policy handle selects exactly one policy", () => {
  for (const handle of [
    "privacy-policy",
    "terms-of-service",
    "refund-policy",
    "shipping-policy",
    "subscription-policy",
  ]) {
    const flags = policyQueryFlags(handle);
    assert.ok(flags, handle);
    assert.equal(Object.values(flags).filter(Boolean).length, 1, handle);
  }
});

test("a handle Shopify never uses selects nothing", () => {
  assert.equal(policyQueryFlags("about-us"), null);
  assert.equal(policyQueryFlags("Privacy-Policy"), null);
  assert.equal(policyQueryFlags("constructor"), null);
  assert.equal(policyQueryFlags(""), null);
});

test("a menu loses only its links to policies that don't exist", () => {
  const menu = [
    link("/pages/contact"),
    link("/policies/shipping-policy"),
    link("/policies/refund-policy"),
  ];
  assert.deepEqual(paths(withoutMissingPolicies(menu, [])), ["/pages/contact"]);
  assert.deepEqual(paths(withoutMissingPolicies(menu, [REFUND])), [
    "/pages/contact",
    "/policies/refund-policy",
  ]);
  assert.deepEqual(withoutMissingPolicies(menu, [REFUND, SHIPPING]), menu);
});

test("a policy link is recognised with a trailing slash, query or hash", () => {
  for (const end of ["/", "?a=b", "#returns"]) {
    const menu = [link(`/policies/refund-policy${end}`)];
    assert.deepEqual(withoutMissingPolicies(menu, []), [], end);
    assert.deepEqual(withoutMissingPolicies(menu, [REFUND]), menu, end);
  }
});

test("another site's policy page is left alone", () => {
  const menu = [link("https://example.com/policies/refund-policy")];
  assert.deepEqual(withoutMissingPolicies(menu, []), menu);
});

test("a menu's nested links are checked too, and items under a dropped link are kept", () => {
  const nested = [link("/pages/help", [link("/policies/refund-policy"), link("/pages/contact")])];
  assert.deepEqual(withoutMissingPolicies(nested, []), [
    link("/pages/help", [link("/pages/contact")]),
  ]);
  const under = [link("/policies/refund-policy", [link("/pages/contact")])];
  assert.deepEqual(withoutMissingPolicies(under, []), [link("/pages/contact")]);
});

test("the product page only mentions the delivery and returns policies that exist", () => {
  assert.deepEqual(deliveryAndReturns([{ handle: "privacy-policy" }]), {
    title: "Delivery",
    returnsPolicy: null,
    pages: [],
  });

  const deliveryOnly = deliveryAndReturns([SHIPPING]);
  assert.equal(deliveryOnly.title, "Delivery");
  assert.equal(deliveryOnly.returnsPolicy, null);
  assert.deepEqual(
    deliveryOnly.pages.map((page) => page.to),
    ["/policies/shipping-policy"],
  );

  const returnsOnly = deliveryAndReturns([REFUND]);
  assert.equal(returnsOnly.title, "Delivery & returns");
  assert.equal(returnsOnly.returnsPolicy, "/policies/refund-policy");
  assert.deepEqual(
    returnsOnly.pages.map((page) => page.to),
    ["/policies/refund-policy"],
  );

  assert.deepEqual(
    deliveryAndReturns([REFUND, SHIPPING]).pages.map((page) => page.to),
    ["/policies/shipping-policy", "/policies/refund-policy"],
  );
});
