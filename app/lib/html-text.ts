// Merchant HTML from Shopify admin (descriptions, pages, policies) as plain text, for summaries and
// meta descriptions. Shopify's own plain text drops the tags and runs a heading into the words after
// it. Call it from loaders: it brings an HTML entity decoder the browser has no other use for.
import { decodeEntities } from "~/lib/merchant-html";

/** `text` on one line, with single spaces. */
export function tidySpaces(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/**
 * The words in merchant HTML. Headings, paragraphs and list items become sentences, so
 * "<h3>Details</h3><p>Made of oak" reads "Details. Made of oak", not "DetailsMade of oak". Every
 * pattern also matches at the end of the string, so an unclosed tag costs one pass, not many.
 */
export function textFromHtml(html: string): string {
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
