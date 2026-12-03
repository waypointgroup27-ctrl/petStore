import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { createRateLimiter, rateLimitKey } from "../app/lib/rate-limit.ts";

describe("createRateLimiter", () => {
  const WINDOW = 60_000;

  test("allows the limit of attempts per key, then refuses", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: WINDOW, maxKeys: 10 });

    assert.equal(limiter.attempt("a", 0), true);
    assert.equal(limiter.attempt("a", 1), true);
    assert.equal(limiter.attempt("a", 2), true);
    assert.equal(limiter.attempt("a", 3), false);
    // Keys are counted apart.
    assert.equal(limiter.attempt("b", 3), true);
  });

  test("the window slides, and refused attempts don't push it on", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: WINDOW, maxKeys: 10 });
    limiter.attempt("a", 0);
    limiter.attempt("a", 10_000);
    for (let at = 20_000; at < WINDOW; at += 10_000) assert.equal(limiter.attempt("a", at), false);

    // The attempt at 0 has left the window; the one at 10 s hasn't.
    assert.equal(limiter.attempt("a", WINDOW), true);
    assert.equal(limiter.attempt("a", WINDOW + 1), false);
    assert.equal(limiter.attempt("a", WINDOW + 10_000), true);
  });

  test("holds at most maxKeys keys, forgetting the one that tried least recently", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: WINDOW, maxKeys: 2 });
    limiter.attempt("a", 0);
    limiter.attempt("b", 1);
    // "a" tries again (refused), so "b" is now the least recent.
    assert.equal(limiter.attempt("a", 2), false);
    limiter.attempt("c", 3);

    assert.equal(limiter.size(), 2);
    assert.equal(limiter.attempt("a", 4), false, "a is still held");
    assert.equal(limiter.attempt("b", 5), true, "b was forgotten, so it starts again");
  });

  test("forgets keys whose attempts have all left the window", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: WINDOW, maxKeys: 10 });
    limiter.attempt("a", 0);
    limiter.attempt("b", 1);
    limiter.attempt("c", 30_000);

    limiter.attempt("d", WINDOW + 1);
    // "a" and "b" are gone; "c" still has an attempt in the window.
    assert.equal(limiter.size(), 2);
    assert.equal(limiter.attempt("c", WINDOW + 2), true);
    assert.equal(limiter.attempt("c", WINDOW + 3), false);
  });

  test("memory stays capped however many keys arrive", () => {
    const limiter = createRateLimiter({ limit: 5, windowMs: WINDOW, maxKeys: 100 });
    for (let key = 0; key < 10_000; key++) limiter.attempt(`198.51.100.${key}`, key);
    assert.equal(limiter.size(), 100);
  });
});

describe("rateLimitKey", () => {
  test("an IPv4 address is its own key", () => {
    assert.equal(rateLimitKey("203.0.113.7"), "203.0.113.7");
    assert.equal(rateLimitKey(" 203.0.113.7 "), "203.0.113.7");
  });

  test("an IPv6 address is keyed by its /64, whatever way it's written", () => {
    const key = "2001:db8:1:2::/64";
    for (const address of [
      "2001:db8:1:2::1",
      "2001:db8:1:2::ffff",
      "2001:0DB8:0001:0002:0000:0000:0000:0001",
      "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
    ]) {
      assert.equal(rateLimitKey(address), key, address);
    }
    assert.equal(rateLimitKey("2001:db8:1:3::1"), "2001:db8:1:3::/64");
    assert.equal(rateLimitKey("::1"), "0:0:0:0::/64");
    assert.equal(rateLimitKey("fe80::"), "fe80:0:0:0::/64");
  });

  test("an IPv6 address with an IPv4 tail is keyed by the IPv4 address", () => {
    assert.equal(rateLimitKey("::ffff:203.0.113.7"), "203.0.113.7");
    assert.equal(rateLimitKey("::FFFF:203.0.113.8"), "203.0.113.8");
    assert.equal(rateLimitKey("::203.0.113.9"), "203.0.113.9");
  });

  test("another IPv6 address written with a dotted tail isn't taken for that IPv4 address", () => {
    // Found in review: these used to share 192.0.2.1's count.
    assert.notEqual(rateLimitKey("2001:db8:1:2::192.0.2.1"), "192.0.2.1");
    assert.notEqual(rateLimitKey("64:ff9b::192.0.2.1"), "192.0.2.1");
  });

  test("a malformed IPv6 address is keyed as it is", () => {
    assert.equal(rateLimitKey("1::2::3"), "1::2::3");
    assert.equal(rateLimitKey("1:2:3"), "1:2:3");
    assert.equal(rateLimitKey("2001:db8:zz::1"), "2001:db8:zz::1");
  });

  test("no usable IP gives no key", () => {
    assert.equal(rateLimitKey(null), null);
    assert.equal(rateLimitKey(undefined), null);
    assert.equal(rateLimitKey(""), null);
    assert.equal(rateLimitKey("   "), null);
    assert.equal(rateLimitKey("1".repeat(46)), null);
  });
});
