import assert from "node:assert/strict";
import test from "node:test";

import { policyQueryFlags } from "../app/lib/policy.ts";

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
