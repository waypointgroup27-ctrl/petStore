// The movement rules for `data-arrow-group` groups (app/lib/arrow-groups.ts), on made-up layouts.
import assert from "node:assert/strict";
import test from "node:test";

import { arrowTarget, isArrowKey, type Box } from "../app/lib/arrow-groups.ts";

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

// The category row from the Dogs page at 1480px: six pills on the first row, one wrapped below.
const wrappedRow: Box[] = [
  box(60, 30, 155),
  box(225, 30, 225),
  box(460, 30, 200),
  box(672, 30, 190),
  box(874, 30, 185),
  box(1070, 30, 240),
  box(60, 103, 215),
];

test("Left and Right follow reading order and wrap", () => {
  assert.equal(arrowTarget("ArrowRight", 0, wrappedRow), 1);
  assert.equal(arrowTarget("ArrowRight", 5, wrappedRow), 6);
  assert.equal(arrowTarget("ArrowRight", 6, wrappedRow), 0);
  assert.equal(arrowTarget("ArrowLeft", 0, wrappedRow), 6);
  assert.equal(arrowTarget("ArrowLeft", 6, wrappedRow), 5);
});

test("Down and Up move to the nearest item in the next row", () => {
  assert.equal(arrowTarget("ArrowDown", 0, wrappedRow), 6);
  // Far to the right, the wrapped row's only item is still the one below.
  assert.equal(arrowTarget("ArrowDown", 5, wrappedRow), 6);
  assert.equal(arrowTarget("ArrowUp", 6, wrappedRow), 0);
  assert.equal(arrowTarget("ArrowDown", 6, wrappedRow), -1);
  assert.equal(arrowTarget("ArrowUp", 2, wrappedRow), -1);
});

test("Down and Up keep the column in a grid", () => {
  const grid = [box(0, 0), box(120, 0), box(240, 0), box(0, 60), box(120, 60), box(240, 60)];
  assert.equal(arrowTarget("ArrowDown", 1, grid), 4);
  assert.equal(arrowTarget("ArrowDown", 2, grid), 5);
  assert.equal(arrowTarget("ArrowUp", 3, grid), 0);
});

test("Down skips to the row directly below, not a later one in the same column", () => {
  const threeRows = [box(0, 0), box(300, 60), box(0, 120)];
  assert.equal(arrowTarget("ArrowDown", 0, threeRows), 1);
});

test("a vertical list moves one item at a time", () => {
  const list = [box(0, 0), box(0, 44), box(0, 88)];
  assert.equal(arrowTarget("ArrowDown", 0, list), 1);
  assert.equal(arrowTarget("ArrowUp", 2, list), 1);
});

test("Up and Down do nothing in a single row, so the page still scrolls", () => {
  const row = [box(0, 0), box(120, 0), box(240, 0)];
  assert.equal(arrowTarget("ArrowDown", 0, row), -1);
  assert.equal(arrowTarget("ArrowUp", 2, row), -1);
});

test("items of mixed height on one line are one row", () => {
  // The active filter chips (44px) and the shorter "Clear all" link, centred on one line.
  const chips = [box(0, 0, 120, 44), box(130, 0, 120, 44), box(260, 12, 70, 20)];
  assert.equal(arrowTarget("ArrowDown", 0, chips), -1);
  assert.equal(arrowTarget("ArrowUp", 2, chips), -1);
  const wrapped = [...chips, box(0, 54, 120, 44)];
  assert.equal(arrowTarget("ArrowDown", 2, wrapped), 3);
  assert.equal(arrowTarget("ArrowUp", 3, wrapped), 0);
});

test("a lone item, or focus outside the group, leaves the key alone", () => {
  assert.equal(arrowTarget("ArrowRight", 0, [box(0, 0)]), -1);
  assert.equal(arrowTarget("ArrowRight", -1, wrappedRow), -1);
});

test("only the four arrows are handled; Home and End still scroll the page", () => {
  assert.ok(isArrowKey("ArrowUp"));
  assert.ok(!isArrowKey("Home"));
  assert.ok(!isArrowKey("End"));
  assert.ok(!isArrowKey("Tab"));
  assert.ok(!isArrowKey("Enter"));
});
