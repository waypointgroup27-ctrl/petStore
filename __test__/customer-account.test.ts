// Signing in and out, through Hydrogen's real handlers set up as the site sets them up
// (`lib/customer-account.ts`) and called as `root.tsx` calls them. Shopify's side is answered here.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach, mock } from "node:test";

import { handleShopifyRoutes } from "@shopify/hydrogen";

const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

const { createRequestCustomerAccount } = await import("../app/lib/customer-account.ts");
const { routeTemplates } = await import("../app/lib/route-templates.ts");
const { createRequestStorefrontClient } = await import("../app/lib/storefront.ts");

const ORIGIN = "https://shop.example";
const ENV = {
  PRIVATE_STOREFRONT_API_TOKEN: "test-token",
  SHOP_ID: "12345",
  PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID: "test-client-id",
  SESSION_SECRET: "test-session-secret-that-is-long-enough",
};
type TestEnv = Partial<typeof ENV> & { MOCK_SHOP?: string };

const cache = {
  match: async () => undefined,
  put: async () => {},
  delete: async () => false,
};

// Shopify's token endpoint. One stub for the whole file: Hydrogen keeps the `fetch` it finds when
// the first request sets the session up.
const shopify = {
  nonce: "",
  status: 200,
  requests: [] as { url: string; body: URLSearchParams }[],
};
const base64Url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  shopify.requests.push({ url: request.url, body: new URLSearchParams(await request.text()) });
  const claims = {
    nonce: shopify.nonce,
    iss: `https://shopify.com/authentication/${ENV.SHOP_ID}`,
    aud: ENV.PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  return Response.json(
    {
      access_token: "access",
      refresh_token: "refresh",
      id_token: `${base64Url({ alg: "RS256" })}.${base64Url(claims)}.signature`,
      expires_in: 7200,
    },
    { status: shopify.status },
  );
});

beforeEach(() => {
  shopify.nonce = "";
  shopify.status = 200;
  shopify.requests = [];
});

async function accountFor(request: Request, env: TestEnv = ENV) {
  const storefrontClient = createRequestStorefrontClient(request, env, cache, () => {});
  const { requestContext } = storefrontClient;
  const account = await createRequestCustomerAccount(request, env, requestContext);
  return { account, requestContext, storefrontClient };
}

/** Sends a request to the account routes, as the root middleware does. */
async function visit(path: string, { cookie, ...init }: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  const request = new Request(ORIGIN + path, { ...init, headers });
  const { account, requestContext, storefrontClient } = await accountFor(request);
  assert.ok(account, "Customer Accounts are set up");
  const response = await handleShopifyRoutes({
    request,
    requestContext,
    sessionManager: account.customerAccount.sessionManager,
    storefrontClient,
    routeTemplates,
    handlers: [account.handlers],
  });
  assert.ok(response, `${path} is handled`);
  const location = response.headers.get("location");
  const setCookie = response.headers.get("set-cookie") ?? "";
  return {
    status: response.status,
    location: new URL(location ?? "about:blank", ORIGIN),
    setCookie,
    /** The session cookie, as the browser sends it back. */
    cookie: setCookie.split(";")[0],
  };
}

async function isLoggedIn(cookie: string | undefined): Promise<boolean> {
  const { account } = await accountFor(new Request(ORIGIN, { headers: { cookie: cookie ?? "" } }));
  assert.ok(account);
  const { session, sessionManager, requestContext } = account.customerAccount;
  return session.isLoggedIn(sessionManager, requestContext);
}

/** Starts a sign-in, and has Shopify's answers carry its nonce. */
async function startSignIn(path = "/account/login") {
  const login = await visit(path);
  shopify.nonce = login.location.searchParams.get("nonce") ?? "";
  return { ...login, asked: login.location.searchParams };
}

test("is off without every setting, on plain http, and with the mock store", async () => {
  const cases: [string, string, TestEnv][] = [
    ["no shop ID", ORIGIN, { SHOP_ID: "" }],
    ["no client ID", ORIGIN, { PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID: "" }],
    ["no session secret", ORIGIN, { SESSION_SECRET: "" }],
    ["the mock store", ORIGIN, { MOCK_SHOP: "1" }],
    ["plain http", "http://localhost:5173", {}],
  ];
  for (const [name, url, change] of cases) {
    const { account } = await accountFor(new Request(url), { ...ENV, ...change });
    assert.equal(account, undefined, name);
  }
});

test("sign in goes to Shopify and comes back signed in; log out ends both sessions", async () => {
  const login = await startSignIn();
  assert.equal(login.location.origin, "https://shopify.com");
  assert.equal(login.asked.get("client_id"), ENV.PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID);
  assert.equal(login.asked.get("redirect_uri"), `${ORIGIN}/account/authorize`);
  assert.equal(login.asked.get("code_challenge_method"), "S256");
  assert.match(login.setCookie, /^__Host-session=/);
  assert.match(login.setCookie, /HttpOnly/);
  assert.match(login.setCookie, /Secure/);
  assert.equal(await isLoggedIn(login.cookie), false, "not signed in yet");

  const back = await visit(`/account/authorize?code=one-time&state=${login.asked.get("state")}`, {
    cookie: login.cookie,
  });
  assert.equal(back.location.href, `${ORIGIN}/account`);
  assert.equal(await isLoggedIn(back.cookie), true);
  assert.equal(shopify.requests.length, 1);
  const { body } = shopify.requests[0] ?? {};
  assert.equal(body?.get("code"), "one-time");
  // The proof that whoever finishes the sign-in is whoever started it (PKCE).
  const verifier = new TextEncoder().encode(body?.get("code_verifier") ?? "");
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", verifier));
  assert.equal(challenge.toString("base64url"), login.asked.get("code_challenge"));

  const out = await visit("/account/logout", {
    method: "POST",
    cookie: back.cookie,
    headers: { origin: ORIGIN },
  });
  assert.equal(out.location.origin, "https://shopify.com");
  assert.equal(out.location.searchParams.get("post_logout_redirect_uri"), `${ORIGIN}/`);
  assert.match(out.setCookie, /Max-Age=0/);
  assert.equal(await isLoggedIn(out.cookie), false);
});

test("a sign-in that doesn't match the one started here fails, and asks Shopify nothing", async () => {
  const login = await startSignIn();
  for (const [name, query, cookie] of [
    ["another state", "code=one-time&state=forged", login.cookie],
    ["no code", `state=${login.asked.get("state")}`, login.cookie],
    ["no session", `code=one-time&state=${login.asked.get("state")}`, undefined],
  ] as const) {
    const back = await visit(`/account/authorize?${query}`, { cookie });
    assert.equal(back.location.href, `${ORIGIN}/account?login=failed`, name);
    assert.equal(await isLoggedIn(back.cookie), false, name);
  }
  assert.equal(shopify.requests.length, 0);
});

test("a token Shopify refuses, or made for another sign-in, doesn't sign anyone in", async () => {
  for (const [name, change] of [
    ["refused", { status: 400 }],
    ["Shopify is down", { status: 503 }],
    ["another sign-in's nonce", { nonce: "someone-else" }],
  ] as const) {
    shopify.status = 200;
    const login = await startSignIn();
    Object.assign(shopify, change);
    const back = await visit(`/account/authorize?code=one-time&state=${login.asked.get("state")}`, {
      cookie: login.cookie,
    });
    assert.equal(back.location.href, `${ORIGIN}/account?login=failed`, name);
    assert.equal(await isLoggedIn(back.cookie), false, name);
  }
});

test("sign in returns only to this site", async () => {
  for (const [returnTo, expected] of [
    ["/cart", "/cart"],
    ["https://evil.example/", "/account"],
    ["//evil.example/", "/account"],
  ]) {
    const login = await startSignIn(
      `/account/login?return_to=${encodeURIComponent(returnTo ?? "")}`,
    );
    const back = await visit(`/account/authorize?code=one-time&state=${login.asked.get("state")}`, {
      cookie: login.cookie,
    });
    assert.equal(back.location.href, ORIGIN + expected, returnTo);
  }
});

test("another site can't log a customer out", async () => {
  const login = await startSignIn();
  const back = await visit(`/account/authorize?code=one-time&state=${login.asked.get("state")}`, {
    cookie: login.cookie,
  });
  const forged = await visit("/account/logout", {
    method: "POST",
    cookie: back.cookie,
    headers: { origin: "https://evil.example" },
  });
  assert.equal(forged.status, 403);
  assert.equal(forged.setCookie, "");
  assert.equal(await isLoggedIn(back.cookie), true);
});
