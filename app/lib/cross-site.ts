// Spots requests sent by another site (cross-site request forgery), so actions can refuse
// them before changing anything. Nothing here is edited in Shopify admin.

/**
 * True when the browser says the request came from somewhere other than this origin:
 * `Sec-Fetch-Site` is set to anything but `same-origin` or `none` (typed into the address
 * bar), or `Origin` isn't the request's own origin (including `Origin: null`).
 *
 * A request with neither header passes, so very old browsers and non-browser clients keep
 * working. Every current browser sends at least one of them on a form post, with or
 * without JavaScript.
 */
export function isCrossSiteRequest(request: Request): boolean {
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite !== null && fetchSite !== "same-origin" && fetchSite !== "none") return true;

  const origin = request.headers.get("Origin");
  return origin !== null && origin !== new URL(request.url).origin;
}
