import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, describe, mock } from "node:test";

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
  NEWSLETTER_MESSAGES,
  NEWSLETTER_SERVER_BUDGET_MS,
  NEWSLETTER_TIMEOUT_MS,
  classifyNewsletterFailure,
  customerEmailSearchQuery,
  decideConsent,
  findExactCustomer,
  isHoneypotFilled,
  isSignupFromThisSite,
  newsletterFailureMessage,
  normaliseEmail,
  parseNewsletterResult,
  pendingConsent,
} = await import("../app/lib/newsletter.ts");
const { ADMIN_API_VERSION, handleNewsletterSignup } =
  await import("../app/lib/newsletter.server.ts");
const { isStaging } = await import("../app/lib/env.ts");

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

describe("handleNewsletterSignup", () => {
  type AdminCall = {
    url: string;
    token: string | null;
    query: string;
    variables: unknown;
    signal: AbortSignal | null | undefined;
  };

  function signupRequest(
    fields: Record<string, string>,
    headers: Record<string, string> = { origin: SITE, "sec-fetch-site": "same-origin" },
  ): Request {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return new Request(`${SITE}/api/newsletter`, { method: "POST", headers, body });
  }

  /** Stubs the Admin API: answers each call with the next response, and records the calls. */
  function stubAdminApi(...responses: Array<unknown | Response>): AdminCall[] {
    const calls: AdminCall[] = [];
    mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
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

  const ACCEPTED = { status: 200, result: { ok: true, message: NEWSLETTER_MESSAGES.accepted } };

  test("new address: searches exactly, then creates a pending, confirmed-opt-in customer", async () => {
    const calls = stubAdminApi(searchResult(), CREATED);

    assert.deepEqual(
      await handleNewsletterSignup(
        signupRequest({ email: " Shopper@Example.com " }),
        ENV,
        () => NOW,
      ),
      ACCEPTED,
    );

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

    assert.deepEqual(
      await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV, () => NOW),
      ACCEPTED,
    );
    assert.match(calls[1].query, /customerCreate/);
  });

  for (const state of ["NOT_SUBSCRIBED", "UNSUBSCRIBED"]) {
    test(`existing ${state} customer: marked pending, so they must confirm by email`, async () => {
      const calls = stubAdminApi(searchResult({ email: EMAIL, state }), UPDATED);

      assert.deepEqual(
        await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV, () => NOW),
        ACCEPTED,
      );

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

      assert.deepEqual(
        await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV, () => NOW),
        ACCEPTED,
      );
      assert.equal(calls.length, 1);
    });
  }

  test("a cross-site POST is refused before anything else", async () => {
    const calls = stubAdminApi();
    const request = signupRequest(
      { email: EMAIL },
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    );

    assert.deepEqual(await handleNewsletterSignup(request, ENV), {
      status: 403,
      result: { ok: false, message: NEWSLETTER_MESSAGES.crossSite },
    });
    assert.equal(calls.length, 0);
  });

  test("a POST with no Origin or Sec-Fetch-Site (a script) is refused", async () => {
    const calls = stubAdminApi();

    const { status } = await handleNewsletterSignup(signupRequest({ email: EMAIL }, {}), ENV);
    assert.equal(status, 403);
    assert.equal(calls.length, 0);
  });

  test("a filled honeypot gets the normal answer and writes nothing", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await handleNewsletterSignup(
        signupRequest({ email: EMAIL, website: "https://spam.example" }),
        ENV,
      ),
      ACCEPTED,
    );
    assert.equal(calls.length, 0);
  });

  test("an invalid email, a missing one or a body that isn't a form is a 400", async () => {
    const calls = stubAdminApi();
    const invalid = {
      status: 400,
      result: { ok: false, message: NEWSLETTER_MESSAGES.invalidEmail },
    };

    assert.deepEqual(await handleNewsletterSignup(signupRequest({ email: "nope" }), ENV), invalid);
    assert.deepEqual(await handleNewsletterSignup(signupRequest({}), ENV), invalid);
    const json = new Request(`${SITE}/api/newsletter`, {
      method: "POST",
      headers: { origin: SITE, "content-type": "application/json" },
      body: JSON.stringify({ email: EMAIL }),
    });
    assert.deepEqual(await handleNewsletterSignup(json, ENV), invalid);
    const hugeForm = new FormData();
    hugeForm.set("email", EMAIL);
    const huge = new Request(`${SITE}/api/newsletter`, {
      method: "POST",
      headers: { origin: SITE, "content-length": "100000" },
      body: hugeForm,
    });
    assert.deepEqual(await handleNewsletterSignup(huge, ENV), invalid);
    assert.equal(calls.length, 0);
  });

  test("staging answers that sign-up is off, before any Admin API call", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await handleNewsletterSignup(signupRequest({ email: EMAIL }), { ...ENV, APP_ENV: "staging" }),
      {
        status: 503,
        result: { ok: false, message: "Sign-up is turned off on staging." },
      },
    );
    assert.equal(calls.length, 0);
  });

  test("no Admin API token: sign-up isn't available yet", async () => {
    const calls = stubAdminApi();

    assert.deepEqual(
      await handleNewsletterSignup(signupRequest({ email: EMAIL }), {
        PUBLIC_STORE_DOMAIN: STORE_DOMAIN,
      }),
      {
        status: 503,
        result: { ok: false, message: NEWSLETTER_MESSAGES.unavailable },
      },
    );
    assert.equal(calls.length, 0);
  });

  const FAILED = { status: 502, result: { ok: false, message: NEWSLETTER_MESSAGES.failed } };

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

        assert.deepEqual(
          await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV, () => NOW),
          FAILED,
        );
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

    assert.deepEqual(await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV), ACCEPTED);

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

    assert.deepEqual(await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV), FAILED);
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

      assert.deepEqual(await handleNewsletterSignup(signupRequest({ email: EMAIL }), ENV), FAILED);
      assert.equal(logged[0], `Newsletter sign-up failed: ${error.name}`);
      mock.restoreAll();
    }
  });
});
