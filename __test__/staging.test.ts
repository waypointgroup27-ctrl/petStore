// Tests for `lib/staging.ts`: the X-Robots-Tag that keeps the staging deployment out of search.
import assert from "node:assert/strict";
import test from "node:test";

import { markNotIndexable, STAGING_ROBOTS_TAG } from "../app/lib/staging.ts";

test("adds noindex, nofollow and keeps the status, body and other headers", async () => {
  const original = new Response("<!doctype html><title>PAWVEN</title>", {
    status: 404,
    statusText: "Not Found",
    headers: { "Content-Type": "text/html", "Set-Cookie": "cart=abc; Path=/" },
  });

  const marked = markNotIndexable(original);

  assert.equal(STAGING_ROBOTS_TAG, "noindex, nofollow");
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(marked.status, 404);
  assert.equal(marked.statusText, "Not Found");
  assert.equal(marked.headers.get("content-type"), "text/html");
  assert.equal(marked.headers.get("set-cookie"), "cart=abc; Path=/");
  assert.equal(await marked.text(), "<!doctype html><title>PAWVEN</title>");
});

test("replaces any X-Robots-Tag the page set, so staging can't be indexed by mistake", () => {
  const marked = markNotIndexable(new Response("", { headers: { "X-Robots-Tag": "all" } }));
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("works on responses whose headers are immutable, such as redirects", () => {
  const redirect = Response.redirect("https://shop.example/collections/dogs", 302);
  assert.throws(() => redirect.headers.set("X-Robots-Tag", "x"), TypeError);

  const marked = markNotIndexable(redirect);

  assert.equal(marked.status, 302);
  assert.equal(marked.headers.get("location"), "https://shop.example/collections/dogs");
  assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("works on bodiless responses (204 and 304)", () => {
  for (const status of [204, 304]) {
    const marked = markNotIndexable(new Response(null, { status }));
    assert.equal(marked.status, status);
    assert.equal(marked.body, null);
    assert.equal(marked.headers.get("x-robots-tag"), "noindex, nofollow");
  }
});
