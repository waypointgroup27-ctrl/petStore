// The "2 of 5" position read after menu items, filter values and product options.
import assert from "node:assert/strict";
import test from "node:test";

import { listPosition, withListPosition } from "../app/lib/list-position.ts";

test("counts from one", () => {
  assert.equal(listPosition(0, 4), "1 of 4");
  assert.equal(listPosition(3, 4), "4 of 4");
});

test("says nothing for a list of one or an index outside the list", () => {
  assert.equal(listPosition(0, 1), null);
  assert.equal(listPosition(0, 0), null);
  assert.equal(listPosition(-1, 4), null);
  assert.equal(listPosition(4, 4), null);
  assert.equal(listPosition(1.5, 4), null);
});

test("adds the position after a name", () => {
  assert.equal(withListPosition("Green", 1, 3), "Green, 2 of 3");
  assert.equal(withListPosition("Green", 0, 1), "Green");
});
