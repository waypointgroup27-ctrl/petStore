// Tests for `lib/tabs.ts`: which tab each key moves to.
import assert from "node:assert/strict";
import test from "node:test";

import { tabTarget } from "../app/lib/tabs.ts";

test("the arrows move one tab along and wrap at both ends", () => {
  assert.equal(tabTarget("ArrowRight", 0, 3), 1);
  assert.equal(tabTarget("ArrowRight", 2, 3), 0);
  assert.equal(tabTarget("ArrowLeft", 1, 3), 0);
  assert.equal(tabTarget("ArrowLeft", 0, 3), 2);
});

test("Home and End go to the first and last tab", () => {
  assert.equal(tabTarget("Home", 2, 3), 0);
  assert.equal(tabTarget("End", 0, 3), 2);
});

test("leaves other keys, a lone tab and an index outside the row alone", () => {
  assert.equal(tabTarget("ArrowDown", 0, 2), -1);
  assert.equal(tabTarget("Enter", 0, 2), -1);
  assert.equal(tabTarget("ArrowRight", 0, 1), -1);
  assert.equal(tabTarget("ArrowRight", -1, 2), -1);
  assert.equal(tabTarget("ArrowRight", 2, 2), -1);
});
