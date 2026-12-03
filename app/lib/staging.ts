// What the staging deployment (APP_ENV=staging, see `isStaging` in lib/env.ts) changes so
// search engines never index it. Staging reads the production store
// (docs/resilience-and-staging.md §2), so a crawled staging page would compete with the
// live shop in search results.

/** robots.txt on staging: every crawler is turned away from every path. */
export const STAGING_ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

/** Sent on every staging response, so pages reached through a link still stay out of search. */
export const STAGING_ROBOTS_TAG = "noindex, nofollow";

/**
 * Returns the response with staging's `X-Robots-Tag` header. The headers are copied into a
 * new response because a response's headers can be immutable (for example, one from `fetch`).
 */
export function markNotIndexable(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", STAGING_ROBOTS_TAG);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
