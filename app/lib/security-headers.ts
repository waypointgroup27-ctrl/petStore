// Security headers for every response the worker sends (`server.ts`). The content security policy
// is separate: it needs a nonce for each page, so `entry.server.tsx` sets it.

/** Browsers must use HTTPS for a year. No `includeSubDomains`: other subdomains aren't ours to set. */
const HSTS = "max-age=31536000";

const HEADERS: Readonly<Record<string, string>> = {
  // Never guess a file type: a response is only ever what its Content-Type says.
  "X-Content-Type-Options": "nosniff",
  // Other sites learn which site a visitor came from, not which page or search.
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // Features the shop doesn't use, so no script on the page can ask for them.
  "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
};

/**
 * The response with the security headers it doesn't already have. `isHttps` is whether the visitor
 * came over HTTPS: browsers ignore HSTS over HTTP, and a local dev server mustn't send it.
 *
 * The headers are copied into a new response because a response's headers can be immutable (a
 * redirect, or one from `fetch`).
 */
export function withSecurityHeaders(
  response: Response,
  { isHttps }: { isHttps: boolean },
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (isHttps && !headers.has("Strict-Transport-Security")) {
    headers.set("Strict-Transport-Security", HSTS);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
