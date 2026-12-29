// Footer newsletter sign-up. It posts straight to Postbox, the email platform
// (`lib/newsletter.ts`), with a plain `fetch` inside try/catch: a failure stays next to the form,
// the email stays in the box, and nothing is ever resent automatically, because consent must be a
// fresh action. Without JavaScript the form still posts natively, and Postbox answers with a page
// of its own.
// With JavaScript the form checks the address itself (`noValidate`) and shows the error in words
// under the field, where it stays, rather than in the browser's bubble.
// The copy lives in `lib/newsletter.ts`; nothing here is edited in Shopify admin.
import { useId, useRef, useState, type FormEvent } from "react";

import { markRepeat } from "~/lib/live-announcer";
import {
  NEWSLETTER_EMAIL_FIELD,
  NEWSLETTER_ENDPOINT,
  NEWSLETTER_HONEYPOT_FIELDS,
  NEWSLETTER_INPUT_ID,
  NEWSLETTER_MESSAGES,
  NEWSLETTER_TIMEOUT_MS,
  newsletterAddressError,
  newsletterFailure,
  newsletterFetchFailureMessage,
  newsletterFieldError,
  newsletterRequestBody,
  readNewsletterAnswer,
  type NewsletterOutcome,
} from "~/lib/newsletter";
import { useIsStaging } from "~/lib/staging";

const [WEBSITE_FIELD, COMPANY_FIELD] = NEWSLETTER_HONEYPOT_FIELDS;

export function NewsletterForm() {
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<NewsletterOutcome | null>(null);
  // Counts submits. A repeat of the same message differs by a no-break space, so the live
  // region still changes and screen readers say it again.
  const [submits, setSubmits] = useState(0);
  // State updates land after a render, so a ref blocks a second submit straight away.
  const inFlight = useRef(false);
  const honeypotId = useId();
  const errorId = useId();
  const statusId = useId();
  // Staging must never put anyone on the real list.
  const staging = useIsStaging();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The button stays focusable while pending (aria-disabled, not disabled), so guard here.
    if (inFlight.current) return;
    setSubmits((count) => count + 1);
    const field = event.currentTarget.elements.namedItem(NEWSLETTER_EMAIL_FIELD);
    const fieldError =
      field instanceof HTMLInputElement ? newsletterFieldError(field.validity) : null;
    if (fieldError) {
      setOutcome(newsletterAddressError(fieldError));
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    if (staging) {
      setOutcome(newsletterFailure(NEWSLETTER_MESSAGES.staging));
      return;
    }
    inFlight.current = true;
    const body = newsletterRequestBody(new FormData(event.currentTarget));
    setPending(true);
    setOutcome(null);

    try {
      const response = await fetch(NEWSLETTER_ENDPOINT, {
        method: "POST",
        body,
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        // Older Safari has no AbortSignal.timeout; it then waits for the browser's own timeout.
        signal:
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(NEWSLETTER_TIMEOUT_MS)
            : undefined,
      });
      // The status alone decides most answers, so a body that isn't JSON is no failure.
      setOutcome(readNewsletterAnswer(response.status, await response.json().catch(() => null)));
    } catch (error) {
      setOutcome(newsletterFailure(newsletterFetchFailureMessage(error, navigator.onLine)));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const message = outcome ? markRepeat(outcome.message, submits % 2 === 1) : "";

  return (
    <form
      // Outside a <dialog>, "dialog" submits nothing, so staging is safe without JavaScript too.
      method={staging ? "dialog" : "post"}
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
          aria-describedby={outcome?.invalidEmail ? errorId : undefined}
          aria-invalid={outcome?.invalidEmail || undefined}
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
      {/* Honeypots: off-screen, out of the tab order and hidden from assistive tech (inert, so
          nothing inside can take focus under aria-hidden). Bots that fill every field fill them. */}
      <div
        aria-hidden="true"
        inert
        className="absolute top-0 -left-[625rem] size-px overflow-hidden"
      >
        <label htmlFor={honeypotId}>Leave this field empty</label>
        <input
          id={honeypotId}
          type="text"
          name={WEBSITE_FIELD}
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
        <input
          name={COMPANY_FIELD}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          style={{ position: "absolute", left: "-9999px" }}
        />
      </div>
      <div className="mt-3 min-h-5 text-sm">
        <p id={errorId} role="alert" className="text-on-inverse">
          {outcome && !outcome.ok ? message : ""}
        </p>
        <p id={statusId} role="status" className="text-on-inverse/85">
          {outcome?.ok ? message : ""}
        </p>
      </div>
    </form>
  );
}
