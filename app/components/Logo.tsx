import { useMatches, useRouteLoaderData } from "react-router";

import { useDesign, type LogoFontId, type WordmarkOutlines } from "~/lib/design";

type LogoProps = {
  className?: string;
  /** Accessible name when the logo stands alone. Ignored when `decorative`. */
  title?: string;
  /**
   * Hide the SVG from assistive tech. Use inside a link or heading that already
   * has its own accessible name (for example a "Skye & Yogi home" link).
   */
  decorative?: boolean;
  /** Draw a specific logo font instead of the one in the design settings. */
  font?: LogoFontId;
};

/** A route `handle` that ships every outline (the settings page), so any logo font can draw at once. */
export type WordmarkHandle = { wordmarkOutlines: WordmarkOutlines };

function useWordmarkOutlines(): WordmarkOutlines {
  const fromRoute = useMatches()
    .map((match) => (match.handle as Partial<WordmarkHandle> | undefined)?.wordmarkOutlines)
    .find(Boolean);
  const root = useRouteLoaderData("root") as { wordmarks?: WordmarkOutlines } | undefined;
  return fromRoute ?? root?.wordmarks ?? {};
}

/**
 * The Skye & Yogi wordmark in `currentColor`, so it follows the surrounding text colour.
 * Each logo font is pre-outlined to a path (wordmarks.generated.ts, from
 * brand/skye-and-yogi/build-wordmarks.mjs), so the logo never waits for a web font. The root
 * loader sends only the outlines in use, keeping the other options out of every page.
 */
export function Wordmark({
  className,
  title = "Skye & Yogi",
  decorative = false,
  font,
}: LogoProps) {
  const design = useDesign();
  const outlines = useWordmarkOutlines();
  const outline = outlines[font ?? design.logoFont] ?? Object.values(outlines)[0];
  const a11y = decorative
    ? ({ "aria-hidden": true, focusable: "false" } as const)
    : ({ role: "img", "aria-label": title } as const);

  // Only when the root loader failed (error page): fall back to live text.
  if (!outline) {
    return (
      <span
        className={`font-heading inline-flex items-center font-extrabold tracking-[0.22em] uppercase ${className ?? ""}`}
        {...a11y}
      >
        Skye & Yogi
      </span>
    );
  }

  return (
    <svg
      viewBox={outline.viewBox}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      {...a11y}
    >
      <path fill="currentColor" d={outline.d} />
    </svg>
  );
}
