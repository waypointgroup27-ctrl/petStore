// Footer newsletter sign-up. It posts with a plain `fetch` inside try/catch, not a React Router
// fetcher: a fetcher sends a network failure to the root error boundary, which replaces the whole
// site and loses the typed email (docs/resilience-and-staging.md, row 9). Here a failure stays
// next to the form, the email stays in the box, and nothing is ever resent automatically,
// because consent must be a fresh action. Without JavaScript the form still posts natively, and
// the action sends the shopper back to the same page with the outcome in `?newsletter=`, which
// this form shows (rendered on the server, so that needs no JavaScript either).
// With JavaScript the form checks the address itself (`noValidate`) and shows the error in words
// under the field, where it stays, rather than in the browser's bubble.
// The copy lives in `lib/newsletter.ts`; nothing here is edited in Shopify admin.
import { useId, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";

import {
  NEWSLETTER_EMAIL_FIELD,
  NEWSLETTER_ENDPOINT,
  NEWSLETTER_HONEYPOT_FIELD,
  NEWSLETTER_INPUT_ID,
  NEWSLETTER_OUTCOME_PARAM,
  NEWSLETTER_TIMEOUT_MS,
  classifyNewsletterFailure,
  newsletterFailureMessage,
  newsletterFieldError,
  newsletterResult,
  parseNewsletterOutcome,
  parseNewsletterResult,
} from "~/lib/newsletter";
import type { NewsletterResult } from "~/routes/api.newsletter";

type Outcome = NewsletterResult & { invalidEmail: boolean };

export function NewsletterForm() {
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Counts submits. A repeat of the same message differs by a no-break space, so the live
  // region still changes and screen readers say it again.
  const [submits, setSubmits] = useState(0);
  // State updates land after a render, so a ref blocks a second submit straight away.
  const inFlight = useRef(false);
  const honeypotId = useId();
  const errorId = useId();
  const statusId = useId();
  // A sign-up posted without JavaScript comes back as `?newsletter=<outcome>`. Only a known
  // outcome shows anything, and the next navigation drops the parameter, so the message goes too.
  // A submit from this form replaces it.
  const [searchParams] = useSearchParams();
  const returned = parseNewsletterOutcome(searchParams.get(NEWSLETTER_OUTCOME_PARAM));
  const shown: Outcome | null =
    outcome ??
    (returned && !pending
      ? { ...newsletterResult(returned), invalidEmail: returned === "invalidEmail" }
      : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The button stays focusable while pending (aria-disabled, not disabled), so guard here.
    if (inFlight.current) return;
    setSubmits((count) => count + 1);
    const field = event.currentTarget.elements.namedItem(NEWSLETTER_EMAIL_FIELD);
    const fieldError =
      field instanceof HTMLInputElement ? newsletterFieldError(field.validity) : null;
    if (fieldError) {
      setOutcome({ ok: false, message: fieldError, invalidEmail: true });
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    inFlight.current = true;
    const body = new FormData(event.currentTarget);
    setPending(true);
    setOutcome(null);

    try {
      const response = await fetch(NEWSLETTER_ENDPOINT, {
        method: "POST",
        body,
        headers: { Accept: "application/json" },
        // Older Safari has no AbortSignal.timeout; it then waits for the browser's own timeout.
        signal:
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(NEWSLETTER_TIMEOUT_MS)
            : undefined,
      });
      // A worker crash answers with plain text, which isn't a result.
      const result = parseNewsletterResult(await response.json().catch(() => null));
      setOutcome(
        result
          ? { ...result, invalidEmail: response.status === 400 }
          : { ok: false, message: newsletterFailureMessage("server"), invalidEmail: false },
      );
    } catch (error) {
      const failure = classifyNewsletterFailure(error, navigator.onLine);
      setOutcome({ ok: false, message: newsletterFailureMessage(failure), invalidEmail: false });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const repeat = submits % 2 === 1 ? "\u00a0" : ""; // a no-break space
  // The field's description is its own error. Other results are spoken by the live regions, and
  // also tying them to the field made NVDA read each one twice. A result that came back without
  // JavaScript has nothing spoken it, so then both regions describe the field, which
  // `#newsletter-email` focuses.
  const describedBy = shown?.invalidEmail
    ? errorId
    : !outcome && returned
      ? `${errorId} ${statusId}`
      : undefined;

  return (
    <form
      method="post"
      action={NEWSLETTER_ENDPOINT}
      onSubmit={handleSubmit}
      noValidate
      className="relative w-full"
    >
      <label
        htmlFor={NEWSLETTER_INPUT_ID}
        className="text-on-inverse mb-2 block text-sm font-medium"
      >
        Email address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={NEWSLETTER_INPUT_ID}
          type="email"
          name={NEWSLETTER_EMAIL_FIELD}
          required
          autoComplete="email"
          aria-describedby={describedBy}
          aria-invalid={shown?.invalidEmail || undefined}
          className="border-on-inverse/60 text-on-inverse focus-visible:outline-on-inverse h-12 scroll-mt-10 sm:flex-1 !rounded-[2px] !border !bg-transparent px-4 !text-base"
        />
        <button
          type="submit"
          aria-disabled={pending || undefined}
          className="bg-surface text-on-surface hover:bg-surface-secondary focus-visible:outline-on-inverse h-12 shrink-0 cursor-pointer rounded-[2px] px-6 text-[0.9375rem] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-progress motion-safe:transition-[color,background-color]"
        >
          {pending ? "Subscribing…" : "Subscribe"}
        </button>
      </div>
      {/* Honeypot: off-screen, out of the tab order and hidden from assistive tech (inert, so
          nothing inside can take focus under aria-hidden). Bots that fill every field fill it. */}
      <div
        aria-hidden="true"
        inert
        className="absolute top-0 -left-[9999px] size-px overflow-hidden"
      >
        <label htmlFor={honeypotId}>Leave this field empty</label>
        <input
          id={honeypotId}
          type="text"
          name={NEWSLETTER_HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      <div className="mt-3 min-h-5 text-sm">
        <p id={errorId} role="alert" className="text-on-inverse">
          {shown && !shown.ok ? shown.message + repeat : ""}
        </p>
        <p id={statusId} role="status" className="text-on-inverse/85">
          {shown?.ok ? shown.message + repeat : ""}
        </p>
      </div>
    </form>
  );
}
