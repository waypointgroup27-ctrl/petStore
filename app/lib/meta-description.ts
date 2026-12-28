// A page's description for search results and link previews, from its words in Shopify admin.
// Loaders call it, so turning merchant HTML into text costs the browser nothing.
import { decodeEntities } from "~/lib/merchant-html";

/** Where a description comes from. The first one with any words is used. */
type DescriptionSources = {
  /** The "Meta description" from admin's search engine listing, used as written. */
  seo?: string | null;
  /** Plain text from admin, cut to length. */
  text?: string | null;
  /** Merchant HTML from admin, turned into plain text and cut to length. */
  html?: string | null;
};

/** About as much as a search result shows. */
const DESCRIPTION_LENGTH = 160;

/** The description, or `null` for a record with no words in admin: the route then has its own. */
export function metaDescription({ seo, text, html }: DescriptionSources): string | null {
  return tidySpaces(seo) || cutAtWord(tidySpaces(text) || textFromHtml(html ?? "")) || null;
}

function tidySpaces(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/** `text` if it fits in a description, else its first whole words and an ellipsis. */
function cutAtWord(text: string): string {
  if (text.length <= DESCRIPTION_LENGTH) return text;
  const head = text.slice(0, DESCRIPTION_LENGTH);
  const lastSpace = head.lastIndexOf(" ");
  const words = head.slice(0, lastSpace > 0 ? lastSpace : -1);
  return `${words.replace(/[\s.,:;–—-]+$/, "")}…`;
}

/**
 * The words in merchant HTML. Headings, paragraphs and list items become sentences, so
 * "<h3>Details</h3><p>Made of oak" reads "Details. Made of oak", not "DetailsMade of oak". Every
 * pattern also matches at the end of the string, so an unclosed tag costs one pass, not many.
 */
function textFromHtml(html: string): string {
  const text = html
    .replace(/\s+/g, " ")
    .replace(/<!--.*?(?:-->|$)|<(script|style)\b.*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<br\b[^>]*(?:>|$)/gi, " ")
    .replace(/<\/?(?:a|abbr|b|em|i|mark|small|span|strong|sub|sup|u)\b[^>]*(?:>|$)/gi, "")
    .replace(/<\/?[a-z][^>]*(?:>|$)/gi, "\n");
  const lines = decodeEntities(text).split("\n").map(tidySpaces).filter(Boolean);
  return lines
    .map((line, index) =>
      index < lines.length - 1 && !/[.!?:;,…]$/.test(line) ? `${line}.` : line,
    )
    .join(" ");
}
