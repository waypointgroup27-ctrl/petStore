// The worker's entry point (server.ts): what it does to every response, around the app itself.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { Env } from "../app/lib/env.ts";
import "./helpers/app-modules.ts";

// Vite makes this module from the built app. These requests never reach the app.
const SERVER_BUILD = "virtual:react-router/server-build";
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === SERVER_BUILD
      ? { url: specifier, shortCircuit: true }
      : nextResolve(specifier, context),
  load: (url, context, nextLoad) =>
    url === SERVER_BUILD
      ? { format: "module", source: "export const routes = {};", shortCircuit: true }
      : nextLoad(url, context),
});

const { default: server } = await import("../server.ts");

const get = (url: string) =>
  server.fetch(
    new Request(url),
    {} as Env,
    {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext,
  );

test("an address with repeated slashes goes to the clean one on this site, with its query", async () => {
  const response = await get("https://shop.example//evil.example/x?variant=1");
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), "/evil.example/x?variant=1");
});

test("the usage address answers only when counting is set up", async () => {
  const ask = (env: Partial<Env>) =>
    server.fetch(
      new Request("https://shop.example/api/usage", { method: "POST", body: "{}" }),
      env as Env,
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );
  assert.equal((await ask({})).status, 404);
  // Set up, it still answers only this shop's own pages.
  const on = { USAGE_ENDPOINT: "https://counts.example", USAGE_KEY: "key" };
  assert.equal((await ask(on)).status, 403);
});

test("every response carries the security headers, and HSTS only over https", async () => {
  const secure = await get("https://shop.example//x");
  assert.equal(secure.headers.get("x-content-type-options"), "nosniff");
  assert.ok(secure.headers.get("strict-transport-security"));

  const local = await get("http://localhost:5173//x");
  assert.equal(local.headers.get("x-content-type-options"), "nosniff");
  assert.equal(local.headers.get("strict-transport-security"), null);
});
