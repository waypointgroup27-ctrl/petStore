// The "shop by need" mosaic on the Dogs and Cats landers. Each tile is a sub-collection
// listed under the lander in the main menu (Shopify admin › Content › Menus › the main
// menu), in menu order; its photo is the collection's image (Products › Collections), or its
// first product's, and its description is the collection's. The first tile is featured.
// The words sit in a solid box, never on the photo, so they stay readable on any picture.
import type { ReactNode } from "react";
import { Link } from "react-router";

import type { CollectionCardData } from "~/components/CollectionCard";
import { ArrowIcon } from "~/components/Icons";
import { formatProductCount } from "~/lib/collection-count";
import type { FamilyMember } from "~/lib/collection-family";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import { mosaicLayout, needIcon, type MosaicTileLayout, type NeedIcon } from "~/lib/lander-mosaic";

type MosaicMember = FamilyMember<CollectionCardData["image"]>;

// Static class names, so Tailwind finds them in the source.
const WIDE_COLS = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  5: "lg:col-span-5",
} as const;
const WIDE_ROWS = { 1: "lg:row-span-1", 2: "lg:row-span-2" } as const;
const NARROW_COLS = { 1: "sm:col-span-1", 2: "sm:col-span-2" } as const;

/** The landers' section heading style, used by the products heading below the mosaic. */
export const LANDER_SECTION_HEADING =
  "font-heading text-on-surface text-[clamp(1.75rem,0.585rem_+_1.95vw,2.5rem)] leading-[1.04] font-semibold tracking-[-0.025em] text-balance";

const TILE_WIDTHS = [360, 540, 720, 960, 1200, 1600];

/**
 * The drawn width: a fifth of the page per column from 64rem (the page stops growing at
 * 90rem), half per column from 40rem, the full width below.
 */
function tileSizes({ wideCols, narrowCols }: MosaicTileLayout): string {
  return `(min-width: 90rem) ${wideCols * 18}rem, (min-width: 64rem) ${wideCols * 20}vw, (min-width: 40rem) ${narrowCols * 50}vw, 100vw`;
}

/** The sub-collections of a lander as photo tiles with boxed words. */
export function LanderMosaic({
  members,
  priorityFirst,
  labelledBy,
}: {
  members: readonly MosaicMember[];
  /** Give the first tile the page's one high-priority image. */
  priorityFirst: boolean;
  /** The id of the heading that names the mosaic (the page's h1). */
  labelledBy: string;
}) {
  const layout = mosaicLayout(members.length);
  if (layout.length === 0) return null;

  return (
    <section aria-labelledby={labelledBy} className="mb-16 md:mb-24">
      <ul
        role="list"
        className="grid auto-rows-[minmax(15rem,auto)] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        {members.map((member, index) => {
          const tile = layout[index];
          if (!tile) return null;
          return (
            <li
              key={member.handle}
              className={`${NARROW_COLS[tile.narrowCols]} ${WIDE_COLS[tile.wideCols]} ${WIDE_ROWS[tile.wideRows]} ${tile.tone === "feature" ? "min-h-[24rem] lg:min-h-0" : ""}`}
            >
              <MosaicTile member={member} tile={tile} priority={priorityFirst && index === 0} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function MosaicTile({
  member,
  tile,
  priority,
}: {
  member: MosaicMember;
  tile: MosaicTileLayout;
  priority: boolean;
}) {
  const { image } = member;
  const icon = needIcon(member.title, member.handle);

  return (
    <Link
      to={`/collections/${member.handle}`}
      className="group bg-surface-secondary relative flex h-full items-end overflow-hidden p-3 no-underline"
      // No aria-label: the link takes its name from the words in the box, title first.
    >
      {image ? (
        // The photo's shape changes with the grid, so the CDN keeps the upload's shape and
        // `object-cover` crops it in the browser.
        <img
          src={imageAtWidth(image.url, 960, undefined, image)}
          srcSet={imageSrcSet(image.url, TILE_WIDTHS, undefined, image)}
          sizes={tileSizes(tile)}
          // Decorative: the words in the box name the link.
          alt=""
          width={image.width ?? undefined}
          height={image.height ?? undefined}
          className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.03]"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
        />
      ) : null}
      <TileWords member={member} tile={tile} icon={icon} />
    </Link>
  );
}

// Each box's colours meet the palette's contrast targets on their own, whatever the photo.
const DETAILED_BOX = {
  feature: "bg-primary text-interactive-text max-w-[28rem] p-6 md:p-7",
  dark: "bg-surface-inverse text-on-inverse max-w-[26rem] p-5",
  light: "bg-surface text-on-surface max-w-[26rem] p-5",
} as const;

function TileWords({
  member,
  tile,
  icon,
}: {
  member: MosaicMember;
  tile: MosaicTileLayout;
  icon: NeedIcon;
}) {
  if (tile.tone === "small") {
    return (
      <span className="bg-surface text-on-surface relative flex max-w-full min-w-0 flex-col gap-1 px-4 py-3.5">
        {/* Wraps the icon above the title when a long word and the icon can't share a line (large text). */}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <NeedGlyph icon={icon} className="text-primary size-6 shrink-0" />
          <span className="font-heading min-w-0 text-[1.25rem] leading-tight font-semibold tracking-[-0.015em] break-words group-hover:underline">
            {member.title}
          </span>
        </span>
        {member.productCount > 0 ? (
          <span className="text-on-surface-secondary text-[0.875rem]">
            {formatProductCount(member.productCount)}
          </span>
        ) : null}
      </span>
    );
  }

  const feature = tile.tone === "feature";
  return (
    <span className={`relative flex min-w-0 flex-col gap-2 ${DETAILED_BOX[tile.tone]}`}>
      <NeedGlyph
        icon={icon}
        className={`${feature ? "size-10" : "size-8"} ${tile.tone === "light" ? "text-primary" : ""}`}
      />
      <span
        className={`font-heading leading-[1.05] font-semibold tracking-[-0.025em] break-words ${feature ? "text-[clamp(1.75rem,1.2rem_+_1.2vw,2.25rem)]" : "text-[1.625rem]"}`}
      >
        {member.title}
      </span>
      {member.description ? (
        <span
          className={`text-[0.9375rem] leading-relaxed ${tile.tone === "light" ? "text-on-surface-secondary" : ""}`}
        >
          {member.description}
        </span>
      ) : null}
      <span className="mt-1 inline-flex items-center gap-2 font-semibold group-hover:underline">
        {member.productCount > 0 ? `Shop ${formatProductCount(member.productCount)}` : "Shop now"}
        <ArrowIcon className="size-[1.1em] shrink-0" />
      </span>
    </span>
  );
}

// 24×24 line drawings in the brand's stroke style, coloured by the text around them.
const GLYPHS: Record<NeedIcon, ReactNode> = {
  senior: <path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z" />,
  gift: (
    <>
      <rect x="4" y="9" width="16" height="11" rx="1" />
      <path d="M12 9v11M4 13h16" />
      <path d="M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0" />
    </>
  ),
  paw: (
    <>
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="6" cy="12" r="2" />
      <circle cx="18" cy="12" r="2" />
      <path d="M12 12c-3 0-5 3-5 5s2 3 5 3 5-1 5-3-2-5-5-5z" />
    </>
  ),
  walk: (
    <>
      <circle cx="6" cy="6" r="3" />
      <path d="M8 8l9 9" />
      <path d="M15 21l2-4 4-2" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4.5 9.5c5 1 10 1 15 0M4.5 14.5c5-1 10-1 15 0" />
    </>
  ),
  groom: (
    <>
      <rect x="4" y="3" width="16" height="7" rx="2" />
      <path d="M7 10v4M10 10v4M13 10v4M16 10v4M12 14v7" />
    </>
  ),
  sleep: (
    <>
      <path d="M3 18v-5a3 3 0 013-3h12a3 3 0 013 3v5" />
      <path d="M3 18h18M6 10V7a2 2 0 012-2h8a2 2 0 012 2v3" />
    </>
  ),
  travel: (
    <>
      <path d="M5 16l1.5-5h11L19 16" />
      <rect x="3" y="16" width="18" height="4" rx="1" />
    </>
  ),
  eat: (
    <>
      <path d="M3 12h18l-2 6H5z" />
      <path d="M8 12c0-2 2-3 4-3s4 1 4 3" />
    </>
  ),
  wear: (
    <>
      <path d="M4 7l8 5 8-5" />
      <path d="M4 7l3 10h10l3-10" />
    </>
  ),
  climb: (
    <>
      <path d="M6 21V5M18 21V9" />
      <path d="M3 5h6M15 9h6M6 13h12" />
    </>
  ),
  litter: (
    <>
      <path d="M4 10h16l-2 9H6z" />
      <path d="M8 10V6M12 10V4M16 10V6" />
    </>
  ),
};

function NeedGlyph({ icon, className }: { icon: NeedIcon; className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {GLYPHS[icon]}
    </svg>
  );
}
