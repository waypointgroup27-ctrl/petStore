// The Skye & Yogi logo: the brand SVG files themselves (public/brand, copied unchanged from
// brand/skye-and-yogi in the WaypointGroup repo). Nothing in Shopify admin changes it.

const FILES = {
  colour: "/brand/skye-and-yogi-logo-colour.svg",
  white: "/brand/skye-and-yogi-logo-white.svg",
} as const;

type LogoProps = {
  /** Set the width; the height follows from the file's shape. */
  className?: string;
  /** `white` is for dark surfaces such as the footer. */
  tone?: keyof typeof FILES;
};

/**
 * The logo as an image. Always decorative: every use sits inside a link or heading that already
 * has its own accessible name (for example a "Skye & Yogi home" link).
 */
export function Wordmark({ className = "", tone = "colour" }: LogoProps) {
  return (
    <picture className="contents">
      {/* Forced colours replace the page's backgrounds but not an image's, so swap the file. */}
      <source
        media="(forced-colors: active) and (prefers-color-scheme: dark)"
        srcSet={FILES.white}
      />
      <source
        media="(forced-colors: active) and (prefers-color-scheme: light)"
        srcSet={FILES.colour}
      />
      <img
        src={FILES[tone]}
        alt=""
        width={589}
        height={146}
        className={`h-auto max-w-full ${className}`}
      />
    </picture>
  );
}
