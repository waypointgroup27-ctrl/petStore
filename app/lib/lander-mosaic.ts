// The "shop by need" mosaic on the Dogs and Cats landers: how each tile spans the grid and
// which line icon it shows. The tiles are the parent's sub-collections in the main menu
// (Shopify admin › Content › Menus › the main menu), in menu order, so the first one is the
// big featured tile. Pure, so it's tested without React.

/** How one tile sits in the grid. */
export type MosaicTileLayout = {
  /** The first tile: drawn larger, with its description and a coloured text box. */
  feature: boolean;
  /** Columns spanned in the four-column grid (64rem and wider). */
  wideCols: 1 | 2 | 4;
  /** Rows spanned in the four-column grid. */
  wideRows: 1 | 2;
  /** Columns spanned in the two-column grid (below 64rem). */
  narrowCols: 1 | 2;
};

/**
 * The span of each of `count` tiles, chosen so neither grid is left with a gap. In the
 * four-column grid the feature takes a 2×2 block, the next four fill the 2×2 block beside
 * it, and the rest run in rows of four, the last row's tiles widening to fill it. In the
 * two-column grid the feature is full width and an odd last tile widens.
 */
export function mosaicLayout(count: number): MosaicTileLayout[] {
  if (count <= 0) return [];
  if (count === 1) return [{ feature: true, wideCols: 4, wideRows: 1, narrowCols: 2 }];

  const afterFeature = count - 1;
  const wide: { cols: 1 | 2 | 4; rows: 1 | 2 }[] = [];
  if (afterFeature === 1) {
    wide.push({ cols: 2, rows: 2 });
  } else if (afterFeature === 2) {
    wide.push({ cols: 2, rows: 1 }, { cols: 2, rows: 1 });
  } else if (afterFeature === 3) {
    wide.push({ cols: 1, rows: 1 }, { cols: 1, rows: 1 }, { cols: 2, rows: 1 });
  } else {
    for (let i = 0; i < 4; i++) wide.push({ cols: 1, rows: 1 });
    const belowBlock = afterFeature - 4;
    const lastRowCount = belowBlock % 4;
    for (let i = 0; i < belowBlock - lastRowCount; i++) wide.push({ cols: 1, rows: 1 });
    if (lastRowCount === 1) wide.push({ cols: 4, rows: 1 });
    if (lastRowCount === 2) wide.push({ cols: 2, rows: 1 }, { cols: 2, rows: 1 });
    if (lastRowCount === 3)
      wide.push({ cols: 2, rows: 1 }, { cols: 1, rows: 1 }, { cols: 1, rows: 1 });
  }

  return [
    { feature: true, wideCols: 2, wideRows: 2, narrowCols: 2 },
    ...wide.map(({ cols, rows }, index) => ({
      feature: false,
      wideCols: cols,
      wideRows: rows,
      narrowCols:
        afterFeature % 2 === 1 && index === afterFeature - 1 ? (2 as const) : (1 as const),
    })),
  ];
}

/** The line icons a tile can show. */
export type NeedIcon =
  "walk" | "play" | "groom" | "sleep" | "travel" | "eat" | "wear" | "climb" | "litter" | "paw";

// First match wins, so "Travel Accessories" is travel and "Beds & Furniture" is sleep.
const ICON_KEYWORDS: readonly [NeedIcon, readonly string[]][] = [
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
 * collection gets a fitting icon without a code change. Unknown ones get a paw.
 */
export function needIcon(title: string, handle: string): NeedIcon {
  // Words are split on anything but a letter, so "Healthcare" isn't care and "display" isn't play.
  const words = `${title} ${handle}`.toLowerCase().split(/[^a-z]+/);
  for (const [icon, keywords] of ICON_KEYWORDS) {
    if (words.some((word) => keywords.some((keyword) => word.startsWith(keyword)))) return icon;
  }
  return "paw";
}
