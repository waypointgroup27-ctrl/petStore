// Closing a dialog by pressing outside it, for browsers without `closedby` (app/lib/light-dismiss.ts).
import assert from "node:assert/strict";
import test from "node:test";

import { isOutside, lightDismiss } from "../app/lib/light-dismiss.ts";

// The search drawer on a phone: against the right edge, with a strip of page showing on the left.
const BOX = { left: 62, top: 0, right: 414, bottom: 800 };
const INSIDE = { clientX: 200, clientY: 300 };
const BACKDROP = { clientX: 20, clientY: 300 };

type Point = typeof INSIDE;

/** Presses at `from` and lets go at `to`; returns whether the dialog closed. */
function press(from: Point, to: Point, { onChild = false, open = true } = {}): boolean {
  let closed = false;
  const dialog = {
    open,
    getBoundingClientRect: () => BOX,
    close: () => {
      closed = true;
    },
  };
  const event = (point: Point) =>
    ({ ...point, currentTarget: dialog, target: onChild ? {} : dialog }) as never;
  lightDismiss.onPointerDown(event(from));
  lightDismiss.onClick(event(to));
  return closed;
}

test("outside means beyond any edge of the box", () => {
  assert.equal(isOutside(BOX, INSIDE), false);
  assert.equal(isOutside(BOX, { clientX: 62, clientY: 0 }), false);
  assert.equal(isOutside(BOX, BACKDROP), true);
  assert.equal(isOutside(BOX, { clientX: 415, clientY: 300 }), true);
  assert.equal(isOutside(BOX, { clientX: 200, clientY: -1 }), true);
  assert.equal(isOutside(BOX, { clientX: 200, clientY: 801 }), true);
});

test("a press on the backdrop closes the dialog", () => {
  assert.equal(press(BACKDROP, BACKDROP), true);
});

test("a press inside the dialog, or on something in it, doesn't close it", () => {
  assert.equal(press(INSIDE, INSIDE), false);
  assert.equal(press(BACKDROP, BACKDROP, { onChild: true }), false);
});

test("a drag from inside to the backdrop, or back, doesn't close it", () => {
  assert.equal(press(INSIDE, BACKDROP), false);
  assert.equal(press(BACKDROP, INSIDE), false);
});

test("a dialog the browser already closed is left alone", () => {
  assert.equal(press(BACKDROP, BACKDROP, { open: false }), false);
});
