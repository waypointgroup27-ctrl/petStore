// Tests for `isCrossSiteRequest`, the check that keeps other sites from posting to actions.
import assert from "node:assert/strict";
import test from "node:test";

import { isCrossSiteRequest } from "../app/lib/cross-site.ts";

const REQUEST_URL = "https://shop.example/settings";

function post(headers: Record<string, string>) {
  return new Request(REQUEST_URL, { method: "POST", headers });
}

test("allows same-origin posts, with or without JavaScript", () => {
  assert.equal(
    isCrossSiteRequest(post({ Origin: "https://shop.example", "Sec-Fetch-Site": "same-origin" })),
    false,
  );
  assert.equal(isCrossSiteRequest(post({ Origin: "https://shop.example" })), false);
  assert.equal(isCrossSiteRequest(post({ "Sec-Fetch-Site": "same-origin" })), false);
});

test("allows requests that carry neither header", () => {
  assert.equal(isCrossSiteRequest(post({})), false);
});

test("allows Sec-Fetch-Site: none, a request the user started", () => {
  assert.equal(isCrossSiteRequest(post({ "Sec-Fetch-Site": "none" })), false);
});

test("refuses an Origin from another site", () => {
  assert.equal(isCrossSiteRequest(post({ Origin: "https://evil.example" })), true);
  assert.equal(
    isCrossSiteRequest(post({ Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" })),
    true,
  );
});

test("refuses the same host on another scheme or port, and Origin: null", () => {
  for (const origin of ["http://shop.example", "https://shop.example:8443", "null"]) {
    assert.equal(isCrossSiteRequest(post({ Origin: origin })), true, origin);
  }
});

test("refuses Sec-Fetch-Site: cross-site or same-site, even when Origin matches", () => {
  for (const site of ["cross-site", "same-site"]) {
    assert.equal(
      isCrossSiteRequest(post({ Origin: "https://shop.example", "Sec-Fetch-Site": site })),
      true,
      site,
    );
    assert.equal(isCrossSiteRequest(post({ "Sec-Fetch-Site": site })), true, site);
  }
});
