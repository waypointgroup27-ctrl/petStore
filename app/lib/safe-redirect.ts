// Checks redirect targets that arrive in a request, such as a form's `redirectTo`, so a
// redirect can only land on this storefront. Nothing here is edited in Shopify admin.

/** Real targets are a path and a short query string, so anything longer is refused. */
export const MAX_REDIRECT_LENGTH = 2048;

// The URL parser drops tabs and newlines, so "/\t/evil.com" becomes "//evil.com", and
// browsers read "/\evil.com" as "//evil.com". The percent-encoded forms are refused too,
// in case anything between here and the browser decodes them.
const UNSAFE_CHARACTERS = /[\p{Cc}\\]|%(?:[01][\da-f]|7f|5c)/iu;

/**
 * Returns `value` as a path on the request's own origin (`pathname + search + hash`).
 * Returns `fallback` instead if `value` isn't a string starting with `/`, is longer than
 * `MAX_REDIRECT_LENGTH`, contains control characters or backslashes, or resolves to
 * another origin.
 */
export function safeRedirect(value: unknown, requestUrl: string, fallback: string): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.length > MAX_REDIRECT_LENGTH ||
    UNSAFE_CHARACTERS.test(value)
  ) {
    return fallback;
  }

  let origin: string;
  let target: URL;
  try {
    origin = new URL(requestUrl).origin;
    target = new URL(value, requestUrl);
  } catch {
    return fallback;
  }

  // "/.//evil.com" stays on this origin but resolves to the path "//evil.com", which a
  // browser reads as another host.
  if (target.origin !== origin || target.pathname.startsWith("//")) return fallback;
  return `${target.pathname}${target.search}${target.hash}`;
}
