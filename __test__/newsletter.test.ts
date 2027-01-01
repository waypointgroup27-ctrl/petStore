// Tests for `lib/newsletter.ts`: what the footer form sends to Postbox and how it reads the
// answer. Nothing here calls Postbox. Fixtures use reserved example domains only
// (ENGINEERING.md §8).
import assert from "node:assert/strict";
import test, { describe } from "node:test";

import {
  NEWSLETTER_ENDPOINT,
  NEWSLETTER_MESSAGES,
  newsletterFetchFailureMessage,
  newsletterFieldError,
  newsletterRefusal,
  newsletterRequestBody,
  readNewsletterAnswer,
} from "../app/lib/newsletter.ts";

const EMAIL = "shopper@example.com";

test("the endpoint is one https URL, so the Content-Security-Policy can allow exactly it", () => {
  const url = new URL(NEWSLETTER_ENDPOINT);
  assert.equal(url.protocol, "https:");
  assert.equal(url.host, "postbox.help");
  assert.match(url.pathname, /^\/api\/subscribe\/cli_[0-9a-f]+$/);
  assert.equal(url.href, NEWSLETTER_ENDPOINT);
});

test("sign-ups don't go to Waypoint Group's own list, which the form used until January 2027", () => {
  assert.doesNotMatch(NEWSLETTER_ENDPOINT, /cli_afda6d719e632daae435c580e5f4f6bc/);
});

describe("newsletterRequestBody", () => {
  function sent(fields: Record<string, string>): unknown {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return JSON.parse(newsletterRequestBody(form));
  }

  test("sends the address and both empty honeypots", () => {
    assert.deepEqual(sent({ email: EMAIL, website: "", company: "" }), {
      email: EMAIL,
      website: "",
      company: "",
    });
  });

  test("passes on what a bot typed into a honeypot, so Postbox can discard it", () => {
    assert.deepEqual(sent({ email: EMAIL, website: "https://spam.example", company: "Spam" }), {
      email: EMAIL,
      website: "https://spam.example",
      company: "Spam",
    });
  });

  test("sends nothing else, and an empty string for a missing field", () => {
    assert.deepEqual(sent({ email: EMAIL, extra: "x" }), {
      email: EMAIL,
      website: "",
      company: "",
    });
  });
});

describe("readNewsletterAnswer", () => {
  const SUBSCRIBED = { ok: true, message: NEWSLETTER_MESSAGES.subscribed, invalidEmail: false };

  test("a sign-up says it's complete, and never sends anyone to their inbox", () => {
    assert.deepEqual(readNewsletterAnswer(202, { ok: true, subscribed: true }), SUBSCRIBED);
    assert.match(NEWSLETTER_MESSAGES.subscribed, /you're subscribed/i);
    assert.doesNotMatch(NEWSLETTER_MESSAGES.subscribed, /confirm|check|inbox|link|almost/i);
  });

  test("any 2xx is a success, even with a body it can't read", () => {
    for (const [status, body] of [
      [200, { ok: true, subscribed: true }],
      [201, { ok: true }],
      [202, null],
      [204, null],
      [202, "Accepted"],
      [202, { subscribed: "false" }],
    ] as const) {
      assert.deepEqual(readNewsletterAnswer(status, body), SUBSCRIBED, JSON.stringify(body));
    }
  });

  test("only `subscribed: false` mentions a confirmation link", () => {
    assert.deepEqual(readNewsletterAnswer(202, { ok: true, subscribed: false }), {
      ok: true,
      message: NEWSLETTER_MESSAGES.confirmationSent,
      invalidEmail: false,
    });
  });

  test("400 is an error about the address, in our words rather than Postbox's", () => {
    assert.deepEqual(readNewsletterAnswer(400, { ok: false, error: "<b>Nope</b>" }), {
      ok: false,
      message: NEWSLETTER_MESSAGES.invalidEmail,
      invalidEmail: true,
    });
  });

  test("other failures aren't about the address, whatever the body says", () => {
    const cases: Array<[number, string]> = [
      [429, NEWSLETTER_MESSAGES.rateLimited],
      [503, NEWSLETTER_MESSAGES.unavailable],
      [500, NEWSLETTER_MESSAGES.failed],
      [502, NEWSLETTER_MESSAGES.failed],
      [404, NEWSLETTER_MESSAGES.failed],
      [302, NEWSLETTER_MESSAGES.failed],
    ];
    for (const [status, message] of cases) {
      for (const body of [null, { ok: true, subscribed: true }]) {
        assert.deepEqual(
          readNewsletterAnswer(status, body),
          { ok: false, message, invalidEmail: false },
          String(status),
        );
      }
    }
  });
});

describe("newsletterFetchFailureMessage", () => {
  test("offline wins, whatever the error", () => {
    assert.equal(
      newsletterFetchFailureMessage(new TypeError("Failed to fetch"), false),
      NEWSLETTER_MESSAGES.offline,
    );
  });

  test("a timeout, a network failure and anything else", () => {
    const cases: Array<[unknown, string]> = [
      [new DOMException("x", "TimeoutError"), NEWSLETTER_MESSAGES.timeout],
      [new TypeError("Load failed"), NEWSLETTER_MESSAGES.network],
      [new SyntaxError("Bad JSON"), NEWSLETTER_MESSAGES.failed],
      ["boom", NEWSLETTER_MESSAGES.failed],
      [null, NEWSLETTER_MESSAGES.failed],
    ];
    for (const [error, message] of cases) {
      assert.equal(newsletterFetchFailureMessage(error, true), message, String(error));
    }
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

describe("newsletterRefusal", () => {
  const VALID = { valid: true, valueMissing: false };

  test("a valid address may be sent, except from staging", () => {
    assert.equal(newsletterRefusal(VALID, false), null);
    assert.deepEqual(newsletterRefusal(VALID, true), {
      ok: false,
      message: NEWSLETTER_MESSAGES.staging,
      invalidEmail: false,
    });
  });

  test("a missing or malformed address is refused everywhere, as an error about the address", () => {
    for (const staging of [true, false]) {
      for (const [valueMissing, message] of [
        [true, NEWSLETTER_MESSAGES.missingEmail],
        [false, NEWSLETTER_MESSAGES.invalidEmail],
      ] as const) {
        assert.deepEqual(newsletterRefusal({ valid: false, valueMissing }, staging), {
          ok: false,
          message,
          invalidEmail: true,
        });
      }
    }
  });
});
