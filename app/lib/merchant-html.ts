// Tidies merchant HTML from Shopify admin (product descriptions, page bodies) before it's
// rendered. Content lives in admin: Products › Description, and Online Store › Pages.

/**
 * Hosts the storefront's CSP lets images load from, besides this site and `data:` URLs.
 * `entry.server.tsx` uses Hydrogen's default policy: `img-src 'self' https://cdn.shopify.com data:`.
 */
const ALLOWED_IMAGE_HOSTS = new Set(["cdn.shopify.com"]);

/** Stands in for this site's origin when resolving a relative `src`. */
const SELF = "https://storefront.invalid";

/**
 * An `<img>` tag (group 1), and the `<br>` straight after it, if any. Quoted attribute values may
 * contain `>`. Supplier descriptions stack images with a `<br>` between each, so removing only
 * the images would leave a column of blank lines.
 */
const IMG_TAG_AND_BREAK = /(<img\b(?:[^>"']|"[^"]*"|'[^']*')*>)(?:\s*<br\b[^>]*>)?/gi;
const SRC_ATTR = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const TAG = /<[^>]*>/g;
const NBSP = /&nbsp;|&#160;|&#xa0;/gi;
const MEDIA_TAG = /<(?:img|picture|video|iframe|svg)\b/i;

function imageCanLoad(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src.trim(), SELF);
  } catch {
    return false;
  }
  if (url.origin === SELF || url.protocol === "data:") return true;
  return url.protocol === "https:" && ALLOWED_IMAGE_HOSTS.has(url.hostname.toLowerCase());
}

function hasVisibleContent(html: string): boolean {
  return MEDIA_TAG.test(html) || html.replace(TAG, "").replace(NBSP, " ").trim() !== "";
}

/**
 * `html` without the images the storefront's CSP would block, or `""` if nothing visible is left.
 *
 * Supplier imports (Shopify Collective, dropshipping apps) bring description images hosted on
 * the supplier's own CDN. The browser refuses to load them, so each showed as a broken-image
 * icon, with no alt text for screen readers. To show such an image, upload it to Shopify Files
 * and use that URL in the description (see the onboard-imported-products skill).
 *
 * An `<img>` with no `src` loads nothing, so it's left alone. An empty result lets the page hide
 * the section, rather than show an empty "Description".
 */
export function tidyMerchantHtml(html: string): string {
  const tidied = html.replace(IMG_TAG_AND_BREAK, (whole: string, tag: string) => {
    const match = SRC_ATTR.exec(tag);
    if (!match) return whole;
    const src = match[1] ?? match[2] ?? match[3] ?? "";
    return imageCanLoad(src) ? whole : "";
  });
  return hasVisibleContent(tidied) ? tidied : "";
}
