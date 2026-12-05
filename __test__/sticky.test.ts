// Tests for lib/sticky.ts: a sticky column taller than the window must never stick with its bottom
// (the product page's Add to cart) out of reach.
import assert from "node:assert/strict";
import { test } from "node:test";

import { STICKY_BOTTOM_GAP_PX, stickyTopFor } from "../app/lib/sticky.ts";

test("a column that fits keeps its usual offset", () => {
  assert.equal(stickyTopFor({ columnHeight: 700, windowHeight: 900, usualTop: 96 }), null);
  assert.equal(stickyTopFor({ columnHeight: 804, windowHeight: 900, usualTop: 96 }), null);
});

test("a taller column sticks with its bottom in view", () => {
  const top = stickyTopFor({ columnHeight: 1100, windowHeight: 900, usualTop: 96 });
  assert.equal(top, 900 - 1100 - STICKY_BOTTOM_GAP_PX);
  // Stuck at that offset, its bottom edge sits the gap above the window's bottom.
  assert.equal((top ?? 0) + 1100, 900 - STICKY_BOTTOM_GAP_PX);
});

test("one pixel too tall is enough to move it", () => {
  assert.notEqual(stickyTopFor({ columnHeight: 805, windowHeight: 900, usualTop: 96 }), null);
});
