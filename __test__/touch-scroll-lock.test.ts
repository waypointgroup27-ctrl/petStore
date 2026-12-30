// Keeping the page still behind an open dialog on touch screens (app/lib/touch-scroll-lock.ts).
import assert from "node:assert/strict";
import test from "node:test";

import { lockTouchScroll } from "../app/lib/touch-scroll-lock.ts";

const doc = new EventTarget();

type Sizes = { overflowX?: string; overflowY?: string; content?: number; tag?: string };

/** An element 100px square, holding `content` px both ways. */
class FakeElement extends EventTarget {
  parentElement: FakeElement | null;
  sizes: Sizes;
  ownerDocument = doc;
  clientHeight = 100;
  clientWidth = 100;
  constructor(parent: FakeElement | null, sizes: Sizes = {}) {
    super();
    this.parentElement = parent;
    this.sizes = sizes;
  }
  contains(other: FakeElement) {
    for (let element: FakeElement | null = other; element; element = element.parentElement)
      if (element === this) return true;
    return false;
  }
  get scrollHeight() {
    return this.sizes.content ?? 100;
  }
  get scrollWidth() {
    return this.sizes.content ?? 100;
  }
  matches(selector: string) {
    return selector.split(", ").includes(this.sizes.tag ?? "div");
  }
}
const viewport = { scale: 1 };
Object.assign(globalThis, {
  Element: FakeElement,
  window: { visualViewport: viewport },
  getComputedStyle: ({ sizes }: FakeElement) => ({
    overflowX: sizes.overflowX ?? "visible",
    overflowY: sizes.overflowY ?? "visible",
  }),
});

/** Moves a finger from 50,50 through `points`; returns whether each movement was stopped. */
function swipe(target: FakeElement, points: [number, number][], fingers = 1) {
  const send = (type: string, [clientX, clientY]: [number, number]) => {
    const event = new Event(type, { cancelable: true });
    const touches = Array.from({ length: fingers }, () => ({ clientX, clientY }));
    Object.defineProperty(event, "touches", { value: touches });
    Object.defineProperty(event, "target", { value: target });
    doc.dispatchEvent(event);
    return event.defaultPrevented;
  };
  send("touchstart", [50, 50]);
  return points.map((point) => send("touchmove", point));
}

function setUp(sizes?: Sizes) {
  const dialog = new FakeElement(null);
  const list = new FakeElement(dialog, sizes);
  const stop = lockTouchScroll(dialog as unknown as Element);
  return { dialog, item: new FakeElement(list), stop };
}

test("a finger on a dialog that doesn't scroll, or on its backdrop, doesn't move the page", () => {
  const { dialog, item, stop } = setUp({ overflowY: "auto" });
  assert.deepEqual(
    swipe(item, [
      [50, 20],
      [50, 0],
    ]),
    [true, true],
  );
  assert.deepEqual(swipe(dialog, [[50, 80]]), [true]);
  stop();
  assert.deepEqual(swipe(item, [[50, 20]]), [false]);
});

test("a list with more than fits keeps scrolling, however the swipe starts", () => {
  const { item } = setUp({ overflowY: "auto", content: 500 });
  assert.deepEqual(swipe(item, [[50, 20]]), [false]);
  assert.deepEqual(swipe(item, [[20, 50]]), [false]);
});

test("long text in a field can be dragged along, but a short field doesn't move the page", () => {
  const { dialog } = setUp();
  const long = new FakeElement(dialog, { tag: "input", content: 500 });
  const short = new FakeElement(dialog, { tag: "input" });
  assert.deepEqual(swipe(long, [[20, 50]]), [false]);
  assert.deepEqual(swipe(short, [[50, 20]]), [true]);
});

test("a row of photos scrolls sideways, and the first movement decides for the whole swipe", () => {
  const { item } = setUp({ overflowX: "auto", content: 500 });
  assert.deepEqual(
    swipe(item, [
      [20, 50],
      [10, 0],
    ]),
    [false, false],
  );
  assert.deepEqual(
    swipe(item, [
      [50, 20],
      [0, 20],
    ]),
    [true, true],
  );
});

test("the price slider, pinching and moving round a zoomed page still work", () => {
  const { dialog, item } = setUp();
  const slider = new FakeElement(dialog, { tag: "input[type=range]" });
  assert.deepEqual(swipe(slider, [[80, 50]]), [false]);
  assert.deepEqual(swipe(item, [[50, 20]], 2), [false]);
  viewport.scale = 2;
  assert.deepEqual(swipe(item, [[50, 20]]), [false]);
  viewport.scale = 1;
});
