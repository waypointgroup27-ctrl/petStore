// The short product summary under the price (`routes/product.tsx`), for a product with no `summary`
// metafield in Shopify admin. It's the start of the product's description.
import { textFromHtml } from "~/lib/html-text";

/** Punctuation that leaves a cut-off sentence dangling: "soft, washable," or "one –". */
const DANGLING_END = /[\s,;:.…–—\-&/+•|]+$/u;

/**
 * The first `maxWords` words of a description's HTML, as plain text on one line. A summary that's
 * cut short ends in "…"; a description that fits is given whole, without one.
 */
export function summariseHtml(html: string, maxWords: number): string {
  const words = textFromHtml(html).split(" ");
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ").replace(DANGLING_END, "")}…`;
}
