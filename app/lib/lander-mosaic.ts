// The "shop by need" mosaic on the Dogs and Cats landers: its heading, how each tile spans
// the grid, how it's styled, and which line icon it shows. The tiles are the parent's
// sub-collections in the main menu (Shopify admin › Content › Menus › the main menu), in
// menu order, so the first one is the big featured tile. Pure, so it's tested without React.

/**
 * How a tile's words are boxed: the featured tile in terracotta, wide tiles with a
 * description in dark brown or cream (alternating), small tiles in compact cream.
 */
export type MosaicTone = "feature" | "dark" | "light" | "small";

/** How one tile sits in the grid. */
export type MosaicTileLayout = {
  tone: MosaicTone;
  /** Columns spanned in the five-column grid (64rem and wider). */
  wideCols: 1 | 2 | 3 | 5;
  /** Rows spanned in the five-column grid. */
  wideRows: 1 | 2;
  /** Columns spanned in the two-column grid (40rem to 64rem). Below 40rem every tile is full width. */
  narrowCols: 1 | 2;
};

type Span = { cols: MosaicTileLayout["wideCols"]; rows: MosaicTileLayout["wideRows"] };

/** The tiles beside the feature's 2×2 block: three columns by two rows, filled with no gap. */
function blockSpans(count: number): Span[] {
  switch (count) {
    case 1:
      return [{ cols: 3, rows: 2 }];
    case 2:
      return [
        { cols: 3, rows: 1 },
        { cols: 3, rows: 1 },
      ];
    case 3:
      return [
        { cols: 1, rows: 2 },
        { cols: 1, rows: 2 },
        { cols: 1, rows: 2 },
      ];
    case 4:
      return [
        { cols: 1, rows: 1 },
        { cols: 1, rows: 1 },
        { cols: 1, rows: 1 },
        { cols: 3, rows: 1 },
      ];
    case 5:
      return [
        { cols: 1, rows: 1 },
        { cols: 1, rows: 1 },
        { cols: 1, rows: 1 },
        { cols: 2, rows: 1 },
        { cols: 1, rows: 1 },
      ];
    default:
      return Array.from({ length: 6 }, () => ({ cols: 1, rows: 1 }) as const);
  }
}

/**
 * A last row of 1 to 4 tiles below the block, widened to fill five columns. The last tiles
 * widen, so the menu's final entries (Older, Gifts) become the wide dark and cream tiles.
 */
const LAST_ROW_SPANS: Record<number, Span[]> = {
  1: [{ cols: 5, rows: 1 }],
  2: [
    { cols: 2, rows: 1 },
    { cols: 3, rows: 1 },
  ],
  3: [
    { cols: 1, rows: 1 },
    { cols: 2, rows: 1 },
    { cols: 2, rows: 1 },
  ],
  4: [
    { cols: 1, rows: 1 },
    { cols: 1, rows: 1 },
    { cols: 1, rows: 1 },
    { cols: 2, rows: 1 },
  ],
};

/**
 * The span and style of each of `count` tiles, chosen so neither grid is left with a gap.
 * In the five-column grid the feature takes a 2×2 block, the next six fill the 3×2 block
 * beside it, and the rest run in rows of five, the last row's tiles widening to fill it.
 * Wide tiles show a description and alternate dark and cream. In the two-column grid the
 * feature and wide tiles are full width, and a small tile with no partner beside it widens.
 */
export function mosaicLayout(count: number): MosaicTileLayout[] {
  if (count <= 0) return [];
  if (count === 1) return [{ tone: "feature", wideCols: 5, wideRows: 1, narrowCols: 2 }];

  const afterFeature = count - 1;
  const spans = blockSpans(Math.min(afterFeature, 6));
  const belowBlock = Math.max(afterFeature - 6, 0);
  const lastRowCount = belowBlock % 5;
  for (let i = 0; i < belowBlock - lastRowCount; i++) spans.push({ cols: 1, rows: 1 });
  spans.push(...(LAST_ROW_SPANS[lastRowCount] ?? []));

  let wideTiles = 0;
  const tiles: MosaicTileLayout[] = spans.map(({ cols, rows }) => {
    const wide = cols >= 2;
    const tone: MosaicTone = wide ? (wideTiles++ % 2 === 0 ? "dark" : "light") : "small";
    return { tone, wideCols: cols, wideRows: rows, narrowCols: wide ? 2 : 1 };
  });

  // Pair small tiles two to a row; one left alone (before a wide tile, or last) widens.
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    if (!tile || tile.narrowCols === 2) continue;
    const next = tiles[i + 1];
    if (next && next.narrowCols === 1) i++;
    else tile.narrowCols = 2;
  }

  return [{ tone: "feature", wideCols: 2, wideRows: 2, narrowCols: 2 }, ...tiles];
}

// The landers that are about one pet, by collection handle. Any other lander (Home & Living)
// keeps its own title, so a new menu parent never gets a made-up question.
const PET_NOUNS: Readonly<Record<string, string>> = { dogs: "dog", cats: "cat" };

/** The lander's heading: "What does your dog need?" on Dogs and Cats, else the title. */
export function landerHeading(handle: string, title: string): string {
  const noun = PET_NOUNS[handle];
  return noun ? `What does your ${noun} need?` : title;
}

/** The heading over a lander's newest products: "New in for dogs", or plain "New in". */
export function newInHeading(handle: string): string {
  const noun = PET_NOUNS[handle];
  return noun ? `New in for ${noun}s` : "New in";
}

/** The products heading and the link to it: "All dog products", or "All home & living products". */
export function allProductsLabel(handle: string, title: string): string {
  return `All ${PET_NOUNS[handle] ?? title.toLowerCase()} products`;
}

/** The line icons a tile can show. */
export type NeedIcon =
  | "senior"
  | "gift"
  | "walk"
  | "play"
  | "groom"
  | "sleep"
  | "travel"
  | "eat"
  | "wear"
  | "climb"
  | "litter"
  | "paw";

// First match wins, so "Travel Accessories" is travel and "Beds & Furniture" is sleep.
const ICON_KEYWORDS: readonly [NeedIcon, readonly string[]][] = [
  ["senior", ["senior", "older", "elder"]],
  ["gift", ["gift", "present"]],
  ["walk", ["walk", "lead", "harness", "collar"]],
  ["play", ["toy", "play", "enrich", "interactive"]],
  ["groom", ["groom", "brush", "care"]],
  ["sleep", ["bed", "sleep", "comfort", "blanket", "furniture"]],
  ["travel", ["travel", "carrier", "safety"]],
  ["eat", ["feed", "drink", "bowl", "food", "meal"]],
  ["climb", ["climb", "scratch"]],
  ["litter", ["litter", "hygiene"]],
  ["wear", ["cloth", "accessor", "bandana"]],
];

/**
 * The icon for a sub-collection, from words in its menu title and handle, so a new
 * collection gets a fitting icon without a code change. Unknown ones (Puppy, Kitten) get a paw.
 */
export function needIcon(title: string, handle: string): NeedIcon {
  // Words are split on anything but a letter, so "Healthcare" isn't care and "display" isn't play.
  const words = `${title} ${handle}`.toLowerCase().split(/[^a-z]+/);
  for (const [icon, keywords] of ICON_KEYWORDS) {
    if (words.some((word) => keywords.some((keyword) => word.startsWith(keyword)))) return icon;
  }
  return "paw";
}
