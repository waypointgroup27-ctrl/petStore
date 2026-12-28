// Tidies merchant HTML from Shopify admin (product descriptions, page and policy bodies) before
// it's rendered. Content lives in admin: Products › Description, Online Store › Pages, and
// Settings › Policies.
//
// One pass over the string, reading tags the way the browser's HTML tokenizer does: linear time,
// and the only edit is replacing a whole tag with a space. A regular expression can't follow the
// tokenizer's quoting rules, and one that tried backtracked for seconds on ordinary links.
//
// HTML that contains any element which changes how the browser reads what follows (<script>,
// <style>, <svg>…) is returned untouched. Following the browser through those is where every
// hard case lives, and supplier descriptions don't need them. Without them the browser only
// ever reads tags, comments and text, and this file follows those exactly.

/**
 * Hosts the storefront's CSP lets images load from, besides this site and `data:` URLs.
 * `entry.server.tsx` uses Hydrogen's default policy: `img-src 'self' https://cdn.shopify.com data:`.
 */
const ALLOWED_IMAGE_HOSTS = new Set(["cdn.shopify.com"]);

/** Stands in for this site's origin when resolving a relative URL. */
const SELF = "https://storefront.invalid";

/**
 * Elements that switch the browser's tokenizer out of reading tags and text: raw text (script,
 * style…), RCDATA (textarea, title), plaintext, and SVG and MathML, which can read CDATA and turn
 * an <img> or <br> into a way back to HTML. Any of these, anywhere, and the HTML stays as written.
 */
const PARSER_SWITCHING_ELEMENTS = [
  "iframe",
  "math",
  "noembed",
  "noframes",
  "noscript",
  "plaintext",
  "script",
  "style",
  "svg",
  "textarea",
  "title",
  "xmp",
];

/** Elements that show something without any text inside them. */
const VISIBLE_ELEMENTS = new Set([
  "audio",
  "button",
  "canvas",
  "embed",
  "image",
  "img",
  "input",
  "object",
  "picture",
  "select",
  "video",
]);

/** Attributes that give a link an accessible name without any content. */
const NAMING_ATTRIBUTES = ["aria-label", "aria-labelledby", "title"];

const NO_BREAK_SPACE = String.fromCodePoint(0xa0);
const REPLACEMENT_CHARACTER = String.fromCodePoint(0xfffd);

/** The character references that can disguise a URL or pad out empty text. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  colon: ":",
  gt: ">",
  lt: "<",
  nbsp: NO_BREAK_SPACE,
  NewLine: "\n",
  period: ".",
  quot: '"',
  sol: "/",
  Tab: "\t",
};

const CHARACTER_REFERENCE = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{1,8}));?/g;

type Tag = {
  /** Index of the tag's `<`. */
  start: number;
  /** Index just past its `>`. */
  end: number;
  /** Lower-case. */
  name: string;
  closing: boolean;
  /** Lower-case name to value, entities decoded. As in the browser, the first of a repeat wins. */
  attributes: Map<string, string>;
};

function isSpace(char: string | undefined): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\f" || char === "\r";
}

function isLetter(char: string | undefined): boolean {
  return char !== undefined && ((char >= "a" && char <= "z") || (char >= "A" && char <= "Z"));
}

/** Lower-cases A–Z only, as the tokenizer does. Unlike `toLowerCase`, it never changes length. */
function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (char) => char.toLowerCase());
}

/** Decodes numeric references and the names in `NAMED_ENTITIES`. Other names stay as written. */
export function decodeEntities(value: string): string {
  return value.replace(
    CHARACTER_REFERENCE,
    (whole: string, decimal?: string, hex?: string, name?: string) => {
      if (decimal === undefined && hex === undefined) {
        return (name !== undefined && NAMED_ENTITIES[name]) || whole;
      }
      const code = decimal !== undefined ? Number(decimal) : Number.parseInt(hex ?? "", 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : REPLACEMENT_CHARACTER;
    },
  );
}

/** Whether `<name` appears anywhere, in any case, for any of the parser-switching elements. */
function hasParserSwitchingElement(html: string): boolean {
  const lower = asciiLower(html);
  return PARSER_SWITCHING_ELEMENTS.some((name) => lower.includes(`<${name}`));
}

/**
 * Reads the tag whose `<` is at `start` (followed by a letter, or by `/` and a letter), with the
 * tokenizer's rules: a quote only opens a value straight after `=`, and a quoted value runs to its
 * closing quote, `>` included. Null if the string ends inside the tag: the browser then reads
 * everything after the `<` as part of that unfinished tag.
 */
function readTag(html: string, start: number): Tag | null {
  let i = start + 1;
  const closing = html[i] === "/";
  if (closing) i++;
  const nameStart = i;
  while (i < html.length && !isSpace(html[i]) && html[i] !== "/" && html[i] !== ">") i++;
  const name = asciiLower(html.slice(nameStart, i));
  const attributes = new Map<string, string>();

  while (i < html.length) {
    const char = html[i];
    if (isSpace(char) || char === "/") {
      i++;
      continue;
    }
    if (char === ">") return { start, end: i + 1, name, closing, attributes };

    // The name runs to whitespace, "/", ">" or "=". Its first character can be anything, "=" too.
    const attributeStart = i++;
    while (
      i < html.length &&
      !isSpace(html[i]) &&
      html[i] !== "/" &&
      html[i] !== ">" &&
      html[i] !== "="
    ) {
      i++;
    }
    const attribute = asciiLower(html.slice(attributeStart, i));
    while (isSpace(html[i])) i++;

    let value = "";
    if (html[i] === "=") {
      i++;
      while (isSpace(html[i])) i++;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close === -1) return null;
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        const valueStart = i;
        while (i < html.length && !isSpace(html[i]) && html[i] !== ">") i++;
        value = html.slice(valueStart, i);
      }
    }
    if (!attributes.has(attribute)) attributes.set(attribute, decodeEntities(value));
  }
  return null;
}

/**
 * Index just past the comment starting at `start`. As in the tokenizer, "<!-->" and "<!--->"
 * close at once, and otherwise the first "-->" or "--!>" closes it. One forward scan.
 */
function commentEnd(html: string, start: number): number {
  if (html.startsWith("<!-->", start)) return start + 5;
  if (html.startsWith("<!--->", start)) return start + 6;
  let at = html.indexOf("--", start + 4);
  while (at !== -1) {
    if (html[at + 2] === ">") return at + 3;
    if (html[at + 2] === "!" && html[at + 3] === ">") return at + 4;
    at = html.indexOf("--", at + 1);
  }
  return html.length;
}

/** Index just past the first ">" from `from`: how a doctype or bogus comment ends. */
function throughNextGreaterThan(html: string, from: number): number {
  const at = html.indexOf(">", from);
  return at === -1 ? html.length : at + 1;
}

function urlCanLoad(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value, SELF);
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

function isVisibleText(text: string): boolean {
  return decodeEntities(text).replaceAll(NO_BREAK_SPACE, " ").trim() !== "";
}

type OpenLink = { tag: Tag; removedInside: boolean; visibleInside: boolean };

/**
 * `html` without the images the storefront's CSP would block, or `""` if nothing visible is left.
 *
 * Supplier imports (Shopify Collective, dropshipping apps) bring description images hosted on
 * the supplier's own CDN. The browser refuses to load them, so each showed as a broken-image
 * icon, with no alt text for screen readers. To show such an image, upload it to Shopify Files
 * and use that URL in the description (see the onboard-imported-products skill).
 *
 * - A removed image takes the `<br>` straight after it, so stacked images leave no blank column.
 * - A link left with nothing visible inside, and no `aria-label` or `title`, loses its tags too
 *   (what's between them stays): it would be a focusable link with no name.
 * - Every removed tag becomes a space, so the text either side can't join into new markup.
 * - Nothing in a comment, or from a tag the string ends inside, is touched.
 * - HTML with a parser-switching element anywhere (see above) is returned as written.
 * - An empty result lets the page hide the section, rather than show an empty "Description".
 */
export function tidyMerchantHtml(html: string): string {
  if (hasParserSwitchingElement(html)) return html;

  /** [start, end) ranges to replace with a space. */
  const removals: Array<[number, number]> = [];
  let visible = false;
  let dropNextBreak = false;
  let link: OpenLink | null = null;

  const sawVisible = () => {
    visible = true;
    dropNextBreak = false;
    if (link) link.visibleInside = true;
  };
  /** Ends the open link at `end` (its `</a>`), or where the browser ends it without one. */
  const endLink = (end: Tag | null) => {
    if (link?.removedInside && !link.visibleInside) {
      removals.push([link.tag.start, link.tag.end]);
      if (end) removals.push([end.start, end.end]);
    }
    link = null;
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (isVisibleText(html.slice(i, lt === -1 ? html.length : lt))) sawVisible();
    if (lt === -1) break;

    const next = html[lt + 1];
    if (next === "!" && html.startsWith("<!--", lt)) {
      i = commentEnd(html, lt);
      continue;
    }
    if (next === "!" || next === "?") {
      // A doctype or a bogus comment (CDATA too, outside SVG and MathML): ends at the first ">".
      i = throughNextGreaterThan(html, lt + 2);
      continue;
    }
    const isEndTag = next === "/" && isLetter(html[lt + 2]);
    if (next === "/" && !isEndTag) {
      // "</>" is dropped; "</" followed by anything but a letter starts a bogus comment.
      i = html[lt + 2] === ">" ? lt + 3 : throughNextGreaterThan(html, lt + 2);
      continue;
    }
    if (!isEndTag && !isLetter(next)) {
      // A "<" that doesn't start a tag is text.
      sawVisible();
      i = lt + 1;
      continue;
    }

    const tag = readTag(html, lt);
    if (!tag) break;
    i = tag.end;

    // The browser reads "</br>" as "<br>" too.
    if (tag.name === "br" && dropNextBreak) {
      removals.push([tag.start, tag.end]);
      dropNextBreak = false;
      continue;
    }
    dropNextBreak = false;

    if (tag.closing) {
      if (tag.name === "a" && link) endLink(tag);
      continue;
    }

    // The browser turns an <image> tag into <img>.
    if ((tag.name === "img" || tag.name === "image") && !imageCanLoad(tag.attributes)) {
      removals.push([tag.start, tag.end]);
      dropNextBreak = true;
      if (link) link.removedInside = true;
      continue;
    }
    if (tag.name === "a") {
      // Links can't nest: the browser ends an open link where the next one starts.
      if (link) endLink(null);
      const named = NAMING_ATTRIBUTES.some((name) => tag.attributes.get(name)?.trim());
      if (tag.attributes.has("href") && !named) {
        link = { tag, removedInside: false, visibleInside: false };
      }
    }
    if (VISIBLE_ELEMENTS.has(tag.name)) sawVisible();
  }
  // A link still open at the end is ended by the browser.
  if (link) endLink(null);

  if (!visible) return "";
  if (removals.length === 0) return html;

  removals.sort((a, b) => a[0] - b[0]);
  let output = "";
  let copied = 0;
  for (const [start, end] of removals) {
    output += `${html.slice(copied, start)} `;
    copied = end;
  }
  return output + html.slice(copied);
}
