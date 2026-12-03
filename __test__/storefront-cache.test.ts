// What the Storefront API cache shares between buyers, checked against Hydrogen's real client
// with an in-memory cache. ENGINEERING.md §9 explains the cache key these tests pin down.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, mock } from "node:test";

// Resolve the template's `~/*` tsconfig path alias so the app module can run
// directly under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { createRequestStorefrontClient } = await import("../app/lib/storefront.ts");
const { CATALOGUE_CACHE, CONTENT_CACHE, SHOP_CACHE } =
  await import("../app/lib/storefront-cache.ts");

const REAL_STORE = {
  PRIVATE_STOREFRONT_API_TOKEN: "shpat_test",
  PUBLIC_STORE_DOMAIN: "real-store.myshopify.com",
};
const PRODUCT_QUERY = "query Product($handle: String!) { product(handle: $handle) { title } }";
const LOCALIZED_QUERY = `query Shop($country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) { shop { name } }`;

/** A Web Cache API stand-in, like the worker's `caches.open()`, kept in memory. */
function memoryCache() {
  const entries = new Map<string, { body: string; headers: [string, string][] }>();
  return {
    entries,
    async match(request: Request) {
      const entry = entries.get(request.url);
      return entry ? new Response(entry.body, { headers: entry.headers }) : undefined;
    },
    async put(request: Request, response: Response) {
      entries.set(request.url, { body: await response.text(), headers: [...response.headers] });
    },
    async delete(request: Request) {
      return entries.delete(request.url);
    },
  };
}

type Reply = { body: unknown; headers?: Record<string, string> };

/** Stubs fetch with the Storefront API's replies, in order, and records each request. */
function stubStorefront(...replies: Reply[]): Request[] {
  const sent: Request[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    sent.push(new Request(input, init));
    const reply = replies[Math.min(sent.length, replies.length) - 1];
    return new Response(JSON.stringify(reply.body), {
      headers: { "content-type": "application/json", ...reply.headers },
    });
  });
  return sent;
}

/** One buyer's request: their own cookies and IP, sharing the worker's cache. */
function buyer(
  cache: ReturnType<typeof memoryCache>,
  cookie: string,
  ip: string,
  env = REAL_STORE,
) {
  const writes: Promise<unknown>[] = [];
  const request = new Request("https://pawven.example/products/bed", {
    headers: { cookie, "oxygen-buyer-ip": ip },
  });
  const client = createRequestStorefrontClient(request, env, cache, (write) => {
    writes.push(write);
  });
  return { client, settled: () => Promise.all(writes) };
}

afterEach(() => mock.restoreAll());

test("strategies match the table in ENGINEERING.md §9", () => {
  assert.deepEqual(CATALOGUE_CACHE, { mode: "public", maxAge: 1, staleWhileRevalidate: 9 });
  assert.deepEqual(CONTENT_CACHE, { mode: "public", maxAge: 60, staleWhileRevalidate: 600 });
  assert.deepEqual(SHOP_CACHE, { mode: "public", maxAge: 3600, staleWhileRevalidate: 82800 });
});

test("a catalogue query is shared across buyers without their cookies or IP", async () => {
  const cache = memoryCache();
  const sent = stubStorefront({
    body: { data: { product: { title: "Bed" } } },
    headers: { "set-cookie": "_shopify_y=first-buyer; Path=/" },
  });

  const first = buyer(cache, "_shopify_y=first-buyer", "203.0.113.1");
  await first.client.graphql(PRODUCT_QUERY, {
    variables: { handle: "bed" },
    cache: CATALOGUE_CACHE,
  });
  await first.settled();

  const second = buyer(cache, "_shopify_y=second-buyer", "198.51.100.2");
  const result = await second.client.graphql(PRODUCT_QUERY, {
    variables: { handle: "bed" },
    cache: CATALOGUE_CACHE,
  });

  assert.equal(sent.length, 1, "the second buyer is served from the cache");
  assert.equal(result.headers.get("cache-status"), "Hydrogen; hit");
  assert.deepEqual(result.data, { product: { title: "Bed" } });
  assert.equal(result.headers.get("set-cookie"), null, "the first buyer's cookie is not replayed");
  // Each buyer's own request carried their identity to Shopify; the key leaves it out.
  assert.equal(sent[0].headers.get("cookie"), "_shopify_y=first-buyer");
  assert.equal(sent[0].headers.get("Shopify-Storefront-Buyer-IP"), "203.0.113.1");
});

test("different variables, store or token never share an entry", async () => {
  const cache = memoryCache();
  const sent = stubStorefront({ body: { data: { product: { title: "Bed" } } } });
  const ask = async (env: typeof REAL_STORE, handle: string) => {
    const { client, settled } = buyer(cache, "", "203.0.113.1", env);
    await client.graphql(PRODUCT_QUERY, { variables: { handle }, cache: CATALOGUE_CACHE });
    await settled();
  };

  await ask(REAL_STORE, "bed");
  await ask(REAL_STORE, "lead");
  await ask({ ...REAL_STORE, PRIVATE_STOREFRONT_API_TOKEN: "shpat_other" }, "bed");
  await ask({ ...REAL_STORE, PUBLIC_STORE_DOMAIN: "other-store.myshopify.com" }, "bed");

  assert.equal(sent.length, 4);
  assert.equal(cache.entries.size, 4);
});

test("the @inContext country and language go into the body the key hashes", async () => {
  const cache = memoryCache();
  const sent = stubStorefront({ body: { data: { shop: { name: "Skye & Yogi" } } } });
  const { client, settled } = buyer(cache, "", "203.0.113.1");
  await client.graphql(LOCALIZED_QUERY, { cache: SHOP_CACHE });
  await settled();

  const body = JSON.parse(await sent[0].text());
  assert.deepEqual(body.variables, { country: "GB", language: "EN" });
});

test("personalised, failed and mutation responses are never stored", async () => {
  const cache = memoryCache();
  stubStorefront(
    { body: { data: { product: { title: "Bed" } } }, headers: { "cache-control": "private" } },
    { body: { data: null, errors: [{ message: "Throttled" }] } },
    { body: { data: { cartCreate: { cart: null } } } },
  );
  const { client, settled } = buyer(cache, "", "203.0.113.1");

  await client.graphql(PRODUCT_QUERY, { variables: { handle: "bed" }, cache: CATALOGUE_CACHE });
  await client.graphql(PRODUCT_QUERY, { variables: { handle: "lead" }, cache: CATALOGUE_CACHE });
  await client.graphql("mutation { cartCreate { cart { id } } }");
  await settled();

  assert.equal(cache.entries.size, 0);
});

test("a query without a strategy skips the cache", async () => {
  const cache = memoryCache();
  const sent = stubStorefront({ body: { data: { product: { title: "Bed" } } } });
  const { client, settled } = buyer(cache, "", "203.0.113.1");

  await client.graphql(PRODUCT_QUERY, { variables: { handle: "bed" } });
  await client.graphql(PRODUCT_QUERY, { variables: { handle: "bed" } });
  await settled();

  assert.equal(sent.length, 2);
  assert.equal(cache.entries.size, 0);
});
