// Newsletter sign-up rules for the footer form (`components/NewsletterForm.tsx`): where it posts,
// what it sends, how it reads the answer, and the copy. Sign-ups go straight from the browser to
// Postbox (postbox.help), the email platform, which keeps the list, sends the welcome email and
// handles unsubscribing. It isn't relayed through our server because Postbox records the
// sender's IP as proof of consent, and a relay would record the server's. Pure, so it runs in
// `node:test`. Nothing here is edited in Shopify admin.

/**
 * Postbox's sign-up address for this shop. The key in it is a public ingestion key, made to be
 * seen in the page: it can add an address to the list or send the shop a message, and nothing
 * else. `entry.server.tsx` lets the page's Content-Security-Policy reach exactly this URL.
 *
 * It is the key of Postbox's "Skye & Yogi" workspace. Every shop has its own, because the
 * workspace's name is the one on the welcome email: never copy a key from another shop.
 */
export const NEWSLETTER_ENDPOINT =
  "https://postbox.help/api/subscribe/cli_69a91b42ea51be4294d3ea8e53e5e98c";
export const NEWSLETTER_EMAIL_FIELD = "email";
/**
 * Honeypot inputs: hidden from people and assistive tech, but naive bots fill every field.
 * Postbox discards a sign-up with either one filled in, so the names are fixed and both must be
 * sent.
 */
export const NEWSLETTER_HONEYPOT_FIELDS = ["website", "company"] as const;
/** How long the form waits for Postbox before telling the shopper to try again. */
export const NEWSLETTER_TIMEOUT_MS = 15_000;
/** The email input's `id`. Fixed, so it must stay the only newsletter form on a page. */
export const NEWSLETTER_INPUT_ID = "newsletter-email";

/** Every message the sign-up can show. */
export const NEWSLETTER_MESSAGES = {
  subscribed: "You're subscribed. Thank you for joining us.",
  confirmationSent: "Thank you. We've emailed you a link to confirm your subscription.",
  invalidEmail: "Please enter a valid email address.",
  missingEmail: "Please enter your email address.",
  rateLimited: "Too many sign-up attempts. Please wait a minute and try again.",
  staging: "Sign-up is turned off on staging.",
  unavailable: "Sign-up isn't available just yet. Please check back soon.",
  failed: "Something went wrong. Please try again in a moment.",
  offline:
    "You're offline. Your email is still here: press Subscribe again when you're back online.",
  timeout: "That took too long. Please press Subscribe to try again.",
  network: "We couldn't sign you up just now. Please press Subscribe to try again.",
} as const;

/** What the form shows after a submit. `invalidEmail` marks an error about the address itself. */
export type NewsletterOutcome = { ok: boolean; message: string; invalidEmail: boolean };

/** A failure that isn't about the address, such as a lost connection. */
export function newsletterFailure(message: string): NewsletterOutcome {
  return { ok: false, message, invalidEmail: false };
}

/** An error about the address, which the shopper can correct in the field. */
export function newsletterAddressError(message: string): NewsletterOutcome {
  return { ok: false, message, invalidEmail: true };
}

/** The JSON body Postbox expects: the address, and the honeypots so it can spot a bot. */
export function newsletterRequestBody(form: FormData): string {
  const fields = [NEWSLETTER_EMAIL_FIELD, ...NEWSLETTER_HONEYPOT_FIELDS];
  return JSON.stringify(Object.fromEntries(fields.map((name) => [name, form.get(name) ?? ""])));
}

/**
 * What to show for Postbox's answer. Any 2xx is a success. Postbox subscribes people at once, but
 * the list can be set to ask for a confirmation first, and then `subscribed` is `false`: only
 * then does the message mention a link. Postbox answers the same whether the address is new,
 * already on the list or unsubscribed, so the form can't be used to find out who is on it.
 *
 * `body` is the parsed JSON, or anything at all if it couldn't be read.
 */
export function readNewsletterAnswer(status: number, body: unknown): NewsletterOutcome {
  if (status >= 200 && status < 300) {
    const awaitsConfirmation =
      typeof body === "object" &&
      body !== null &&
      "subscribed" in body &&
      body.subscribed === false;
    return {
      ok: true,
      message: awaitsConfirmation
        ? NEWSLETTER_MESSAGES.confirmationSent
        : NEWSLETTER_MESSAGES.subscribed,
      invalidEmail: false,
    };
  }
  switch (status) {
    case 400:
      return newsletterAddressError(NEWSLETTER_MESSAGES.invalidEmail);
    case 429:
      return newsletterFailure(NEWSLETTER_MESSAGES.rateLimited);
    case 503:
      return newsletterFailure(NEWSLETTER_MESSAGES.unavailable);
    default:
      return newsletterFailure(NEWSLETTER_MESSAGES.failed);
  }
}

/**
 * The email field's error before anything is sent, from the input's `validity`, or `null` when
 * it's fine. The form turns off the browser's own check (`noValidate`) and shows this instead:
 * Chrome's bubble disappears after a few seconds, and after a failed submit NVDA read its
 * message again on every keystroke. Without JavaScript Postbox checks the address.
 */
export function newsletterFieldError(validity: {
  valid: boolean;
  valueMissing: boolean;
}): string | null {
  if (validity.valid) return null;
  return validity.valueMissing
    ? NEWSLETTER_MESSAGES.missingEmail
    : NEWSLETTER_MESSAGES.invalidEmail;
}

/**
 * What to show instead of sending the sign-up, or `null` when it may go to Postbox. Staging shares
 * the real list, so it never sends one.
 */
export function newsletterRefusal(
  validity: { valid: boolean; valueMissing: boolean },
  staging: boolean,
): NewsletterOutcome | null {
  const fieldError = newsletterFieldError(validity);
  if (fieldError) return newsletterAddressError(fieldError);
  return staging ? newsletterFailure(NEWSLETTER_MESSAGES.staging) : null;
}

/**
 * The message for a `fetch` that failed before Postbox could answer. `online` is
 * `navigator.onLine`: `false` is reliable, `true` doesn't prove a connection, so a `TypeError`
 * while "online" is a network failure, not "offline".
 */
export function newsletterFetchFailureMessage(error: unknown, online: boolean): string {
  if (!online) return NEWSLETTER_MESSAGES.offline;
  if (typeof error === "object" && error !== null && "name" in error) {
    if (error.name === "TimeoutError") return NEWSLETTER_MESSAGES.timeout;
    if (error.name === "TypeError") return NEWSLETTER_MESSAGES.network;
  }
  return NEWSLETTER_MESSAGES.failed;
}
