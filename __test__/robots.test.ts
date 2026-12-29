import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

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
const { loader } = await import("../app/routes/robots.ts");
const { envContext } = await import("../app/lib/env.ts");
const { STAGING_ROBOTS_TXT } = await import("../app/lib/staging.ts");

function robotsTxtFor(env: { APP_ENV?: string }) {
  const context = new RouterContextProvider();
  context.set(envContext, env);
  const url = new URL("https://shop.example/robots.txt");
  return loader({ request: new Request(url), url, pattern: "/robots.txt", params: {}, context });
}

async function readRobotsTxt() {
  const response = robotsTxtFor({});
  const body = await response.text();
  const groups = new Map<string, string[]>();
  const sitemaps: string[] = [];
  let current: string[] | undefined;
  for (const line of body.split("\n")) {
    if (line === "" || line.startsWith("#")) continue;
    const separator = line.indexOf(":");
    const field = line.slice(0, separator);
    const value = line.slice(separator + 1).trim();
    if (field === "User-agent") {
      assert.equal(groups.has(value), false, `duplicate group for ${value}`);
      current = [];
      groups.set(value, current);
    } else if (field === "Disallow" && current) {
      current.push(value);
    } else if (field === "Sitemap") {
      sitemaps.push(value);
    } else {
      assert.fail(`unexpected robots.txt line: ${line}`);
    }
  }
  return { response, groups, sitemaps };
}

test("registers the route at /robots.txt", () => {
  assert.ok(
    routes.some((route) => route.path === "robots.txt" && route.file === "routes/robots.ts"),
    "routes.ts must register routes/robots.ts at robots.txt",
  );
});

test("serves robots.txt as cacheable plain text", async () => {
  const { response } = await readRobotsTxt();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "public, max-age=86400");
});

test("keeps crawlers off cart, account, checkout handoffs, and Hydrogen endpoints", async () => {
  const { groups } = await readRobotsTxt();

  assert.deepEqual(groups.get("*"), [
    "/admin",
    "/cart",
    "/account",
    "/checkout",
    "/buy/",
    "/api/",
    "/__shopify",
    "/search",
    "/collections/*sort_by*",
    "/collections/*filter*&*filter*",
  ]);
});

test("gives AdsBot its own group without blocking collection landing pages", async () => {
  const { groups } = await readRobotsTxt();

  assert.deepEqual(groups.get("adsbot-google"), ["/cart", "/account", "/checkout", "/search"]);
  assert.equal(groups.size, 2);
});

test("points to the sitemap at the address it was asked on", async () => {
  const { sitemaps } = await readRobotsTxt();

  assert.deepEqual(sitemaps, ["https://shop.example/sitemap.xml"]);
});

test("staging turns every crawler away from every path", async () => {
  assert.equal(STAGING_ROBOTS_TXT, "User-agent: *\nDisallow: /\n");
  for (const APP_ENV of ["staging", " Staging "]) {
    const response = robotsTxtFor({ APP_ENV });
    assert.equal(await response.text(), STAGING_ROBOTS_TXT, APP_ENV);
    assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  }
});

test("only APP_ENV=staging switches robots.txt to staging", async () => {
  for (const APP_ENV of [undefined, "", "production", "stage"]) {
    const body = await robotsTxtFor({ APP_ENV }).text();
    assert.notEqual(body, STAGING_ROBOTS_TXT, String(APP_ENV));
    assert.ok(body.includes("Disallow: /cart"), String(APP_ENV));
  }
});
