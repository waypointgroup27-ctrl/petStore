// lib/email-sign-up.ts and lib/email-sign-up.server.ts: what the email sign-up page shows, that only
// a signed-in customer can change anything, that staging never does, that a failure says so, and
// that no email address reaches the page's URL or the log. No request leaves the test: the Customer
// Account API's client is a stand-in.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach, mock } from "node:test";

import type { CustomerAccountDocument } from "@shopify/hydrogen/customer-account";

import type {
  EMAIL_SIGN_UP_MUTATION,
  EMAIL_SIGN_UP_QUERY,
  EMAIL_STOP_MUTATION,
} from "../app/lib/email-sign-up.server.ts";
import "./helpers/app-modules.ts";

// Dynamic imports: static imports are linked before the helper's hook is registered.
const { emailProblem, emailProblemMessage, parseEmailChange, signUpState } =
  await import("../app/lib/email-sign-up.ts");
const { changeEmailSignUp, loadEmailSignUp } = await import("../app/lib/email-sign-up.server.ts");

type ResultOf<Doc> =
  Doc extends CustomerAccountDocument<infer Result, never, string> ? Result : never;
type Page = ResultOf<typeof EMAIL_SIGN_UP_QUERY>;
type SignedUp = ResultOf<typeof EMAIL_SIGN_UP_MUTATION>;
type Stopped = ResultOf<typeof EMAIL_STOP_MUTATION>;
type Address = NonNullable<NonNullable<Page["customer"]>["emailAddress"]>;
type SignUpErrors = NonNullable<SignedUp["customerEmailMarketingSubscribe"]>["userErrors"];

/**
 * What Shopify answers, typed from the page's own queries so a changed query fails here. The schema
 * says there is always a customer; the page doesn't count on it.
 */
type Answer = {
  data: Page | SignedUp | Stopped | { customer: null } | null;
  errors?: { message: string }[];
};

type Account = NonNullable<Parameters<typeof loadEmailSignUp>[2]>;

const EMAIL = "shopper@example.com";
const TOKEN = "customer-token";
const LIVE = {};

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  mock.method(console, "error", (...args: unknown[]) => logged.push(args.join(" ")));
});
afterEach(() => mock.restoreAll());

/** A signed-in (or, with no token, signed-out) customer whose requests get `answer`. */
function account(answer: () => Answer, accessToken: string | null = TOKEN) {
  const asked: { operation: string; accessToken: string }[] = [];
  const stand = {
    client: {
      graphql: async (document: { source: string }, options: { accessToken: string }) => {
        const operation = /(?:query|mutation) (\w+)/.exec(document.source)?.[1] ?? "?";
        asked.push({ operation, accessToken: options.accessToken });
        return answer();
      },
    },
    session: { getOrRefreshAccessToken: async () => accessToken },
    sessionManager: {},
    requestContext: {},
  };
  return { account: stand as unknown as Account, asked };
}

const customer = (
  marketingState: Address["marketingState"],
  emailAddress: string | null = EMAIL,
): { data: Page } => ({
  data: { customer: { emailAddress: { emailAddress, marketingState } } },
});
const subscribed = (codes: SignUpErrors[number]["code"][]): { data: SignedUp } => ({
  data: { customerEmailMarketingSubscribe: { userErrors: codes.map((code) => ({ code })) } },
});

const page = (search = "") => new Request(`https://shop.example/emails${search}`);
const press = (change: string) =>
  new Request("https://shop.example/emails", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ change }),
  });

function assertBackTo(response: Response, location: string) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), location);
}

function assertNothingPersonalLogged() {
  for (const line of logged) {
    assert.ok(!line.includes(EMAIL) && !line.includes(TOKEN), line);
  }
}

test("only our own words come in from the form and the address", () => {
  assert.equal(parseEmailChange("sign-up"), "sign-up");
  assert.equal(parseEmailChange("stop"), "stop");
  for (const other of [null, "", "SIGN-UP", "toString", {}]) {
    assert.equal(parseEmailChange(other), null);
  }
  assert.equal(emailProblem("failed"), "failed");
  assert.equal(emailProblem("staging"), "staging");
  for (const other of [null, "", "constructor", "<b>"]) assert.equal(emailProblem(other), null);
  // The change may have been made, and the button now on the page may be the opposite one.
  assert.match(emailProblemMessage("failed"), /Check below/);
  assert.match(emailProblemMessage("staging"), /staging/);
});

test("Shopify's marketing states, as a shopper would say them", () => {
  assert.equal(signUpState("SUBSCRIBED"), "signed-up");
  assert.equal(signUpState("PENDING"), "pending");
  assert.equal(signUpState("UNSUBSCRIBED"), "stopped");
  for (const state of ["NOT_SUBSCRIBED", "INVALID", "REDACTED", "NEW_ONE"]) {
    assert.equal(signUpState(state), "not-signed-up");
  }
});

test("the page: accounts off, signed out, signed in, and no address", async () => {
  assert.deepEqual(await loadEmailSignUp(page(), LIVE, null), {
    status: "unavailable",
    problem: null,
  });

  const out = account(() => customer("SUBSCRIBED"), null);
  assert.deepEqual(await loadEmailSignUp(page("?problem=failed"), LIVE, out.account), {
    status: "signed-out",
    problem: "failed",
  });
  assert.deepEqual(out.asked, [], "nothing is asked for a shopper who isn't signed in");

  // No "Sign in" on staging: a first sign-in would make a customer in the live shop.
  const onStaging = await loadEmailSignUp(page(), { APP_ENV: "staging" }, out.account);
  assert.equal(onStaging.status, "staging");

  const signedIn = account(() => customer("SUBSCRIBED"));
  assert.deepEqual(await loadEmailSignUp(page("?problem=<b>"), LIVE, signedIn.account), {
    status: "signed-up",
    email: EMAIL,
    problem: null,
  });
  assert.deepEqual(signedIn.asked, [{ operation: "EmailSignUp", accessToken: TOKEN }]);

  const { status } = await loadEmailSignUp(
    page(),
    LIVE,
    account(() => customer("NOT_SUBSCRIBED", null)).account,
  );
  assert.equal(status, "no-address");
});

test("the page says so when Shopify can't be asked", async () => {
  const failures = [
    () => ({ data: null, errors: [{ message: "Throttled" }] }),
    () => ({ data: { customer: null } }),
    () => {
      throw new TypeError(`fetch failed for ${EMAIL}`);
    },
  ];
  for (const failure of failures) {
    const result = await loadEmailSignUp(page(), LIVE, account(failure).account);
    assert.equal(result.status, "error");
  }
  assert.equal(logged.length, failures.length);
  assertNothingPersonalLogged();
});

test("each button asks Shopify for its own change, as the signed-in customer", async () => {
  const up = account(() => subscribed([]));
  assertBackTo(await changeEmailSignUp(press("sign-up"), LIVE, up.account), "/emails");
  assert.deepEqual(up.asked, [{ operation: "EmailSignUpStart", accessToken: TOKEN }]);

  const stop = account(() => ({ data: { customerEmailMarketingUnsubscribe: { userErrors: [] } } }));
  assertBackTo(await changeEmailSignUp(press("stop"), LIVE, stop.account), "/emails");
  assert.deepEqual(stop.asked, [{ operation: "EmailSignUpStop", accessToken: TOKEN }]);
  assert.deepEqual(logged, []);
});

test("signing up twice is not a failure", async () => {
  const { account: twice } = account(() => subscribed(["CUSTOMER_ALREADY_SUBSCRIBED"]));
  assertBackTo(await changeEmailSignUp(press("sign-up"), LIVE, twice), "/emails");
  assert.deepEqual(logged, []);
});

test("nothing is changed on staging, without a sign-in, or for a form that isn't ours", async () => {
  const signedIn = account(() => subscribed([]));
  assertBackTo(
    await changeEmailSignUp(press("sign-up"), { APP_ENV: " Staging " }, signedIn.account),
    "/emails?problem=staging",
  );
  assertBackTo(
    await changeEmailSignUp(press("delete"), LIVE, signedIn.account),
    "/emails?problem=failed",
  );
  const notAForm = new Request("https://shop.example/emails", { method: "POST", body: "{}" });
  assertBackTo(await changeEmailSignUp(notAForm, LIVE, signedIn.account), "/emails?problem=failed");
  assert.deepEqual(signedIn.asked, []);

  // Signed out meanwhile, or Shopify couldn't renew the sign-in: either way the press is answered.
  const noToken = account(() => subscribed([]), null);
  assertBackTo(
    await changeEmailSignUp(press("stop"), LIVE, noToken.account),
    "/emails?problem=failed",
  );
  assert.deepEqual(noToken.asked, []);
  assert.equal(logged.length, 1);

  assertBackTo(await changeEmailSignUp(press("sign-up"), LIVE, null), "/emails?problem=failed");
});

test("a change that didn't happen says so, and names nobody", async () => {
  const failures = [
    () => ({ data: null, errors: [{ message: "Access denied" }] }),
    () => ({ data: { customerEmailMarketingSubscribe: null } }),
    () => subscribed(["FAILED_TO_SUBSCRIBE"]),
    () => subscribed([null]),
    () => {
      throw new TypeError(`fetch failed for ${EMAIL}`);
    },
  ];
  for (const failure of failures) {
    const response = await changeEmailSignUp(press("sign-up"), LIVE, account(failure).account);
    assertBackTo(response, "/emails?problem=failed");
  }
  assert.equal(logged.length, failures.length);
  assertNothingPersonalLogged();
});
