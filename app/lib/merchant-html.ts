// Tidies merchant HTML from Shopify admin (product descriptions, page and policy bodies) before
// it's rendered. Content lives in admin: Products › Description, Online Store › Pages, and
// Settings › Policies.

/**
 * Hosts the storefront's CSP lets images load from, besides this site and `data:` URLs.
 * `entry.server.tsx` uses Hydrogen's default policy: `img-src 'self' https://cdn.shopify.com data:`.
 */
const ALLOWED_IMAGE_HOSTS = new Set(["cdn.shopify.com"]);

/** Stands in for this site's origin when resolving a relative URL. */
const SELF = "https://storefront.invalid";

/**
 * What follows a tag's name, up to its closing `>`. As in the browser, a quote only opens a value
 * straight after `=`: `alt=Bob's` is one unquoted value, and a quoted value may contain `>`.
 */
const TAG_BODY = String.raw`(?:[^>=]|=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))*`;

/**
 * An `<img>` tag (group 1, its attributes in group 2) and the `<br>` straight after it, if any.
 * Supplier descriptions stack images with a `<br>` between each, so removing only the images
 * would leave a column of blank lines.
 */
const IMG_TAG_AND_BREAK = new RegExp(
  String.raw`(<img\b(${TAG_BODY})>)(?:\s*<br\b${TAG_BODY}>)?`,
  "gi",
);

/** An `<a>` with only whitespace inside (attributes in group 1). */
const EMPTY_LINK = new RegExp(String.raw`<a\b(${TAG_BODY})>\s*</a\s*>`, "gi");

/** One attribute: its name (1), and its value double-quoted (2), single-quoted (3) or bare (4). */
const ATTRIBUTE = /([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g;

const TAG = /<[^>]*>/g;
const NBSP = /&nbsp;|&#160;|&#xa0;/gi;
const MEDIA_TAG = /<(?:img|picture|video|iframe|svg)\b/i;

/** A tag's attributes by lower-case name. As in the browser, the first of a repeat wins. */
function attributesOf(tagBody: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, name, double, single, bare] of tagBody.matchAll(ATTRIBUTE)) {
    if (!name) continue;
    const key = name.toLowerCase();
    if (!attributes.has(key)) attributes.set(key, double ?? single ?? bare ?? "");
  }
  return attributes;
}

function urlCanLoad(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim(), SELF);
  } catch {
    return false;
  }
  if (url.origin === SELF || url.protocol === "data:") return true;
  return url.protocol === "https:" && ALLOWED_IMAGE_HOSTS.has(url.hostname.toLowerCase());
}

/** Whether the browser may load every image the tag points at: its `src` and each `srcset` URL. */
function imageCanLoad(attributes: Map<string, string>): boolean {
  const src = attributes.get("src");
  if (src !== undefined && !urlCanLoad(src)) return false;
  const candidates = (attributes.get("srcset") ?? "")
    .split(",")
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean);
  return candidates.every(urlCanLoad);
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
 * - A removed tag becomes a space, never nothing, so the text around it can't join into new
 *   markup (`<scr<img …>ipt>` must not become `<script>`).
 * - A link left with nothing inside goes too: it would be a focusable link with no name.
 * - An empty result lets the page hide the section, rather than show an empty "Description".
 */
export function tidyMerchantHtml(html: string): string {
  let removed = false;
  let tidied = html.replace(
    IMG_TAG_AND_BREAK,
    (whole: string, _tag: string, attributes: string) => {
      if (imageCanLoad(attributesOf(attributes))) return whole;
      removed = true;
      return " ";
    },
  );
  // Only when an image went, so HTML with nothing removed is returned as written. An empty link
  // elsewhere in the same HTML goes too: it has no name either.
  if (removed) {
    tidied = tidied.replace(EMPTY_LINK, (whole: string, attributes: string) =>
      attributesOf(attributes).has("href") ? " " : whole,
    );
  }
  return hasVisibleContent(tidied) ? tidied : "";
}
