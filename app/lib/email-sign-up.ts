// The email sign-up page's rules and words that the browser needs too (routes/emails.tsx): what its
// form sends, what Shopify's marketing state means to a shopper, and what the page says when a
// change didn't work. The requests to Shopify are in lib/email-sign-up.server.ts.

/** Where the page is. Its form posts here, and Shopify's sign-in comes back here. */
export const EMAILS_PATH = "/emails";
/** The form field that says which button was pressed. */
export const EMAIL_CHANGE_FIELD = "change";
/** The query parameter that brings back what went wrong. */
export const EMAIL_PROBLEM_PARAM = "problem";

/** What a shopper can ask for. */
export type EmailChange = "sign-up" | "stop";

/** The form's value, or `null` for anything that isn't exactly one of ours. */
export function parseEmailChange(value: unknown): EmailChange | null {
  return value === "sign-up" || value === "stop" ? value : null;
}

/**
 * Whether a customer gets the emails. `stopped` is someone who no longer wants them, so a press of
 * "Stop the emails" comes back to a page that says so. `pending` means Shopify is waiting for the
 * address to be confirmed ("Marketing double opt-in" in admin, Settings › Notifications).
 */
export type SignUpState = "signed-up" | "pending" | "stopped" | "not-signed-up";

/** The state from Shopify's `EmailMarketingState`. Any state we don't know is "not signed up". */
export function signUpState(marketingState: string): SignUpState {
  switch (marketingState) {
    case "SUBSCRIBED":
      return "signed-up";
    case "PENDING":
      return "pending";
    case "UNSUBSCRIBED":
      return "stopped";
    default:
      return "not-signed-up";
  }
}

const PROBLEMS = {
  // Not "nothing has changed", nor only "try again": Shopify may have made the change though its
  // answer never came, and the button now under these words could be the opposite one.
  failed: "We can't be sure that worked. Check below before you try again.",
  staging: "Email sign-up is turned off on staging.",
} as const;

/** What went wrong with the last press of the page's button. */
export type EmailProblem = keyof typeof PROBLEMS;

/**
 * The problem named in the page's address, or `null` for anything that isn't one of the fixed
 * words: anyone can write the address, so this is the only way it reaches the page.
 */
export function emailProblem(value: string | null): EmailProblem | null {
  return value === "failed" || value === "staging" ? value : null;
}

/** What the page says about it. */
export function emailProblemMessage(problem: EmailProblem): string {
  return PROBLEMS[problem];
}
