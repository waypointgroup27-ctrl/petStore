import assert from "node:assert/strict";
import test from "node:test";

import {
  allProductsLabel,
  landerHeading,
  mosaicLayout,
  needIcon,
  newInHeading,
  type MosaicTileLayout,
} from "../app/lib/lander-mosaic.ts";

/** Lays tiles into a `columns`-wide grid the way CSS grid's auto-placement does, returning
 * the filled rows. Every row must come out full, or the layout leaves a gap. */
function placeTiles(spans: readonly { cols: number; rows: number }[], columns: number) {
  const filled: boolean[][] = [];
  const isFree = (row: number, col: number) => !filled[row]?.[col];
  const take = (row: number, col: number) => {
    filled[row] ??= Array.from({ length: columns }, () => false);
    filled[row][col] = true;
  };
  for (const { cols, rows } of spans) {
    let placed = false;
    for (let row = 0; !placed; row++) {
      for (let col = 0; col + cols <= columns && !placed; col++) {
        let fits = true;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) if (!isFree(row + r, col + c)) fits = false;
        }
        if (!fits) continue;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) take(row + r, col + c);
        placed = true;
      }
    }
  }
  return filled;
}

const wideSpans = (layout: MosaicTileLayout[]) =>
  layout.map((tile) => ({ cols: tile.wideCols, rows: tile.wideRows }));
const narrowSpans = (layout: MosaicTileLayout[]) =>
  layout.map((tile) => ({ cols: tile.narrowCols, rows: 1 }));

test("no tiles, no layout", () => {
  assert.deepEqual(mosaicLayout(0), []);
});

test("the first tile is the only feature", () => {
  for (let count = 1; count <= 20; count++) {
    const layout = mosaicLayout(count);
    assert.equal(layout.length, count);
    assert.equal(layout[0]?.tone, "feature");
    assert.equal(
      layout.filter((tile) => tile.tone === "feature").length,
      1,
      `one feature for ${count} tiles`,
    );
  }
});

test("every tile count fills both grids with no gaps", () => {
  for (let count = 1; count <= 20; count++) {
    const layout = mosaicLayout(count);
    for (const [name, rows] of [
      ["five-column", placeTiles(wideSpans(layout), 5)],
      ["two-column", placeTiles(narrowSpans(layout), 2)],
    ] as const) {
      for (const [index, row] of rows.entries()) {
        assert.ok(row?.every(Boolean), `${count} tiles leave a gap in ${name} row ${index + 1}`);
      }
    }
  }
});

test("a lone tile spans the whole row", () => {
  assert.deepEqual(mosaicLayout(1), [{ tone: "feature", wideCols: 5, wideRows: 1, narrowCols: 2 }]);
});

test("nine tiles: the feature, six beside it, then a dark and a cream wide tile", () => {
  const layout = mosaicLayout(9);
  assert.deepEqual(
    layout.map((tile) => [tile.tone, tile.wideCols, tile.wideRows]),
    [
      ["feature", 2, 2],
      ["small", 1, 1],
      ["small", 1, 1],
      ["small", 1, 1],
      ["small", 1, 1],
      ["small", 1, 1],
      ["small", 1, 1],
      ["dark", 2, 1],
      ["light", 3, 1],
    ],
  );
});

test("ten tiles (Puppy, seven needs, Older, Gifts): the last two are the wide dark and cream tiles", () => {
  const layout = mosaicLayout(10);
  assert.deepEqual(
    layout.slice(7).map((tile) => [tile.tone, tile.wideCols]),
    [
      ["small", 1],
      ["dark", 2],
      ["light", 2],
    ],
  );
});

test("wide tiles alternate dark and cream; one-column tiles stay small", () => {
  for (let count = 1; count <= 20; count++) {
    const wide = mosaicLayout(count).filter(
      (tile) => tile.tone === "dark" || tile.tone === "light",
    );
    wide.forEach((tile, index) => assert.equal(tile.tone, index % 2 === 0 ? "dark" : "light"));
    for (const tile of mosaicLayout(count)) {
      if (tile.tone === "small") assert.equal(tile.wideCols, 1);
      else assert.ok(tile.wideCols >= 2);
    }
  }
});

test("the heading asks about the pet on Dogs and Cats only", () => {
  assert.equal(landerHeading("dogs", "Dogs"), "What does your dog need?");
  assert.equal(landerHeading("cats", "Cats"), "What does your cat need?");
  assert.equal(landerHeading("home-living", "Home & Living"), "Home & Living");
  // A plural title on another lander isn't mistaken for a pet.
  assert.equal(landerHeading("accessories", "Accessories"), "Accessories");
});

test("the all-products link names the pet in the singular", () => {
  assert.equal(allProductsLabel("dogs", "Dogs"), "All dog products");
  assert.equal(allProductsLabel("home-living", "Home & Living"), "All home & living products");
});

test("the newest products heading names the pet, else says New in", () => {
  assert.equal(newInHeading("dogs"), "New in for dogs");
  assert.equal(newInHeading("cats"), "New in for cats");
  assert.equal(newInHeading("home-living"), "New in");
});

test("icons come from the words in a sub-collection's title and handle", () => {
  assert.equal(needIcon("Walking & Harnesses", "dog-walking-harnesses"), "walk");
  assert.equal(needIcon("Toys & Enrichment", "dog-toys-enrichment"), "play");
  assert.equal(needIcon("Interactive Toys", "cat-interactive-toys"), "play");
  assert.equal(needIcon("Grooming & Care", "dog-grooming-care"), "groom");
  assert.equal(needIcon("Beds & Comfort", "dog-beds-comfort"), "sleep");
  assert.equal(needIcon("Beds & Furniture", "cat-beds-furniture"), "sleep");
  assert.equal(needIcon("Travel & Safety", "dog-travel-safety"), "travel");
  assert.equal(needIcon("Travel Accessories", "cat-travel-accessories"), "travel");
  assert.equal(needIcon("Feeding & Drinking", "dog-feeding-drinking"), "eat");
  assert.equal(needIcon("Clothing & Accessories", "dog-clothing-accessories"), "wear");
  assert.equal(needIcon("Climbing & Scratching", "cat-climbing-scratching"), "climb");
  assert.equal(needIcon("Litter & Hygiene", "cat-litter-hygiene"), "litter");
  assert.equal(needIcon("Older Dogs", "dogs-senior"), "senior");
  assert.equal(needIcon("Gifts for Dogs", "dogs-gifts"), "gift");
});

test("an unknown sub-collection gets a paw", () => {
  assert.equal(needIcon("Puppy Essentials", "puppy-essentials"), "paw");
});

test("keywords match whole words, not the middle of one", () => {
  assert.equal(needIcon("Healthcare", "healthcare"), "paw");
  assert.equal(needIcon("Display Stands", "display-stands"), "paw");
});
