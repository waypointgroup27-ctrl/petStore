// /sitemap.xml, run through Hydrogen's real client with a stubbed Storefront API.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, mock } from "node:test";

import { RouterContextProvider } from "react-router";

import routes from "../app/routes.ts";

// Resolve the app's `~/*` alias so the route module can run under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic imports: static imports are linked before this module body registers the hook.
const { loader } = await import("../app/routes/sitemap.ts");
const { envContext } = await import("../app/lib/env.ts");
const { sitemapXml } = await import("../app/lib/sitemap.ts");
const { createRequestStorefrontClient, storefrontClientContext } =
  await import("../app/lib/storefront.ts");

const ORIGIN = "https://shop.example";

type Variables = { type?: "PRODUCT" | "PAGE"; page?: number; after?: string | null };
type Reply = { data?: unknown; errors?: { message: string }[] };
type Shop = {
  products: string[][];
  pages: string[][];
  collections: { handle: string; products: number }[][];
  policies: Record<string, { handle: string } | null>;
};

const SHOP: Shop = {
  products: [["rich-earth-lead-collar"]],
  pages: [["about"]],
  collections: [[{ handle: "dogs", products: 1 }]],
  policies: { privacyPolicy: { handle: "privacy-policy" }, refundPolicy: null },
};

/** What the Storefront API answers for `shop`, whose lists are given a page at a time. */
function answer(shop: Shop, query: string, variables: Variables): Reply {
  if (query.includes("query SitemapResources")) {
    const lists = variables.type === "PRODUCT" ? shop.products : shop.pages;
    const page = variables.page ?? 0;
    const items = lists[page - 1].map((handle) => ({ handle }));
    return { data: { sitemap: { resources: { hasNextPage: page < lists.length, items } } } };
  }
  if (query.includes("query SitemapCollections")) {
    const index = Number(variables.after ?? 0);
    const nodes = shop.collections[index].map(({ handle, products }) => ({
      handle,
      products: { nodes: Array.from({ length: products }, (_, id) => ({ id: String(id) })) },
    }));
    const hasNextPage = index + 1 < shop.collections.length;
    const pageInfo = { hasNextPage, endCursor: String(index + 1) };
    return { data: { collections: { nodes, pageInfo } } };
  }
  if (query.includes("query SitemapPolicies")) return { data: { shop: shop.policies } };
  return assert.fail(`unexpected query: ${query}`);
}

/** Stubs the Storefront API and records what it was asked. */
function stubStorefront(reply: (query: string, variables: Variables) => Reply | Response) {
  const asked: Variables[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const { query, variables } = JSON.parse(await new Request(input, init).text());
    asked.push(variables);
    const answered = reply(query, variables);
    return answered instanceof Response ? answered : Response.json(answered);
  });
  return asked;
}

/** Loads the sitemap with an empty cache. `stored` gets the address of each answer put in it. */
function loadSitemap(env: { APP_ENV?: string } = {}, stored: string[] = []) {
  const url = new URL("/sitemap.xml?utm_source=test", ORIGIN);
  const request = new Request(url);
  const context = new RouterContextProvider();
  const store = {
    PRIVATE_STOREFRONT_API_TOKEN: "shpat_test",
    PUBLIC_STORE_DOMAIN: "real-store.myshopify.com",
  };
  context.set(envContext, { ...store, ...env });
  const cache = {
    match: async () => undefined,
    put: async (key: Request) => void stored.push(key.url),
    delete: async () => false,
  };
  context.set(
    storefrontClientContext,
    createRequestStorefrontClient(request, store, cache, () => {}),
  );
  return loader({ request, url, pattern: "/sitemap.xml", params: {}, context });
}

async function sitemapPaths(response: Response): Promise<string[]> {
  const xml = await response.text();
  return Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g), ([, url]) => {
    assert.ok(url.startsWith(`${ORIGIN}/`), `${url} must be a full URL on the site's own address`);
    return url.slice(ORIGIN.length);
  });
}

afterEach(() => mock.restoreAll());

test("registers the route at /sitemap.xml", () => {
  assert.ok(
    routes.some((route) => route.path === "sitemap.xml" && route.file === "routes/sitemap.ts"),
    "routes.ts must register routes/sitemap.ts at sitemap.xml",
  );
});

test("lists the fixed pages and what's published in admin, as cacheable XML", async () => {
  const asked = stubStorefront((query, variables) => answer(SHOP, query, variables));
  const stored: string[] = [];
  const response = await loadSitemap({}, stored);

  assert.equal(response.status, 200);
  assert.equal(new Set(stored).size, asked.length, "every query is cached");
  assert.equal(response.headers.get("content-type"), "application/xml; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "public, max-age=3600");
  assert.deepEqual(await sitemapPaths(response), [
    "/",
    "/collections",
    "/pages/accessibility",
    "/collections/dogs",
    "/products/rich-earth-lead-collar",
    "/pages/about",
    "/policies/privacy-policy",
  ]);
});

test("leaves out empty collections and Shopify's internal Home page collection", async () => {
  const collections = [
    [
      { handle: "frontpage", products: 1 },
      { handle: "dog-toys-enrichment", products: 0 },
      { handle: "cats", products: 1 },
    ],
  ];
  stubStorefront((query, variables) => answer({ ...SHOP, collections }, query, variables));
  const paths = await sitemapPaths(await loadSitemap());

  assert.deepEqual(
    paths.filter((path) => path.startsWith("/collections/")),
    ["/collections/cats"],
  );
});

test("reads every page of a long list, past an empty one", async () => {
  const shop = {
    ...SHOP,
    products: [["first"], [], ["last"]],
    collections: [[{ handle: "dogs", products: 1 }], [{ handle: "cats", products: 1 }]],
  };
  const asked = stubStorefront((query, variables) => answer(shop, query, variables));
  const paths = await sitemapPaths(await loadSitemap());

  assert.ok(paths.includes("/products/first"));
  assert.ok(paths.includes("/products/last"), "an empty page isn't the end of the list");
  assert.ok(paths.includes("/collections/cats"));
  assert.deepEqual(
    asked.filter(({ type }) => type === "PRODUCT").map(({ page }) => page),
    [1, 2, 3],
  );
});

test("lists an admin page that shares a fixed page's address once", async () => {
  const shop = { ...SHOP, pages: [["accessibility"]] };
  stubStorefront((query, variables) => answer(shop, query, variables));
  const paths = await sitemapPaths(await loadSitemap());

  assert.equal(paths.filter((path) => path === "/pages/accessibility").length, 1);
});

test("answers 503, not a shorter sitemap, when any part of it fails", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const throttled = { data: null, errors: [{ message: "Throttled" }] };
  // How Shopify answers a throttled `sitemap` query: with data, but no list in it.
  const noList = { data: { sitemap: { resources: null } }, errors: [{ message: "Throttled" }] };
  const badGateway = new Response("Bad gateway", { status: 502 });
  const failures: [string, string, Reply | Response, RegExp][] = [
    ["products", "query SitemapResources", noList, /Throttled/],
    ["collections", "query SitemapCollections", throttled, /Throttled/],
    ["policies", "query SitemapPolicies", throttled, /Throttled/],
    ["an empty answer", "query SitemapPolicies", { data: null }, /sent no data/],
    ["an HTTP error", "query SitemapCollections", badGateway, /502/],
  ];
  for (const [name, failing, failure, cause] of failures) {
    stubStorefront((query, variables) =>
      query.includes(failing) ? failure : answer(SHOP, query, variables),
    );
    const response = await loadSitemap();
    assert.equal(response.status, 503, name);
    assert.equal((await response.text()).includes("<urlset"), false, name);
    assert.match(String(log.mock.calls.at(-1)?.arguments), cause, name);
  }
});

test("answers 503 for a list that never ends", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const asked = stubStorefront((query, variables) =>
    query.includes("query SitemapResources")
      ? { data: { sitemap: { resources: { hasNextPage: true, items: [] } } } }
      : answer(SHOP, query, variables),
  );
  assert.equal((await loadSitemap()).status, 503);
  assert.match(String(log.mock.calls.at(-1)?.arguments), /More than 40 pages/);
  assert.ok(asked.length < 100, `${asked.length} requests`);
});

test("staging has no sitemap and doesn't ask for one", async () => {
  const asked = stubStorefront((query, variables) => answer(SHOP, query, variables));
  const response = await loadSitemap({ APP_ENV: "staging" });

  assert.equal(response.status, 404);
  assert.equal(asked.length, 0);
});

test("encodes addresses for a URL and for XML", () => {
  const xml = sitemapXml(ORIGIN, ["/products/supaw-strong-lite™", "/products/tom-&-jerry's"]);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'));
  assert.ok(xml.includes("<loc>https://shop.example/products/supaw-strong-lite%E2%84%A2</loc>"));
  assert.ok(xml.includes("<loc>https://shop.example/products/tom-&amp;-jerry&apos;s</loc>"));
});
