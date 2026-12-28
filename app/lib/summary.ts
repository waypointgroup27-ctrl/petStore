// Short plain-text summaries of a product's description (Shopify admin › Products › Description),
// for the line under its price (`routes/product.tsx`) and for meta descriptions.

/** Left as written: a full stop inside a web or email address isn't the end of a sentence. */
const ADDRESS = /:\/\/|^\W*www\.|@/i;

/**
 * The end of one sentence with the start of the next straight after it ("in one.The BarkPack").
 * Shopify drops a description's tags to make its plain text, so paragraphs and line breaks can
 * leave no space. It needs a word before the full stop and a capital letter or an emoji after
 * it, which leaves "1.5L", "U.S.A" and "Example.com" alone.
 */
const JOINED_SENTENCES =
  /((?:[\p{Ll}\p{N})\]"”'’%°™®]|\p{Lu}{2})[.!?…]+["”'’)\]]*)(?=["“‘(]?(?:\p{Lu}|\p{Extended_Pictographic}))/gu;

/** Punctuation that leaves a cut-off sentence dangling: "soft, washable," or "one –". */
const DANGLING_END = /[\s,;:.…–—\-&/+•|]+$/u;

/**
 * The first `maxWords` words of `text`, on one line, with the spaces between its sentences put
 * back. Text that's cut short ends in "…"; text that fits is returned whole, without one.
 */
export function summariseText(text: string, maxWords: number): string {
  const words = text
    .split(/\s+/)
    .map((token) => (ADDRESS.test(token) ? token : token.replace(JOINED_SENTENCES, "$1 ")))
    .join(" ")
    .trim()
    .split(" ");
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ").replace(DANGLING_END, "")}…`;
}
