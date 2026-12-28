// /robots.txt. Staging (APP_ENV=staging) turns every crawler away; see lib/staging.ts.
//
// Search, cart and account pages are kept out of search engines here, not with a `noindex` tag.
// A crawler that obeys these rules never opens the page, so it would never read the tag. Dropping
// the rules so that it could would open every search term and filter to crawling. What this can't
// stop is the bare address of a blocked page showing up when another site links to it.
//
// Collection pages with one filter, `?after=` pages and product variants stay crawlable, so their
// canonical link (lib/seo.ts) can be read and points to the clean page.
import { envContext, isStaging } from "~/lib/env";
import { STAGING_ROBOTS_TXT } from "~/lib/staging";

import type { Route } from "./+types/robots";

const RULES = `User-agent: *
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

export function loader({ context, request }: Route.LoaderArgs) {
  const staging = isStaging(context.get(envContext));
  // The address must be a full URL.
  const robotsTxt = `${RULES}\nSitemap: ${new URL(request.url).origin}/sitemap.xml\n`;
  return new Response(staging ? STAGING_ROBOTS_TXT : robotsTxt, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": `public, max-age=${60 * 60 * 24}`,
    },
  });
}
