// The shop's own address for usage counts (app/lib/usage/relay.server.ts): off until it is set up,
// open only to this shop's pages, and passing on nothing about the shopper.
// Copied from WaypointGroup/shared. Change it there, then run sync.mjs.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { relayUsage, usageMode, withServerTiming } from "../app/lib/usage/relay.server.ts";

const ENV = { USAGE_ENDPOINT: "https://counts.example", USAGE_KEY: "secret" };
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1";

const post = (headers: Record<string, string> = {}, body = '{"v":1}') =>
  new Request("https://shop.example/api/usage", {
    method: "POST",
    headers: {
      "Sec-Fetch-Site": "same-origin",
      "User-Agent": BROWSER,
      Cookie: "_shopify_y=someone",
      "X-Forwarded-For": "203.0.113.9",
      ...headers,
    },
    body,
  });

/** Relays a request and returns its status with what was sent on. */
async function relay(t: TestContext, request: Request, env = ENV) {
  const sent: { url: string; init: RequestInit }[] = [];
  const work: Promise<unknown>[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    sent.push({ url: String(url), init });
    return new Response(null, { status: 204 });
  });
  const { status } = await relayUsage(request, env, (promise) => work.push(promise));
  await Promise.all(work);
  return { status, sent };
}

test("nothing is counted until both settings are there", async (t) => {
  assert.equal(usageMode({}), undefined);
  assert.equal(usageMode({ USAGE_ENDPOINT: ENV.USAGE_ENDPOINT }), undefined);
  assert.equal(usageMode(ENV), "totals");
  assert.equal(usageMode({ ...ENV, USAGE_JOURNEYS: " On " }), "journeys");
  const { status, sent } = await relay(t, post(), { USAGE_ENDPOINT: "", USAGE_KEY: "" });
  assert.deepEqual([status, sent.length], [404, 0]);
});

test("a batch goes on with the shop's key and nothing about the shopper", async (t) => {
  const { status, sent } = await relay(t, post());
  assert.equal(status, 204);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.url, "https://counts.example/v1/usage");
  assert.deepEqual(sent[0]?.init.headers, {
    Authorization: "Bearer secret",
    "Content-Type": "application/json",
    "X-Environment": "production",
  });
  assert.equal(sent[0]?.init.body, '{"v":1}');
});

test("staging is counted apart from the live shop", async (t) => {
  const { sent } = await relay(t, post(), { ...ENV, APP_ENV: "staging" } as typeof ENV);
  assert.equal((sent[0]?.init.headers as Record<string, string>)["X-Environment"], "staging");
});

test("other sites, bots and oversized batches are not passed on", async (t) => {
  const refused = [
    [403, post({ "Sec-Fetch-Site": "cross-site" })],
    [204, post({ "User-Agent": "Googlebot/2.1" })],
    [413, post({}, "x".repeat(20_000))],
    [405, new Request("https://shop.example/api/usage")],
  ] as const;
  for (const [expected, request] of refused) {
    const { status, sent } = await relay(t, request);
    assert.deepEqual([status, sent.length], [expected, 0]);
    t.mock.restoreAll();
  }
});

test("only pages say how long the server took", () => {
  const page = new Response("<p>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  assert.match(withServerTiming(page, Date.now()).headers.get("Server-Timing") ?? "", /^app;dur=/);
  const data = Response.json({});
  assert.equal(withServerTiming(data, Date.now()).headers.get("Server-Timing"), null);
});
