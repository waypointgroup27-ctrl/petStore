import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, describe, mock } from "node:test";

import { RouterContextProvider } from "react-router";

import type { NewsletterOutcome } from "../app/lib/newsletter.ts";
import type { SignupOptions } from "../app/lib/newsletter.server.ts";

// Resolve the template's `~/*` tsconfig path alias so the app modules can run directly under
// `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic imports: static imports are linked before this module body registers the hook.
const {
  NEWSLETTER_INPUT_ID,
  NEWSLETTER_MESSAGES,
  NEWSLETTER_MIN_RESPONSE_MS,
  NEWSLETTER_OUTCOME_PARAM,
  NEWSLETTER_SERVER_BUDGET_MS,
  NEWSLETTER_TIMEOUT_MS,
  classifyNewsletterFailure,
  customerEmailSearchQuery,
  decideConsent,
  findExactCustomer,
  hasNewsletterOutcomeParam,
  isHoneypotFilled,
  withoutNewsletterOutcome,
  isSignupFromThisSite,
  newsletterDescribedBy,
  newsletterFailureMessage,
  newsletterFieldError,
  newsletterResult,
  newsletterStatus,
  normaliseEmail,
  parseNewsletterOutcome,
  parseNewsletterResult,
  pendingConsent,
} = await import("../app/lib/newsletter.ts");
const {
  ADMIN_API_VERSION,
  BUYER_IP_HEADER,
  NEWSLETTER_RATE_LIMIT,
  NEWSLETTER_RATE_WINDOW_MS,
  handleNewsletterSignup,
  newsletterReturnPath,
  wantsPage,
} = await import("../app/lib/newsletter.server.ts");
const { createRateLimiter } = await import("../app/lib/rate-limit.ts");
const { isStaging, envContext } = await import("../app/lib/env.ts");
const { action } = await import("../app/routes/api.newsletter.ts");

// Fixtures use reserved example domains and fake tokens only (ENGINEERING.md §8).
const SITE = "https://shop.example";
const EMAIL = "shopper@example.com";
const STORE_DOMAIN = "test-store.myshopify.com";
const ENV = { PRIVATE_ADMIN_API_TOKEN: "test-admin-token", PUBLIC_STORE_DOMAIN: STORE_DOMAIN };
const NOW = new Date("2026-12-02T10:00:00.000Z");

afterEach(() => mock.restoreAll());

describe("normaliseEmail", () => {
  test("trims and lower-cases a valid address", () => {
    assert.equal(normaliseEmail("  Shopper@Example.COM "), EMAIL);
    assert.equal(
      normaliseEmail("first.last+news@mail.example.co.uk"),
      "first.last+news@mail.example.co.uk",
    );
  });

  test("rejects anything that isn't a plain address", () => {
    for (const value of [
      "",
      "   ",
      "shopper",
      "shopper@example",
      "@example.com",
      "shopper@",
      "two words@example.com",
      "shopper@exa mple.com",
      '"quoted"@example.com',
      "back\\slash@example.com",
      'shopper@example.com" OR email:*',
      "shopper@example.com email:*",
      "shopper@-example.com",
      "shopper@example..com",
      "shopper@@example.com",
      "shöpper@example.com",
    ]) {
      assert.equal(normaliseEmail(value), null, value);
    }
  });

  test("rejects non-text form values", () => {
    assert.equal(normaliseEmail(null), null);
    assert.equal(normaliseEmail(undefined), null);
    assert.equal(normaliseEmail(new File(["x"], "email.txt")), null);
    assert.equal(normaliseEmail(42), null);
  });

  test("enforces the RFC 5321 length limits", () => {
    assert.equal(normaliseEmail(`${"a".repeat(64)}@example.com`), `${"a".repeat(64)}@example.com`);
    assert.equal(normaliseEmail(`${"a".repeat(65)}@example.com`), null);
    const label = "d".repeat(60);
    assert.equal(
      normaliseEmail(`a@${label}.${label}.${label}.com`),
      `a@${label}.${label}.${label}.com`,
    );
    assert.equal(normaliseEmail(`a@${`${label}.`.repeat(5)}com`), null);
    assert.equal(normaliseEmail(`${"x".repeat(10_000)}@example.com`), null);
  });
});

// `isCrossSiteRequest` has its own tests (`cross-site.test.ts`); these cover what the
// sign-up adds on top of it, and that it still refuses what that check refuses.
describe("isSignupFromThisSite", () => {
  function post(headers: Record<string, string>) {
    return new Request(`${SITE}/api/newsletter`, { method: "POST", headers });
  }

  test("accepts a POST from this site", () => {
    assert.equal(isSignupFromThisSite(post({ Origin: SITE })), true);
    assert.equal(
      isSignupFromThisSite(post({ Origin: SITE, "Sec-Fetch-Site": "same-origin" })),
      true,
    );
    assert.equal(isSignupFromThisSite(post({ "Sec-Fetch-Site": "same-origin" })), true);
    // A form resubmitted from the browser's own UI (reload after a native post).
    assert.equal(isSignupFromThisSite(post({ Origin: SITE, "Sec-Fetch-Site": "none" })), true);
  });

  test("refuses a POST from another site, a sibling subdomain, another scheme or Origin: null", () => {
    const cases: Record<string, string>[] = [
      { Origin: "https://evil.example" },
      { "Sec-Fetch-Site": "cross-site" },
      { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
      { "Sec-Fetch-Site": "same-site" },
      { Origin: SITE, "Sec-Fetch-Site": "cross-site" },
      { Origin: "https://other.shop.example" },
      { Origin: "http://shop.example" },
      { Origin: "null" },
    ];
    for (const headers of cases) {
      assert.equal(isSignupFromThisSite(post(headers)), false, JSON.stringify(headers));
    }
  });

  test("refuses a POST with neither header (a script, not a current browser)", () => {
    assert.equal(isSignupFromThisSite(post({})), false);
  });
});

describe("isHoneypotFilled", () => {
  test("an empty or missing honeypot is a person", () => {
    assert.equal(isHoneypotFilled(""), false);
    assert.equal(isHoneypotFilled(null), false);
    assert.equal(isHoneypotFilled(undefined), false);
  });

  test("anything in the honeypot is a bot", () => {
    assert.equal(isHoneypotFilled("https://spam.example"), true);
    assert.equal(isHoneypotFilled(" "), true);
    assert.equal(isHoneypotFilled(new File([""], "x")), true);
  });
});

describe("customerEmailSearchQuery", () => {
  test("quotes the address for an exact match on the tokenised email field", () => {
    assert.equal(customerEmailSearchQuery(EMAIL), `email:"${EMAIL}"`);
  });

  test("escapes quotes and backslashes so input can't add search terms", () => {
    assert.equal(customerEmailSearchQuery('a"b\\c'), 'email:"a\\"b\\\\c"');
    assert.equal(customerEmailSearchQuery('x" OR email:*'), 'email:"x\\" OR email:*"');
  });
});

describe("findExactCustomer", () => {
  const near = {
    id: "gid://shopify/Customer/1",
    emailAddress: "other.shopper@example.com",
    marketingState: "SUBSCRIBED",
  };
  const exact = {
    id: "gid://shopify/Customer/2",
    emailAddress: "Shopper@Example.com",
    marketingState: "UNSUBSCRIBED",
  };
  const noEmail = { id: "gid://shopify/Customer/3", emailAddress: null, marketingState: null };

  test("picks the customer whose address matches exactly, ignoring case", () => {
    assert.deepEqual(findExactCustomer([near, noEmail, exact], EMAIL), {
      id: exact.id,
      marketingState: "UNSUBSCRIBED",
    });
  });

  test("never picks a near miss from the tokenised search", () => {
    assert.equal(findExactCustomer([near, noEmail], EMAIL), null);
    assert.equal(findExactCustomer([], EMAIL), null);
  });
});

describe("decideConsent", () => {
  const customer = (marketingState: string | null) => ({
    id: "gid://shopify/Customer/9",
    marketingState,
  });

  test("new address: create the customer, pending confirmation", () => {
    assert.deepEqual(decideConsent(null), { action: "create" });
  });

  test("existing, never subscribed: ask them to confirm", () => {
    assert.deepEqual(decideConsent(customer("NOT_SUBSCRIBED")), {
      action: "request-confirmation",
      customerId: "gid://shopify/Customer/9",
    });
  });

  test("existing, unsubscribed: only ask them to confirm, never resubscribe", () => {
    assert.deepEqual(decideConsent(customer("UNSUBSCRIBED")), {
      action: "request-confirmation",
      customerId: "gid://shopify/Customer/9",
    });
  });

  test("already subscribed or pending: change nothing", () => {
    assert.deepEqual(decideConsent(customer("SUBSCRIBED")), { action: "none" });
    assert.deepEqual(decideConsent(customer("PENDING")), { action: "none" });
  });

  test("states Shopify sets itself, or unknown states: change nothing", () => {
    for (const state of ["INVALID", "REDACTED", "SOMETHING_NEW", null]) {
      assert.deepEqual(decideConsent(customer(state)), { action: "none" }, String(state));
    }
  });

  test("the consent written is pending with confirmed opt-in, never subscribed", () => {
    assert.deepEqual(pendingConsent(NOW), {
      marketingState: "PENDING",
      marketingOptInLevel: "CONFIRMED_OPT_IN",
      consentUpdatedAt: "2026-12-02T10:00:00.000Z",
    });
  });
});

describe("parseNewsletterResult", () => {
  test("accepts the action's JSON", () => {
    assert.deepEqual(parseNewsletterResult({ ok: true, message: "Thanks" }), {
      ok: true,
      message: "Thanks",
    });
  });

  test("rejects anything else", () => {
    for (const value of [
      null,
      "Unexpected Server Error",
      {},
      { ok: "true", message: "Thanks" },
      { ok: false },
      { ok: false, message: "" },
      { ok: false, message: 5 },
    ]) {
      assert.equal(parseNewsletterResult(value), null, JSON.stringify(value));
    }
  });
});

describe("classifyNewsletterFailure", () => {
  test("offline wins, whatever the error", () => {
    assert.equal(classifyNewsletterFailure(new TypeError("Failed to fetch"), false), "offline");
    assert.equal(newsletterFailureMessage("offline"), NEWSLETTER_MESSAGES.offline);
  });

  test("a timeout, a network failure and anything else", () => {
    assert.equal(classifyNewsletterFailure(new DOMException("x", "TimeoutError"), true), "timeout");
    assert.equal(classifyNewsletterFailure(new TypeError("Load failed"), true), "network");
    assert.equal(classifyNewsletterFailure(new SyntaxError("Bad JSON"), true), "server");
    assert.equal(classifyNewsletterFailure("boom", true), "server");
    assert.equal(newsletterFailureMessage("server"), NEWSLETTER_MESSAGES.failed);
  });
});

describe("isStaging", () => {
  test("only APP_ENV=staging is staging", () => {
    assert.equal(isStaging({ APP_ENV: "staging" }), true);
    assert.equal(isStaging({ APP_ENV: " Staging " }), true);
    assert.equal(isStaging({ APP_ENV: "production" }), false);
    assert.equal(isStaging({ APP_ENV: "" }), false);
    assert.equal(isStaging({}), false);
  });
});

describe("newsletter outcomes", () => {
  // Typed as a full record, so a new outcome fails `tsc` here until it has a row.
  const EXPECTED: Record<NewsletterOutcome, { status: number; ok: boolean }> = {
    accepted: { status: 200, ok: true },
    invalidEmail: { status: 400, ok: false },
    crossSite: { status: 403, ok: false },
    rateLimited: { status: 429, ok: false },
    failed: { status: 502, ok: false },
    staging: { status: 503, ok: false },
    unavailable: { status: 503, ok: false },
  };

  test("each outcome has its HTTP status and its copy", () => {
    for (const [outcome, { status, ok }] of Object.entries(EXPECTED)) {
      const key = parseNewsletterOutcome(outcome);
      assert.equal(key, outcome);
      if (!key) continue;
      assert.equal(newsletterStatus(key), status, outcome);
      assert.deepEqual(newsletterResult(key), { ok, message: NEWSLETTER_MESSAGES[key] });
    }
    assert.equal(
      NEWSLETTER_MESSAGES.rateLimited,
      "Too many sign-up attempts. Please wait a few minutes and try again.",
    );
  });

  test("only an exact outcome key in the URL is an outcome", () => {
    for (const value of [
      "",
      "ACCEPTED",
      " accepted",
      "accepted ",
      "accepted#x",
      // Messages the form shows itself, never the action's answers.
      "offline",
      "timeout",
      // Inherited object keys.
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
      null,
      undefined,
      200,
      ["accepted"],
    ]) {
      assert.equal(parseNewsletterOutcome(value), null, JSON.stringify(value));
    }
  });

  test("a page URL with ?newsletter= is spotted, whatever its value", () => {
    assert.equal(hasNewsletterOutcomeParam(`${SITE}/?newsletter=accepted`), true);
    assert.equal(hasNewsletterOutcomeParam(`${SITE}/products/bed?variant=2&newsletter=x`), true);
    assert.equal(hasNewsletterOutcomeParam(`${SITE}/?newsletter=`), true);
    assert.equal(hasNewsletterOutcomeParam(`${SITE}/`), false);
    assert.equal(hasNewsletterOutcomeParam(`${SITE}/newsletter?news=letter#newsletter`), false);
  });

  test("links built from the current URL leave the outcome behind", () => {
    // Found in review: variant links kept ?newsletter=, so the message followed the shopper.
    const current = new URLSearchParams(
      "Color=Pink&newsletter=invalidEmail&newsletter=x&after=abc",
    );
    const next = withoutNewsletterOutcome(current);

    assert.equal(next.toString(), "Color=Pink&after=abc");
    assert.equal(
      current.get(NEWSLETTER_OUTCOME_PARAM),
      "invalidEmail",
      "the original is untouched",
    );
  });
});

// What browsers send in `Accept` when they post a form natively.
const NATIVE_ACCEPT = {
  chrome:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  firefoxAndSafari: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

describe("wantsPage", () => {
  function post(accept?: string) {
    const headers = accept === undefined ? undefined : { accept };
    return new Request(`${SITE}/api/newsletter`, { method: "POST", headers });
  }

  test("a native form post wants a page", () => {
    assert.equal(wantsPage(post(NATIVE_ACCEPT.chrome)), true);
    assert.equal(wantsPage(post(NATIVE_ACCEPT.firefoxAndSafari)), true);
    assert.equal(wantsPage(post("TEXT/HTML")), true);
    assert.equal(wantsPage(post("text/html;q=0.5")), true);
  });

  test("the footer form's fetch, a script and anything unsure keep the JSON answer", () => {
    assert.equal(wantsPage(post("application/json")), false);
    assert.equal(wantsPage(post("application/json, text/html")), false);
    assert.equal(wantsPage(post("*/*")), false);
    assert.equal(wantsPage(post()), false);
    assert.equal(wantsPage(post("text/html;q=0, */*")), false);
    assert.equal(wantsPage(post("text/html; q=0.000")), false);
  });
});

describe("newsletterReturnPath", () => {
  function from(referer: string | null) {
    const headers: Record<string, string> = { origin: SITE };
    if (referer !== null) headers.referer = referer;
    return new Request(`${SITE}/api/newsletter`, { method: "POST", headers });
  }

  test("goes back to the page the form was on, adding only the outcome and the form's anchor", () => {
    assert.equal(
      newsletterReturnPath(from(`${SITE}/collections/dogs?sort=price`), "accepted"),
      `/collections/dogs?sort=price&${NEWSLETTER_OUTCOME_PARAM}=accepted#${NEWSLETTER_INPUT_ID}`,
    );
    assert.equal(
      newsletterReturnPath(from(`${SITE}/pages/about#team`), "invalidEmail"),
      "/pages/about?newsletter=invalidEmail#newsletter-email",
    );
  });

  test("replaces an earlier outcome rather than adding a second", () => {
    assert.equal(
      newsletterReturnPath(from(`${SITE}/?newsletter=invalidEmail#newsletter-email`), "accepted"),
      "/?newsletter=accepted#newsletter-email",
    );
  });

  test("anything but a page on this origin goes back to the homepage", () => {
    for (const referer of [
      null,
      "",
      "not a url",
      "https://evil.example/collections/dogs",
      "https://other.shop.example/collections/dogs",
      "http://shop.example/collections/dogs",
      // Same origin, but a browser would read the path as another host.
      `${SITE}//evil.example/collections`,
      `${SITE}/\\evil.example/collections`,
      // The endpoint itself has no page.
      `${SITE}/api/newsletter`,
      `${SITE}/API/Newsletter/`,
      `${SITE}/${"a".repeat(3000)}`,
    ]) {
      assert.equal(
        newsletterReturnPath(from(referer), "failed"),
        "/?newsletter=failed#newsletter-email",
        String(referer),
      );
    }
  });
});

describe("handleNewsletterSignup", () => {
  type AdminCall = {
    url: string;
    token: string | null;
    query: string;
    variables: unknown;
    signal: AbortSignal | null | undefined;
  };
  type SignupEnv = Parameters<typeof handleNewsletterSignup>[1];

  function signupRequest(
    fields: Record<string, string>,
    headers: Record<string, string> = { origin: SITE, "sec-fetch-site": "same-origin" },
  ): Request {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return new Request(`${SITE}/api/newsletter`, { method: "POST", headers, body });
  }

  function freshLimiter() {
    return createRateLimiter({
      limit: NEWSLETTER_RATE_LIMIT,
      windowMs: NEWSLETTER_RATE_WINDOW_MS,
      maxKeys: 100,
    });
  }

  /**
   * Runs a sign-up with the fixed test clock, a sleep that returns at once, and a fresh rate
   * limiter, unless the test passes its own.
   */
  function signup(request: Request, env: SignupEnv = ENV, options: SignupOptions = {}) {
    return handleNewsletterSignup(request, env, {
      now: () => NOW,
      sleep: async () => {},
      limiter: freshLimiter(),
      ...options,
    });
  }

  /** A clock the test moves on by hand. */
  function manualClock() {
    let ms = NOW.getTime();
    return {
      now: () => new Date(ms),
      advance(by: number) {
        ms += by;
      },
      elapsed: () => ms - NOW.getTime(),
    };
  }

  /** Stubs the Admin API: answers each call with the next response, and records the calls. */
  function stubAdminApi(...responses: Array<unknown | Response>): AdminCall[] {
    return stubSlowAdminApi(() => {}, ...responses);
  }

  /** `stubAdminApi`, calling `onCall` as each call arrives, e.g. to move a clock on. */
  function stubSlowAdminApi(onCall: () => void, ...responses: Array<unknown | Response>) {
    const calls: AdminCall[] = [];
    mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
      onCall();
      const request = new Request(input, init);
      const sent: unknown = await request.json();
      assert.ok(
        typeof sent === "object" && sent !== null && "query" in sent && "variables" in sent,
      );
      assert.equal(typeof sent.query, "string");
      calls.push({
        url: request.url,
        token: request.headers.get("x-shopify-access-token"),
        query: String(sent.query),
        variables: sent.variables,
        signal: init?.signal,
      });
      const next = responses.shift();
      if (next === undefined) throw new Error("Unexpected Admin API call");
      return next instanceof Response ? next : Response.json(next);
    });
    return calls;
  }

  function searchResult(...nodes: Array<{ email: string; state: string }>) {
    return {
      data: {
        customers: {
          nodes: nodes.map((node, index) => ({
            id: `gid://shopify/Customer/${index + 1}`,
            defaultEmailAddress: { emailAddress: node.email, marketingState: node.state },
          })),
        },
      },
    };
  }

  const CREATED = {
    data: { customerCreate: { customer: { id: "gid://shopify/Customer/7" }, userErrors: [] } },
  };
  const UPDATED = {
    data: {
      customerEmailMarketingConsentUpdate: {
        customer: { id: "gid://shopify/Customer/1" },
        userErrors: [],
      },
    },
  };
  const PENDING_CONSENT = {
    marketingState: "PENDING",
    marketingOptInLevel: "CONFIRMED_OPT_IN",
    consentUpdatedAt: NOW.toISOString(),
  };

  function silenceErrors(): string[] {
    const logged: string[] = [];
    mock.method(console, "error", (...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    });
    return logged;
  }

  function answer(outcome: NewsletterOutcome) {
    return { outcome, status: newsletterStatus(outcome), result: newsletterResult(outcome) };
  }

  const ACCEPTED = {
    outcome: "accepted",
    status: 200,
    result: { ok: true, message: NEWSLETTER_MESSAGES.accepted },
  };

  test("new address: searches exactly, then creates a pending, confirmed-opt-in customer", async () => {
    const calls = stubAdminApi(searchResult(), CREATED);

    assert.deepEqual(await signup(signupRequest({ email: " Shopper@Example.com " })), ACCEPTED);

    assert.equal(calls.length, 2);
    assert.equal(
      calls[0].url,
      `https://${STORE_DOMAIN}/admin/api/${ADMIN_API_VERSION}/graphql.json`,
    );
    assert.equal(calls[0].token, "test-admin-token");
    assert.match(calls[0].query, /customers\(first: 5, query: \$query\)/);
    assert.deepEqual(calls[0].variables, { query: `email:"${EMAIL}"` });
    assert.match(calls[1].query, /customerCreate/);
    assert.deepEqual(calls[1].variables, {
      input: { email: EMAIL, emailMarketingConsent: PENDING_CONSENT, tags: ["newsletter"] },
    });
  });

  test("a near miss in the search is not the customer: a new one is created", async () => {
    const calls = stubAdminApi(
      searchResult({ email: "other.shopper@example.com", state: "UNSUBSCRIBED" }),
      CREATED,
    );

    assert.deepEqual(await signup(signupRequest({ email: EMAIL })), ACCEPTED);
    assert.match(calls[1].query, /customerCreate/);
  });

  for (const state of ["NOT_SUBSCRIBED", "UNSUBSCRIBED"]) {
    test(`existing ${state} customer: marked pending, so they must confirm by email`, async () => {
      const calls = stubAdminApi(searchResult({ email: EMAIL, state }), UPDATED);

      assert.deepEqual(await signup(signupRequest({ email: EMAIL })), ACCEPTED);

      assert.equal(calls.length, 2);
      assert.match(calls[1].query, /customerEmailMarketingConsentUpdate/);
      assert.deepEqual(calls[1].variables, {
        input: { customerId: "gid://shopify/Customer/1", emailMarketingConsent: PENDING_CONSENT },
      });
      assert.doesNotMatch(JSON.stringify(calls), /"SUBSCRIBED"/);
    });
  }

  for (const state of ["SUBSCRIBED", "PENDING"]) {
    test(`existing ${state} customer: nothing written, same answer as a new address`, async () => {
      const calls = stubAdminApi(searchResult({ email: EMAIL, state }));

      assert.deepEqual(await signup(signupRequest({ email: EMAIL })), ACCEPTED);
      assert.equal(calls.length, 1);
    });
  }

  test("a cross-site POST is refused before anything else", async () => {
    const calls = stubAdminApi();
    const request = signupRequest(
      { email: EMAIL },
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    );

    assert.deepEqual(await signup(request), {
      outcome: "crossSite",
      status: 403,
      result: { ok: false, message: NEWSLETTER_MESSAGES.crossSite },
    });
    assert.equal(calls.length, 0);
  });

  test("a POST with no Origin or Sec-Fetch-Site (a script) is refused", async () => {
    const calls = stubAdminApi();

    const { status } = await signup(signupRequest({ email: EMAIL }, {}));
    assert.equal(status, 403);
    assert.equal(calls.length, 0);
  });

  test("a filled honeypot gets the normal answer and writes nothing", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await signup(signupRequest({ email: EMAIL, website: "https://spam.example" })),
      ACCEPTED,
    );
    assert.equal(calls.length, 0);
  });

  test("the honeypot is checked last, so a caught bot gets every answer a person would", async () => {
    const calls = stubAdminApi();
    const bot = (email: string) => signupRequest({ email, website: "https://spam.example" });

    assert.deepEqual(await signup(bot("nope")), answer("invalidEmail"));
    assert.deepEqual(await signup(bot(EMAIL), { ...ENV, APP_ENV: "staging" }), answer("staging"));
    assert.deepEqual(
      await signup(bot(EMAIL), { PUBLIC_STORE_DOMAIN: STORE_DOMAIN }),
      answer("unavailable"),
    );
    assert.equal(calls.length, 0);
  });

  test("an invalid email, a missing one or a body that isn't a form is a 400", async () => {
    const calls = stubAdminApi();
    const invalid = {
      outcome: "invalidEmail",
      status: 400,
      result: { ok: false, message: NEWSLETTER_MESSAGES.invalidEmail },
    };

    assert.deepEqual(await signup(signupRequest({ email: "nope" })), invalid);
    assert.deepEqual(await signup(signupRequest({})), invalid);
    const json = new Request(`${SITE}/api/newsletter`, {
      method: "POST",
      headers: { origin: SITE, "content-type": "application/json" },
      body: JSON.stringify({ email: EMAIL }),
    });
    assert.deepEqual(await signup(json), invalid);
    const hugeForm = new FormData();
    hugeForm.set("email", EMAIL);
    const huge = new Request(`${SITE}/api/newsletter`, {
      method: "POST",
      headers: { origin: SITE, "content-length": "100000" },
      body: hugeForm,
    });
    assert.deepEqual(await signup(huge), invalid);
    assert.equal(calls.length, 0);
  });

  test("staging answers that sign-up is off, before any Admin API call", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await signup(signupRequest({ email: EMAIL }), { ...ENV, APP_ENV: "staging" }),
      {
        outcome: "staging",
        status: 503,
        result: { ok: false, message: "Sign-up is turned off on staging." },
      },
    );
    assert.equal(calls.length, 0);
  });

  test("no Admin API token: sign-up isn't available yet", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await signup(signupRequest({ email: EMAIL }), { PUBLIC_STORE_DOMAIN: STORE_DOMAIN }),
      {
        outcome: "unavailable",
        status: 503,
        result: { ok: false, message: NEWSLETTER_MESSAGES.unavailable },
      },
    );
    assert.equal(calls.length, 0);
  });

  const FAILED = {
    outcome: "failed",
    status: 502,
    result: { ok: false, message: NEWSLETTER_MESSAGES.failed },
  };

  test("Admin API failures answer 502 and log no personal data", async (t) => {
    const cases: Array<[string, Array<unknown | Response>]> = [
      ["HTTP error", [new Response("Bad gateway", { status: 502 })]],
      ["GraphQL errors", [{ errors: [{ message: `Throttled for ${EMAIL}` }] }]],
      ["malformed search", [{ data: { customers: { nodes: [{ id: 1 }] } } }]],
      ["missing search", [{ data: {} }]],
      [
        "create user errors",
        [
          searchResult(),
          {
            data: {
              customerCreate: {
                customer: null,
                userErrors: [{ field: ["email"], message: `${EMAIL} is taken` }],
              },
            },
          },
        ],
      ],
      [
        "create without a customer",
        [searchResult(), { data: { customerCreate: { customer: null, userErrors: [] } } }],
      ],
      [
        "consent user errors",
        [
          searchResult({ email: EMAIL, state: "UNSUBSCRIBED" }),
          {
            data: {
              customerEmailMarketingConsentUpdate: {
                customer: null,
                userErrors: [{ field: ["input"], message: "Nope" }],
              },
            },
          },
        ],
      ],
    ];

    for (const [name, responses] of cases) {
      await t.test(name, async () => {
        stubAdminApi(...responses);
        const logged = silenceErrors();

        assert.deepEqual(await signup(signupRequest({ email: EMAIL })), FAILED);
        assert.equal(logged.length, 1);
        assert.doesNotMatch(logged[0], /shopper|example\.com|test-admin-token/);
        mock.restoreAll();
      });
    }
  });

  test("one deadline, shorter than the form's wait, covers every Admin API call", async () => {
    // Two calls of 10 s each used to take up to 20 s, past the form's 15 s wait.
    assert.ok(NEWSLETTER_SERVER_BUDGET_MS < NEWSLETTER_TIMEOUT_MS);
    const deadline = new AbortController();
    const timeout = mock.method(AbortSignal, "timeout", () => deadline.signal);
    const calls = stubAdminApi(searchResult(), CREATED);

    assert.deepEqual(await signup(signupRequest({ email: EMAIL })), ACCEPTED);

    assert.deepEqual(
      timeout.mock.calls.map((call) => call.arguments),
      [[NEWSLETTER_SERVER_BUDGET_MS]],
    );
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.signal === deadline.signal));
  });

  test("running out of time on the second Admin API call answers 502", async () => {
    const deadline = new AbortController();
    mock.method(AbortSignal, "timeout", () => deadline.signal);
    let callCount = 0;
    mock.method(globalThis, "fetch", async (_input: unknown, init?: RequestInit) => {
      callCount++;
      assert.equal(init?.signal, deadline.signal);
      if (callCount === 1) return Response.json(searchResult());
      // The shared deadline runs out while the create is in flight, as fetch reports it.
      deadline.abort();
      throw new DOMException("Timed out", "TimeoutError");
    });
    const logged = silenceErrors();

    assert.deepEqual(await signup(signupRequest({ email: EMAIL })), FAILED);
    assert.equal(callCount, 2);
    assert.equal(logged[0], "Newsletter sign-up failed: TimeoutError");
  });

  test("a network failure or timeout reaching the Admin API answers 502", async () => {
    for (const error of [
      new TypeError("fetch failed"),
      new DOMException("Timed out", "TimeoutError"),
    ]) {
      mock.method(globalThis, "fetch", async () => {
        throw error;
      });
      const logged = silenceErrors();

      assert.deepEqual(await signup(signupRequest({ email: EMAIL })), FAILED);
      assert.equal(logged[0], `Newsletter sign-up failed: ${error.name}`);
      mock.restoreAll();
    }
  });

  describe("rate limit", () => {
    function fromIp(ip: string | null, fields: Record<string, string> = { email: EMAIL }) {
      const headers: Record<string, string> = { origin: SITE, "sec-fetch-site": "same-origin" };
      if (ip !== null) headers[BUYER_IP_HEADER] = ip;
      return signupRequest(fields, headers);
    }
    const BOT = { email: EMAIL, website: "https://spam.example" };

    test("allows 5 attempts per IP in 10 minutes, then answers 429 before reading the form", async () => {
      assert.equal(NEWSLETTER_RATE_LIMIT, 5);
      assert.equal(NEWSLETTER_RATE_WINDOW_MS, 10 * 60 * 1000);
      const limiter = freshLimiter();
      const calls = stubAdminApi();

      // Honeypot hits count like anyone's, so a caught bot is limited exactly like a person.
      for (let attempt = 1; attempt <= 5; attempt++) {
        assert.deepEqual(await signup(fromIp("203.0.113.7", BOT), ENV, { limiter }), ACCEPTED);
      }
      const limited = fromIp("203.0.113.7");
      assert.deepEqual(await signup(limited, ENV, { limiter }), {
        outcome: "rateLimited",
        status: 429,
        result: { ok: false, message: NEWSLETTER_MESSAGES.rateLimited },
      });
      assert.equal(limited.bodyUsed, false);
      assert.equal(calls.length, 0);

      // Another shopper isn't affected.
      assert.deepEqual(await signup(fromIp("203.0.113.8", BOT), ENV, { limiter }), ACCEPTED);
    });

    test("an IP gets attempts back as old ones leave the window", async () => {
      const limiter = freshLimiter();
      const clock = manualClock();
      const options = { limiter, now: clock.now };
      for (let attempt = 1; attempt <= 5; attempt++) {
        await signup(fromIp("203.0.113.9", BOT), ENV, options);
      }

      clock.advance(NEWSLETTER_RATE_WINDOW_MS - 1);
      assert.equal((await signup(fromIp("203.0.113.9", BOT), ENV, options)).outcome, "rateLimited");
      clock.advance(1);
      assert.equal((await signup(fromIp("203.0.113.9", BOT), ENV, options)).outcome, "accepted");
    });

    test("invalid emails count, cross-site requests don't", async () => {
      const limiter = freshLimiter();
      const crossSite = () =>
        signupRequest(BOT, { origin: "https://evil.example", [BUYER_IP_HEADER]: "198.51.100.4" });
      for (let attempt = 1; attempt <= 10; attempt++) {
        assert.equal((await signup(crossSite(), ENV, { limiter })).outcome, "crossSite");
      }
      for (let attempt = 1; attempt <= 5; attempt++) {
        const invalid = fromIp("198.51.100.4", { email: "nope" });
        assert.equal((await signup(invalid, ENV, { limiter })).outcome, "invalidEmail");
      }
      assert.equal((await signup(fromIp("198.51.100.4"), ENV, { limiter })).outcome, "rateLimited");
    });

    test("IPv6 addresses in one /64 share a count", async () => {
      const limiter = freshLimiter();
      for (let host = 1; host <= 5; host++) {
        await signup(fromIp(`2001:db8:1:2::${host}`, BOT), ENV, { limiter });
      }
      const sameNetwork = fromIp("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff", BOT);
      assert.equal((await signup(sameNetwork, ENV, { limiter })).outcome, "rateLimited");
      assert.equal(
        (await signup(fromIp("2001:db8:1:3::1", BOT), ENV, { limiter })).outcome,
        "accepted",
      );
    });

    test("with no buyer IP there's nothing to count by, so nobody is limited", async () => {
      const limiter = freshLimiter();
      for (let attempt = 1; attempt <= 10; attempt++) {
        assert.deepEqual(await signup(fromIp(null, BOT), ENV, { limiter }), ACCEPTED);
      }
    });
  });

  describe("response-time floor", () => {
    const BOT = { email: EMAIL, website: "https://spam.example" };

    test("stays well inside the server's budget and the form's wait", () => {
      assert.ok(NEWSLETTER_MIN_RESPONSE_MS > 0);
      assert.ok(NEWSLETTER_MIN_RESPONSE_MS <= NEWSLETTER_SERVER_BUDGET_MS / 4);
      assert.ok(NEWSLETTER_SERVER_BUDGET_MS < NEWSLETTER_TIMEOUT_MS);
    });

    test("a caught bot, a known address and a new one all answer at the floor", async (t) => {
      const latencyMs = 300;
      const cases: Array<[string, Record<string, string>, Array<unknown>]> = [
        ["honeypot, no Admin API call", BOT, []],
        [
          "already subscribed, one call",
          { email: EMAIL },
          [searchResult({ email: EMAIL, state: "SUBSCRIBED" })],
        ],
        ["new address, two calls", { email: EMAIL }, [searchResult(), CREATED]],
      ];

      for (const [name, fields, responses] of cases) {
        await t.test(name, async () => {
          const clock = manualClock();
          const slept: number[] = [];
          const calls = stubSlowAdminApi(() => clock.advance(latencyMs), ...responses);

          const response = await signup(signupRequest(fields), ENV, {
            now: clock.now,
            sleep: async (ms) => {
              slept.push(ms);
              clock.advance(ms);
            },
          });

          assert.deepEqual(response, ACCEPTED);
          assert.equal(calls.length, responses.length);
          assert.equal(slept.length, 1);
          assert.equal(clock.elapsed(), NEWSLETTER_MIN_RESPONSE_MS);
          mock.restoreAll();
        });
      }
    });

    test("a failed sign-up waits for the floor too", async () => {
      const clock = manualClock();
      const slept: number[] = [];
      stubSlowAdminApi(() => clock.advance(400), new Response("Bad gateway", { status: 502 }));
      silenceErrors();

      const response = await signup(signupRequest({ email: EMAIL }), ENV, {
        now: clock.now,
        sleep: async (ms) => {
          slept.push(ms);
        },
      });

      assert.deepEqual(response, FAILED);
      assert.deepEqual(slept, [NEWSLETTER_MIN_RESPONSE_MS - 400]);
    });

    test("an Admin API slower than the floor isn't padded: the channel is narrowed, not closed", async () => {
      const clock = manualClock();
      const slept: number[] = [];
      stubSlowAdminApi(() => clock.advance(1_500), searchResult(), CREATED);

      await signup(signupRequest({ email: EMAIL }), ENV, {
        now: clock.now,
        sleep: async (ms) => {
          slept.push(ms);
        },
      });

      assert.deepEqual(slept, []);
      assert.equal(clock.elapsed(), 3_000);
    });

    test("answers a person and a bot get alike don't wait", async () => {
      const slept: number[] = [];
      const sleep = async (ms: number) => {
        slept.push(ms);
      };
      const crossSite = signupRequest(BOT, { origin: "https://evil.example" });
      const refuseAll = createRateLimiter({ limit: 0, windowMs: 1, maxKeys: 1 });
      const counted = signupRequest(BOT, { origin: SITE, [BUYER_IP_HEADER]: "192.0.2.1" });

      assert.equal((await signup(crossSite, ENV, { sleep })).outcome, "crossSite");
      assert.equal(
        (await signup(counted, ENV, { sleep, limiter: refuseAll })).outcome,
        "rateLimited",
      );
      assert.equal(
        (await signup(signupRequest({ ...BOT, email: "nope" }), ENV, { sleep })).outcome,
        "invalidEmail",
      );
      assert.equal(
        (await signup(signupRequest(BOT), { ...ENV, APP_ENV: "staging" }, { sleep })).outcome,
        "staging",
      );
      assert.equal(
        (await signup(signupRequest(BOT), { PUBLIC_STORE_DOMAIN: STORE_DOMAIN }, { sleep }))
          .outcome,
        "unavailable",
      );
      assert.deepEqual(slept, []);
    });

    test("by default it really waits", async () => {
      // The clock says the floor is 40 ms away, so the real sleep is short.
      let calls = 0;
      const now = () =>
        new Date(NOW.getTime() + (calls++ === 0 ? 0 : NEWSLETTER_MIN_RESPONSE_MS - 40));
      const started = performance.now();

      await handleNewsletterSignup(signupRequest(BOT), ENV, { now, limiter: freshLimiter() });

      assert.ok(performance.now() - started >= 30);
    });
  });

  test("every outcome without JavaScript goes back to the page, with only its key in the URL", async (t) => {
    const page = `${SITE}/products/dog-bed?variant=2`;
    const native = {
      origin: SITE,
      "sec-fetch-site": "same-origin",
      accept: NATIVE_ACCEPT.chrome,
      referer: page,
    };
    const cases: Array<{
      outcome: NewsletterOutcome;
      fields?: Record<string, string>;
      headers?: Record<string, string>;
      env?: SignupEnv;
      options?: SignupOptions;
      admin?: unknown[];
      path?: string;
    }> = [
      { outcome: "accepted", fields: { email: EMAIL, website: "https://spam.example" } },
      { outcome: "invalidEmail", fields: { email: "nope@" } },
      {
        outcome: "crossSite",
        headers: { ...native, origin: "https://evil.example", referer: "https://evil.example/" },
        path: "/",
      },
      {
        outcome: "rateLimited",
        headers: { ...native, [BUYER_IP_HEADER]: "192.0.2.1" },
        options: { limiter: createRateLimiter({ limit: 0, windowMs: 1, maxKeys: 1 }) },
      },
      { outcome: "staging", env: { ...ENV, APP_ENV: "staging" } },
      { outcome: "unavailable", env: { PUBLIC_STORE_DOMAIN: STORE_DOMAIN } },
      { outcome: "failed", admin: [new Response("Bad gateway", { status: 502 })] },
    ];

    for (const {
      outcome,
      fields = { email: EMAIL },
      headers = native,
      env,
      options,
      admin = [],
      path,
    } of cases) {
      await t.test(outcome, async () => {
        stubAdminApi(...admin);
        silenceErrors();
        const request = signupRequest(fields, headers);

        const response = await signup(request, env, options);
        assert.equal(response.outcome, outcome);
        assert.equal(wantsPage(request), true);

        const location = newsletterReturnPath(request, response.outcome);
        const back = path ?? "/products/dog-bed?variant=2";
        const join = back.includes("?") ? "&" : "?";
        assert.equal(location, `${back}${join}newsletter=${outcome}#newsletter-email`);
        assert.doesNotMatch(location, /shopper|nope|spam/);
        // What the footer reads back from that URL.
        const shown = parseNewsletterOutcome(
          new URL(location, SITE).searchParams.get(NEWSLETTER_OUTCOME_PARAM),
        );
        assert.equal(shown, outcome);
        mock.restoreAll();
      });
    }
  });
});

describe("api/newsletter action", () => {
  function callAction(request: Request, env = ENV) {
    const context = new RouterContextProvider();
    context.set(envContext, env);
    return action({
      request,
      url: new URL(request.url),
      pattern: "/api/newsletter",
      params: {},
      context,
    });
  }

  function post(email: string, headers: Record<string, string>) {
    const body = new FormData();
    body.set("email", email);
    return new Request(`${SITE}/api/newsletter`, {
      method: "POST",
      headers: { origin: SITE, "sec-fetch-site": "same-origin", ...headers },
      body,
    });
  }

  test("the footer form's fetch still gets JSON and the HTTP status", async () => {
    const answer = await callAction(post("nope", { accept: "application/json" }));

    assert.ok(!(answer instanceof Response));
    assert.equal(answer.init?.status, 400);
    assert.deepEqual(answer.data, { ok: false, message: NEWSLETTER_MESSAGES.invalidEmail });
  });

  test("a native form post gets a 303 back to its page, never the email in the URL", async () => {
    const answer = await callAction(
      post("nope@example", {
        accept: NATIVE_ACCEPT.firefoxAndSafari,
        referer: `${SITE}/collections/cats`,
      }),
    );

    assert.ok(answer instanceof Response);
    assert.equal(answer.status, 303);
    const location = answer.headers.get("location");
    assert.equal(location, "/collections/cats?newsletter=invalidEmail#newsletter-email");
    assert.doesNotMatch(String(location), /nope/);
  });

  test("this isolate's limiter answers the sixth attempt from one IP with 429", async () => {
    const ip = { [BUYER_IP_HEADER]: "192.0.2.77", accept: "application/json" };
    for (let attempt = 1; attempt <= 5; attempt++) {
      const answer = await callAction(post("nope", ip));
      assert.ok(!(answer instanceof Response));
      assert.equal(answer.init?.status, 400);
    }

    const json = await callAction(post("nope", ip));
    assert.ok(!(json instanceof Response));
    assert.equal(json.init?.status, 429);
    assert.deepEqual(json.data, { ok: false, message: NEWSLETTER_MESSAGES.rateLimited });

    const page = await callAction(
      post("nope", { ...ip, accept: NATIVE_ACCEPT.chrome, referer: `${SITE}/` }),
    );
    assert.ok(page instanceof Response);
    assert.equal(page.headers.get("location"), "/?newsletter=rateLimited#newsletter-email");
  });
});

describe("newsletterFieldError", () => {
  // The form checks the field itself (noValidate) so the error stays on screen in words.
  test("a valid field has no error", () => {
    assert.equal(newsletterFieldError({ valid: true, valueMissing: false }), null);
  });

  test("an empty field asks for an address", () => {
    assert.equal(
      newsletterFieldError({ valid: false, valueMissing: true }),
      NEWSLETTER_MESSAGES.missingEmail,
    );
  });

  test("a malformed address asks for a valid one", () => {
    assert.equal(
      newsletterFieldError({ valid: false, valueMissing: false }),
      NEWSLETTER_MESSAGES.invalidEmail,
    );
  });
});

describe("newsletterDescribedBy", () => {
  const ids = { error: "e", status: "s" };

  test("the field's own error describes it", () => {
    assert.equal(
      newsletterDescribedBy({ fieldError: true, returnedWithoutScript: false }, ids),
      "e",
    );
  });

  test("a result from a submit with JavaScript doesn't, so NVDA reads it once", () => {
    assert.equal(
      newsletterDescribedBy({ fieldError: false, returnedWithoutScript: false }, ids),
      undefined,
    );
  });

  test("a result that came back without JavaScript does, since nothing announced it", () => {
    assert.equal(
      newsletterDescribedBy({ fieldError: false, returnedWithoutScript: true }, ids),
      "e s",
    );
  });
});
