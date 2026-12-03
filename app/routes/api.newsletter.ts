// Newsletter sign-up endpoint for the footer form (`components/NewsletterForm.tsx`). The logic,
// including the abuse checks and the double opt-in consent rules, lives in
// `lib/newsletter.server.ts` so it can be tested; this file only adapts it to React Router.
// Configuration: env PRIVATE_ADMIN_API_TOKEN and APP_ENV (see `lib/env.ts`).
import { data } from "react-router";

import { envContext } from "~/lib/env";
import type { NewsletterResult } from "~/lib/newsletter";
import { handleNewsletterSignup } from "~/lib/newsletter.server";

import type { Route } from "./+types/api.newsletter";

export type { NewsletterResult };

/** Answers every sign-up with a JSON `NewsletterResult` and a matching HTTP status. */
export async function action({ request, context }: Route.ActionArgs) {
  const { status, result } = await handleNewsletterSignup(request, context.get(envContext));
  return data<NewsletterResult>(result, { status });
}
