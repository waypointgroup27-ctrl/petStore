import { useDesign, type LogoFontId } from "~/lib/design";

import { WORDMARK_OUTLINES } from "./wordmarks.generated";

type LogoProps = {
  className?: string;
  /** Accessible name when the logo stands alone. Ignored when `decorative`. */
  title?: string;
  /**
   * Hide the SVG from assistive tech. Use inside a link or heading that already
   * has its own accessible name (for example a "PAWVEN home" link).
   */
  decorative?: boolean;
  /** Draw a specific logo font instead of the one in the design settings. */
  font?: LogoFontId;
};

/**
 * The PAWVEN wordmark in `currentColor`, so it follows the surrounding text colour.
 * Each logo font is pre-outlined to a path (wordmarks.generated.ts, from
 * brand/pawven/build-wordmarks.mjs), so the logo never waits for a web font.
 */
export function Wordmark({ className, title = "PAWVEN", decorative = false, font }: LogoProps) {
  const design = useDesign();
  const outline = WORDMARK_OUTLINES[font ?? design.logoFont] ?? WORDMARK_OUTLINES.manrope;
  const a11y = decorative
    ? ({ "aria-hidden": true, focusable: "false" } as const)
    : ({ role: "img", "aria-label": title } as const);
  return (
    <svg viewBox={outline.viewBox} className={className} xmlns="http://www.w3.org/2000/svg" {...a11y}>
      <path fill="currentColor" d={outline.d} />
    </svg>
  );
}
