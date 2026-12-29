// Tests for `lib/security-headers.ts`, which `server.ts` puts on every response.
import assert from "node:assert/strict";
import test from "node:test";

import { withSecurityHeaders } from "../app/lib/security-headers.ts";

test("adds the headers and keeps the status, body and other headers", async () => {
  const original = new Response("Not here", {
    status: 404,
    statusText: "Not Found",
    headers: { "Content-Type": "text/plain", "Content-Security-Policy": "default-src 'self'" },
  });
  original.headers.append("Set-Cookie", "a=1; Path=/");
  original.headers.append("Set-Cookie", "b=2; Path=/");

  const response = withSecurityHeaders(original, { isHttps: true });

  assert.equal(response.status, 404);
  assert.equal(response.statusText, "Not Found");
  assert.equal(await response.text(), "Not here");
  assert.equal(response.headers.get("content-security-policy"), "default-src 'self'");
  assert.deepEqual(response.headers.getSetCookie(), ["a=1; Path=/", "b=2; Path=/"]);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(
    response.headers.get("permissions-policy"),
    "camera=(), geolocation=(), microphone=()",
  );
  assert.equal(response.headers.get("strict-transport-security"), "max-age=31536000");
});

test("sends HSTS only to visitors on HTTPS, so a local HTTP server is never pinned", () => {
  const response = withSecurityHeaders(new Response("ok"), { isHttps: false });
  assert.equal(response.headers.get("strict-transport-security"), null);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("a header the page set itself wins", () => {
  const response = withSecurityHeaders(
    new Response("", { headers: { "Referrer-Policy": "no-referrer" } }),
    { isHttps: true },
  );
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
});

test("works on redirects, whose headers are immutable", () => {
  const response = withSecurityHeaders(Response.redirect("https://shop.example/a", 302), {
    isHttps: true,
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://shop.example/a");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});
