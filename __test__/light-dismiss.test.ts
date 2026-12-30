// Closing a dialog by pressing outside it (app/lib/light-dismiss.ts).
import assert from "node:assert/strict";
import test from "node:test";

import { isOutside, lightDismiss, listenForLightDismiss } from "../app/lib/light-dismiss.ts";

// The search drawer on a phone: against the right edge, with a strip of page showing on the left.
const BOX = { left: 62, top: 0, right: 414, bottom: 800 };
const INSIDE = { clientX: 200, clientY: 300 };
const BACKDROP = { clientX: 20, clientY: 300 };

type Point = typeof INSIDE;

class FakeDialog {
  open = true;
  attributes: Record<string, string>;
  constructor(attributes: Record<string, string> = lightDismiss) {
    this.attributes = attributes;
  }
  hasAttribute(name: string) {
    return name in this.attributes;
  }
  getBoundingClientRect() {
    return BOX;
  }
  close() {
    this.open = false;
  }
}
Object.assign(globalThis, { HTMLDialogElement: FakeDialog });

/** A document that is listening, and a way to send it events. */
function listen() {
  const doc = new EventTarget();
  const stop = listenForLightDismiss(doc as Document);
  /** Sends an event; returns it, so a test can see whether it was swallowed. */
  const send = (type: string, target: object, facts: object = {}) => {
    const event = new Event(type, { cancelable: true });
    const all = { isPrimary: true, button: 0, detail: 1, timeStamp: 1000, ...facts, target };
    for (const [key, value] of Object.entries(all)) Object.defineProperty(event, key, { value });
    doc.dispatchEvent(event);
    return event;
  };
  return { send, stop };
}

/** Presses at `from` and lets go at `to`; returns whether the dialog closed. */
function press(from: Point, to: Point, { target = {}, button = 0 } = {}): boolean {
  const { send } = listen();
  const dialog = new FakeDialog();
  const on = Object.keys(target).length > 0 ? target : dialog;
  send("pointerdown", on, { ...from, button });
  send("pointerup", on, { ...to, button });
  return !dialog.open;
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

test("a press inside the dialog, on something in it, or with the right button doesn't", () => {
  assert.equal(press(INSIDE, INSIDE), false);
  assert.equal(press(BACKDROP, BACKDROP, { target: { tagName: "A" } }), false);
  assert.equal(press(BACKDROP, BACKDROP, { button: 2 }), false);
});

test("a drag from inside to the backdrop, or back, doesn't close it", () => {
  assert.equal(press(INSIDE, BACKDROP), false);
  assert.equal(press(BACKDROP, INSIDE), false);
});

test("a swipe on the backdrop doesn't close it, but a tap that wobbles does", () => {
  assert.equal(press(BACKDROP, { ...BACKDROP, clientY: 200 }), false);
  assert.equal(press(BACKDROP, { ...BACKDROP, clientY: 305 }), true);
});

test("a press that turned into a scroll doesn't close it", () => {
  const { send } = listen();
  const dialog = new FakeDialog();
  send("pointerdown", dialog, BACKDROP);
  send("pointercancel", dialog, BACKDROP);
  send("pointerup", dialog, BACKDROP);
  assert.equal(dialog.open, true);
});

test("a dialog without lightDismiss is left alone", () => {
  const { send } = listen();
  const dialog = new FakeDialog({});
  send("pointerdown", dialog, BACKDROP);
  send("pointerup", dialog, BACKDROP);
  assert.equal(dialog.open, true);
});

test("the rest of the press that closed it doesn't reach the page underneath", () => {
  const { send } = listen();
  const dialog = new FakeDialog();
  const link = { tagName: "A" };
  send("pointerdown", dialog, BACKDROP);
  send("pointerup", dialog, BACKDROP);
  // Cancelling touchend is what stops the browser making hover events from a tap.
  assert.equal(send("touchend", dialog, { detail: 0, timeStamp: 1001 }).defaultPrevented, true);
  for (const type of ["mousedown", "mouseup", "click"]) {
    assert.equal(send(type, link, { timeStamp: 1010 }).defaultPrevented, true, type);
  }
});

test("the next press, a late click and a keyboard click all work", () => {
  const { send } = listen();
  const dialog = new FakeDialog();
  const link = { tagName: "A" };
  send("pointerdown", dialog, BACKDROP);
  send("pointerup", dialog, BACKDROP);
  assert.equal(send("click", link, { detail: 0, timeStamp: 1010 }).defaultPrevented, false);
  assert.equal(send("click", link, { timeStamp: 2100 }).defaultPrevented, false);
  send("pointerdown", link, { ...BACKDROP, timeStamp: 1100 });
  assert.equal(send("click", link, { timeStamp: 1150 }).defaultPrevented, false);
});

test("a click after a press inside isn't swallowed", () => {
  const { send } = listen();
  const dialog = new FakeDialog();
  send("pointerdown", dialog, INSIDE);
  send("pointerup", dialog, INSIDE);
  assert.equal(send("touchend", dialog, { detail: 0 }).defaultPrevented, false);
  assert.equal(send("click", dialog, INSIDE).defaultPrevented, false);
});

test("it stops listening when told to", () => {
  const { send, stop } = listen();
  const dialog = new FakeDialog();
  stop();
  send("pointerdown", dialog, BACKDROP);
  send("pointerup", dialog, BACKDROP);
  assert.equal(dialog.open, true);
});
