// Gives the <h2> headings in a page or policy body (Shopify admin › Online Store › Pages, and
// Settings › Policies) an id, and lists them, for the "On this page" contents.
//
// It runs on HTML that tidyMerchantHtml (lib/merchant-html.ts) has already tidied, and only
// touches plain <h2> tags. Anything it can't read with certainty (an element that changes how
// the browser parses what follows, a comment, an attribute with a quote or bracket in it, a
// heading that already has an id) means no contents at all, and the HTML comes back as it was.

/** One entry in the contents list. */
export type HeadingAnchor = { id: string; text: string };

/** An attribute value, quoted or not, with a "<" in it, where an "<h2>" would be text, not a tag. */
const BRACKET_IN_ATTRIBUTE = /=\s*(?:"[^"]*<|'[^']*<|[^\s"'>]*<)/;

/**
 * Elements inside which an <h2> might not be a heading, and comments, including the bogus ones
 * the browser makes of "<!x", "<?x" and "</ " (an <h2> inside them is comment text).
 */
const UNSAFE =
  /<[!?]|<\/(?![a-z])|<\/?(?:iframe|math|noembed|noframes|noscript|plaintext|script|style|svg|textarea|title|xmp|template)\b/i;

/** An <h2> with no attributes or only simple double-quoted ones, and its content up to </h2>. */
const HEADING = /<h2((?:\s+[a-z][a-z0-9-]*(?:="[^"<>]*")?)*)\s*>([\s\S]*?)<\/h2\s*>/gi;

const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

/** The heading's words: tags dropped, common character references decoded, spaces collapsed. */
function headingText(inner: string): string {
  return inner
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (match, ref: string) => {
      if (ref.startsWith("#")) {
        const hex = ref[1] === "x" || ref[1] === "X";
        const code = Number.parseInt(ref.slice(hex ? 2 : 1), hex ? 16 : 10);
        // Out of range (or a surrogate) is what the browser shows as U+FFFD; fromCodePoint throws.
        const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
        return String.fromCodePoint(valid ? code : 0xfffd);
      }
      return ENTITIES[ref.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function slug(text: string): string {
  const base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `section-${base || "part"}`;
}

/**
 * Adds an id to each <h2> and returns the headings in order. Returns the HTML unchanged and no
 * headings when it can't do that safely, or when fewer than `minimum` headings have words.
 */
export function addHeadingAnchors(
  html: string,
  minimum = 3,
): { html: string; headings: HeadingAnchor[] } {
  const unchanged = { html, headings: [] };
  if (UNSAFE.test(html) || BRACKET_IN_ATTRIBUTE.test(html)) return unchanged;

  // An <h2 after the last </h2> can never close, and scanning for its end from each such
  // opening takes time that grows with the square of the length, so give up before the scan.
  let lastClosing = -1;
  for (const closing of html.matchAll(/<\/h2\s*>/gi)) lastClosing = closing.index;
  if (/<h2[\s>/]/i.test(html.slice(lastClosing + 1))) return unchanged;

  // Every <h2 in the HTML must be one this can read, or the list would skip a heading.
  const openings = html.match(/<h2[\s>/]/gi)?.length ?? 0;
  const headings: HeadingAnchor[] = [];
  const used = new Set<string>();
  let matched = 0;
  let safe = true;

  const result = html.replace(HEADING, (whole, attributes: string, inner: string) => {
    matched += 1;
    if (/\sid=/i.test(attributes) || /<h2[\s>/]/i.test(inner)) {
      safe = false;
      return whole;
    }
    const text = headingText(inner);
    if (!text) return whole;
    let id = slug(text);
    for (let n = 2; used.has(id); n += 1) id = `${slug(text)}-${n}`;
    used.add(id);
    headings.push({ id, text });
    return `<h2 id="${id}"${attributes}>${inner}</h2>`;
  });

  if (!safe || matched !== openings || headings.length < minimum) return unchanged;
  return { html: result, headings };
}
