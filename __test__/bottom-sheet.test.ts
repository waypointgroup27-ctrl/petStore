// Tests for `lib/bottom-sheet.ts`: what a drag on a bottom sheet's bar does when it's let go.
import assert from "node:assert/strict";
import test from "node:test";

import { sheetRelease } from "../app/lib/bottom-sheet.ts";

const drag = { distance: 0, velocity: 0, pause: 0, height: 600, expanded: false };

test("a tap or a wobble changes nothing, however quick", () => {
  assert.equal(sheetRelease({ ...drag, distance: 39, velocity: 2 }), "stay");
  assert.equal(sheetRelease({ ...drag, distance: -39, velocity: -2 }), "stay");
});

test("dragging up makes the sheet taller, once", () => {
  assert.equal(sheetRelease({ ...drag, distance: -80 }), "expand");
  assert.equal(sheetRelease({ ...drag, distance: -80, expanded: true }), "stay");
});

test("dragging down closes the sheet past a third of its height, or on a flick", () => {
  assert.equal(sheetRelease({ ...drag, distance: 199 }), "stay");
  assert.equal(sheetRelease({ ...drag, distance: 201 }), "close");
  assert.equal(sheetRelease({ ...drag, distance: 60, velocity: 0.8 }), "close");
  // Pulled down quickly, then held still: the shopper changed their mind.
  assert.equal(sheetRelease({ ...drag, distance: 60, velocity: 0.8, pause: 300 }), "stay");
});

test("a full-height sheet goes back to its usual height before it closes", () => {
  assert.equal(sheetRelease({ ...drag, distance: 100, velocity: 2, expanded: true }), "collapse");
  assert.equal(sheetRelease({ ...drag, distance: 301, expanded: true }), "close");
});
