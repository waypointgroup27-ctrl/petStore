// Tests for `safeRedirect`, which keeps form-supplied redirect targets on this site.
import assert from "node:assert/strict";
import test from "node:test";

import { MAX_REDIRECT_LENGTH, safeRedirect } from "../app/lib/safe-redirect.ts";

const REQUEST_URL = "https://shop.example/settings";
const FALLBACK = "/settings";

function assertRefused(value: unknown) {
  assert.equal(
    safeRedirect(value, REQUEST_URL, FALLBACK),
    FALLBACK,
    `accepted ${typeof value === "string" ? JSON.stringify(value.slice(0, 40)) : String(value)}`,
  );
}

test("keeps paths on this site, with their query string and fragment", () => {
  for (const value of ["/settings", "/collections/dogs?sort=price#top", "/"]) {
    assert.equal(safeRedirect(value, REQUEST_URL, FALLBACK), value);
  }
});

test("returns the resolved path rather than the raw value", () => {
  assert.equal(safeRedirect("/collections/../settings", REQUEST_URL, FALLBACK), "/settings");
  assert.equal(
    safeRedirect("/search?q=dog toys", "http://localhost:5175/settings", FALLBACK),
    "/search?q=dog%20toys",
  );
});

test("refuses '/\\t/evil.com', which the old regex allowed", () => {
  // Why it matters: the URL parser drops the tab, leaving "//evil.com".
  assert.equal(new URL("/\t/evil.com", REQUEST_URL).origin, "https://evil.com");
  assertRefused("/\t/evil.com");
});

test("refuses values that browsers read as another site", () => {
  for (const value of [
    "//evil.com",
    "/\\evil.com",
    "/\n/evil.com",
    "/\r\n/evil.com",
    "/%09/evil.com",
    "/%0a/evil.com",
    "/%5Cevil.com",
    "///evil.com",
    "/.//evil.com",
    "https://evil.com",
  ]) {
    assertRefused(value);
  }
});

test("refuses absolute URLs, even ones on this site", () => {
  assertRefused("https://shop.example/account");
});

test("refuses values the URL parser can't read", () => {
  assertRefused("//[");
});

test("refuses script and data URLs", () => {
  for (const value of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
  ]) {
    assertRefused(value);
  }
});

test("refuses empty and non-string values", () => {
  for (const value of ["", null, undefined, 42, ["/settings"], new File(["x"], "redirect.txt")]) {
    assertRefused(value);
  }
});

test("refuses values longer than the limit", () => {
  const atLimit = `/${"a".repeat(MAX_REDIRECT_LENGTH - 1)}`;
  assert.equal(safeRedirect(atLimit, REQUEST_URL, FALLBACK), atLimit);
  assertRefused(`${atLimit}a`);
  assertRefused(`/${"a".repeat(100_000)}`);
});
