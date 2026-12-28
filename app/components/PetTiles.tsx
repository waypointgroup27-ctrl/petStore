// The two big dog and cat tiles: "Shop by pet" on the homepage, and the end of the About
// page. Their labels and links are the homepage hero's two panels in Shopify admin: Content ›
// Metaobjects › "PAWVEN homepage" › panel 1 and panel 2. So are the About page's photos; the
// homepage's are placeholders in the code for now (lib/placeholder-photos.ts).
import { Link } from "react-router";

import { imageAtWidth, imageSrcSet } from "~/lib/image";

/** A photo from admin, with the sizes the image helpers need. */
export type PetTileImage = {
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
  /** Only for a photo bundled with the site, which Shopify's CDN can't resize. */
  srcSet?: string;
};

/** One hero panel: "Shop dogs", its photo and its collection. */
export type PetPanel = { image: PetTileImage | null; label: string; to: string };

/**
 * Side by side from 48rem, stacked on phones. The label sits on a solid box over the photo
 * (cream on the first, dark brown on the second), so its text never depends on the photo.
 * Hovering a tile, or reaching it with the keyboard, flips its box to the other's colours.
 * Panels without both a photo and a label are skipped.
 */
export function PetTiles({
  panels,
  heading,
  headingId,
}: {
  panels: readonly PetPanel[];
  heading: string;
  headingId: string;
}) {
  const tiles = panels.filter((panel) => panel.image && panel.label);
  if (tiles.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="max-w-page px-margin mx-auto w-full">
      <h2
        id={headingId}
        className="font-heading text-on-surface mb-6 text-[clamp(1.75rem,0.585rem_+_1.95vw,2.75rem)] leading-none font-semibold tracking-[-0.025em] md:mb-9"
      >
        {heading}
      </h2>
      <ul role="list" data-arrow-group className="grid gap-3 md:grid-cols-2 md:gap-5">
        {tiles.map((panel, index) => {
          const dark = index % 2 === 1;
          return (
            <li key={panel.to + index}>
              <Link
                to={panel.to}
                prefetch="intent"
                className="group pw-zoom bg-surface-secondary focus-visible:outline-on-surface relative block min-h-[22.5rem] overflow-hidden no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 md:min-h-[32.5rem]"
              >
                {panel.image ? (
                  <img
                    src={
                      panel.image.srcSet
                        ? panel.image.url
                        : imageAtWidth(panel.image.url, 960, undefined, panel.image)
                    }
                    srcSet={
                      panel.image.srcSet ??
                      imageSrcSet(
                        panel.image.url,
                        [390, 600, 800, 1000, 1400],
                        undefined,
                        panel.image,
                      )
                    }
                    sizes="(min-width: 48rem) 50vw, 100vw"
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover"
                  />
                ) : null}
                <span
                  className={`absolute start-3 end-3 bottom-3 px-5 py-4 md:start-6 md:end-6 md:bottom-6 md:px-7 md:py-6 motion-safe:transition-[color,background-color] motion-safe:duration-500 ${
                    dark
                      ? "bg-surface-inverse text-on-inverse group-hover:bg-surface group-hover:text-on-surface group-focus-visible:bg-surface group-focus-visible:text-on-surface"
                      : "bg-surface text-on-surface group-hover:bg-surface-inverse group-hover:text-on-inverse group-focus-visible:bg-surface-inverse group-focus-visible:text-on-inverse"
                  }`}
                >
                  <span className="font-heading text-[clamp(1.5rem,1.1rem_+_1.2vw,2.125rem)] leading-tight font-semibold tracking-[-0.02em]">
                    {panel.label}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
