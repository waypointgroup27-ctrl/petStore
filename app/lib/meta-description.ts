// A page's description for search results and link previews, from its words in Shopify admin.
// Loaders call it, so turning merchant HTML into text costs the browser nothing.
import { textFromHtml, tidySpaces } from "~/lib/html-text";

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

/** `text` if it fits in a description, else its first whole words and an ellipsis. */
function cutAtWord(text: string): string {
  if (text.length <= DESCRIPTION_LENGTH) return text;
  const head = text.slice(0, DESCRIPTION_LENGTH);
  const lastSpace = head.lastIndexOf(" ");
  const words = head.slice(0, lastSpace > 0 ? lastSpace : -1);
  return `${words.replace(/[\s.,:;–—-]+$/, "")}…`;
}
