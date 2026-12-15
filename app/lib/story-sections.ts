// Splits the About page's body (Shopify admin › Online Store › Pages › About) into its
// opening paragraph and one section per <h2>, so the page can lay each section out beside a
// photo. Pure, so it's tested without the Storefront API.
import { addHeadingAnchors } from "~/lib/heading-anchors";

/** One <h2> and the HTML under it, up to the next <h2>. */
export type StorySection = { id: string; heading: string; html: string };

export type Story = { intro: string; sections: StorySection[] };

// Elements that never have a closing tag, so they don't open a level.
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** How many elements are still open at the end of `html`; -1 when one closes that never opened. */
function openDepth(html: string): number {
  let depth = 0;
  for (const tag of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)[^>]*?(\/?)>/gi)) {
    const [, closing, name = "", selfClosing] = tag;
    if (VOID.has(name.toLowerCase()) || selfClosing) continue;
    depth += closing ? -1 : 1;
    if (depth < 0) return -1;
  }
  return depth;
}

/**
 * The intro and sections of a tidied page body, or null when it has no <h2> to split on, or
 * one sits inside another element (a <div> or a list): cutting there would leave tags
 * unclosed, so the page keeps its plain layout instead.
 */
export function splitStorySections(html: string): Story | null {
  const { html: anchored, headings } = addHeadingAnchors(html, 1);
  if (headings.length === 0) return null;

  const parts = anchored.split(/(?=<h2 id=")/);
  const intro = parts[0]?.startsWith("<h2 id=") ? "" : (parts.shift() ?? "");
  if (parts.length !== headings.length) return null;

  const sections: StorySection[] = [];
  for (const [index, part] of parts.entries()) {
    const heading = headings[index];
    const close = part.search(/<\/h2\s*>/i);
    if (!heading || close < 0) return null;
    const body = part.slice(part.indexOf(">", close) + 1);
    if (openDepth(body) !== 0) return null;
    sections.push({ id: heading.id, heading: heading.text, html: body.trim() });
  }
  if (openDepth(intro) !== 0) return null;
  return { intro: intro.trim(), sections };
}
