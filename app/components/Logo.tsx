// PAWVEN wordmark: Manrope ExtraBold, uppercase, +0.22em tracking, outlined to a path
// so the logo never waits for a web font. Regenerate with brand/pawven/build-wordmark.mjs
// and export-brand.mjs in the WaypointGroup repo if the mark changes.
const WORDMARK_PATH =
  "M13.60 72L0 72L0 0L30.40 0Q31.45 0 33.23 0.08Q35 0.15 36.40 0.40L36.40 0.40Q42.85 1.40 46.98 4.65Q51.10 7.90 53.05 12.82Q55 17.75 55 23.80L55 23.80Q55 29.85 53.03 34.77Q51.05 39.70 46.93 42.95Q42.80 46.20 36.40 47.20L36.40 47.20Q35 47.40 33.20 47.50Q31.40 47.60 30.40 47.60L30.40 47.60L13.60 47.60L13.60 72ZM13.60 12.70L13.60 34.90L29.80 34.90Q30.85 34.90 32.10 34.80Q33.35 34.70 34.40 34.40L34.40 34.40Q37.15 33.65 38.65 31.88Q40.15 30.10 40.73 27.92Q41.30 25.75 41.30 23.80L41.30 23.80Q41.30 21.85 40.73 19.67Q40.15 17.50 38.65 15.72Q37.15 13.95 34.40 13.20L34.40 13.20Q33.35 12.90 32.10 12.80Q30.85 12.70 29.80 12.70L29.80 12.70L13.60 12.70ZM91 72L77 72L99 0L119.30 0L141.30 72L127.30 72L122.65 57L95.55 57L91 72ZM99.40 44.30L118.75 44.30L109 12.75L99.40 44.30ZM193.80 72L180.40 72L159.30 0L173.60 0L187.10 49.50L200.60 0.10L214.90 0L228.40 49.50L241.90 0L256.20 0L235.10 72L221.70 72L207.75 23.40L193.80 72ZM322 72L301.70 72L279.70 0L293.70 0L311.70 59.20L330 0L344 0L322 72ZM420.50 72L373.50 72L373.50 0L420.50 0L420.50 12.70L387.10 12.70L387.10 28.10L414.50 28.10L414.50 40.80L387.10 40.80L387.10 59.30L420.50 59.30L420.50 72ZM468.30 72L454.50 72L454.50 0L468.30 0L499.60 48L499.60 0L513.40 0L513.40 72L499.60 72L468.30 24L468.30 72Z";

const VIEWBOX = "0 0 513.4 72";

type LogoProps = {
  className?: string;
  /** Accessible name when the logo stands alone. Ignored when `decorative`. */
  title?: string;
  /**
   * Hide the SVG from assistive tech. Use inside a link or heading that already
   * has its own accessible name (for example a "PAWVEN home" link).
   */
  decorative?: boolean;
};

/** The PAWVEN wordmark in `currentColor`, so it follows the surrounding text colour. */
export function Wordmark({ className, title = "PAWVEN", decorative = false }: LogoProps) {
  const a11y = decorative
    ? ({ "aria-hidden": true, focusable: "false" } as const)
    : ({ role: "img", "aria-label": title } as const);
  return (
    <svg viewBox={VIEWBOX} className={className} xmlns="http://www.w3.org/2000/svg" {...a11y}>
      <path fill="currentColor" d={WORDMARK_PATH} />
    </svg>
  );
}
