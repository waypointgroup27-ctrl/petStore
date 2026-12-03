// /robots.txt. Staging (APP_ENV=staging) turns every crawler away; see lib/staging.ts.
import { envContext, isStaging } from "~/lib/env";
import { STAGING_ROBOTS_TXT } from "~/lib/staging";

import type { Route } from "./+types/robots";

const ROBOTS_TXT = `User-agent: *
Disallow: /admin
Disallow: /cart
Disallow: /account
Disallow: /checkout
Disallow: /buy/
Disallow: /api/
Disallow: /__shopify
Disallow: /search
Disallow: /collections/*sort_by*
Disallow: /collections/*filter*&*filter*

# Google AdsBot ignores the "*" group and follows only groups that name it.
User-agent: adsbot-google
Disallow: /cart
Disallow: /account
Disallow: /checkout
Disallow: /search
`;

export function loader({ context }: Route.LoaderArgs) {
  const staging = isStaging(context.get(envContext));
  return new Response(staging ? STAGING_ROBOTS_TXT : ROBOTS_TXT, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": `public, max-age=${60 * 60 * 24}`,
    },
  });
}
