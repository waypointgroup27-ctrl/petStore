// Newsletter sign-up endpoint for the footer form (`components/NewsletterForm.tsx`). The logic,
// including the abuse checks and the double opt-in consent rules, lives in
// `lib/newsletter.server.ts` so it can be tested; this file only adapts it to React Router.
// Configuration: env PRIVATE_ADMIN_API_TOKEN and APP_ENV (see `lib/env.ts`).
import { data, redirect } from "react-router";

import { envContext } from "~/lib/env";
import type { NewsletterResult } from "~/lib/newsletter";
import {
  NEWSLETTER_RATE_WINDOW_MS,
  handleNewsletterSignup,
  newsletterReturnPath,
  wantsPage,
} from "~/lib/newsletter.server";

import type { Route } from "./+types/api.newsletter";

export type { NewsletterResult };

/**
 * Answers the form's `fetch` with a JSON `NewsletterResult` and a matching HTTP status. A form
 * posted without JavaScript would show that JSON as the page, so it gets a 303 back to the page
 * it came from instead, which shows the outcome in the footer form.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const { outcome, status, result } = await handleNewsletterSignup(
    request,
    context.get(envContext),
  );
  if (wantsPage(request)) return redirect(newsletterReturnPath(request, outcome), 303);
  // A refused attempt counts nothing, so the window is the longest the client must wait.
  const headers: HeadersInit =
    status === 429 ? { "Retry-After": String(NEWSLETTER_RATE_WINDOW_MS / 1000) } : {};
  return data<NewsletterResult>(result, { status, headers });
}
