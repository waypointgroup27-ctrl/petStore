// Arrow keys inside a group of like controls: the category row, option pills, photo thumbnails,
// filter chips and tiles. Mark the group's element with `data-arrow-group`; `useArrowGroups`
// (called once, in root.tsx) handles every marked group on the page.
// Tab still reaches every item, so the arrows are a shortcut and the tab order never changes.
// Moving focus never follows a link or ticks a box: Enter or Space does that.
import { useEffect } from "react";

// Shared by the lookup and the nested-group check, which must agree.
const ARROW_GROUP_ATTRIBUTE = "data-arrow-group";

/** The controls the arrows move between. Text fields keep their arrows for the caret. */
const ITEM_SELECTOR = 'a[href], button:not([disabled]), input[type="checkbox"]:not([disabled])';

/** A box on screen; DOMRect fits, and plain objects keep the logic testable in Node. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Keys this module handles. Home and End are left out on purpose: every item stays in the Tab
 * order, so focus sits on these links all the time, and Home and End must still scroll the page.
 */
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const KEYS: ReadonlySet<string> = new Set<ArrowKey>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

/** Whether `key` is one this module handles. */
export function isArrowKey(key: string): key is ArrowKey {
  return KEYS.has(key);
}

// Lets boxes that touch, or overlap by a rounding pixel, count as being above or below.
const EDGE_SLACK_PX = 2;

/**
 * Which item a key moves to from `index`, or -1 to leave the key alone.
 * Left and Right follow reading order and wrap, so they reach every item in a wrapped row or a
 * sideways scroller. Up and Down move to the nearest item in the row above or below, so they work
 * in grids and vertical lists, and do nothing in a single row (the page scrolls as usual).
 */
export function arrowTarget(key: ArrowKey, index: number, boxes: readonly Box[]): number {
  const count = boxes.length;
  if (count < 2 || index < 0 || index >= count) return -1;
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowDown":
    case "ArrowUp":
      return nearestInNextRow(index, boxes, key === "ArrowDown" ? 1 : -1);
  }
}

// A row is whatever overlaps, top to bottom, the nearest box that lies wholly above or below, so
// items of mixed height (a chip and a short text link, centred on one line) share a row.
function nearestInNextRow(index: number, boxes: readonly Box[], direction: 1 | -1): number {
  const from = boxes[index];
  const ahead = boxes
    .map((box, i) => ({ box, i }))
    .filter(({ box }) =>
      direction === 1
        ? box.top >= from.bottom - EDGE_SLACK_PX
        : box.bottom <= from.top + EDGE_SLACK_PX,
    );
  if (ahead.length === 0) return -1;
  const edge = (box: Box) => (direction === 1 ? box.top : -box.bottom);
  const nearest = ahead.reduce((a, b) => (edge(b.box) < edge(a.box) ? b : a)).box;
  const centre = (from.left + from.right) / 2;
  const across = (box: Box) => Math.abs((box.left + box.right) / 2 - centre);
  return ahead
    .filter(({ box }) => box.top < nearest.bottom && box.bottom > nearest.top)
    .reduce((a, b) => (across(b.box) < across(a.box) ? b : a)).i;
}

function isShown(element: HTMLElement) {
  return element.getClientRects().length > 0 && !element.closest("[inert]");
}

// A visually hidden checkbox is 1px wide, so measure its list item (or label) instead.
function boxOf(element: HTMLElement, group: Element): Box {
  const holder = element.closest("li, label");
  return (holder && group.contains(holder) ? holder : element).getBoundingClientRect();
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || !isArrowKey(event.key)) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const group = target.closest(`[${ARROW_GROUP_ATTRIBUTE}]`);
  if (!group) return;
  const items = [...group.querySelectorAll<HTMLElement>(ITEM_SELECTOR)].filter(
    // An item inside a nested group belongs to that group.
    (item) => isShown(item) && item.closest(`[${ARROW_GROUP_ATTRIBUTE}]`) === group,
  );
  const next = arrowTarget(
    event.key,
    items.indexOf(target),
    items.map((item) => boxOf(item, group)),
  );
  if (next < 0) return;
  event.preventDefault();
  items[next].focus();
}

/** Turns on arrow keys for every `data-arrow-group` on the page. Call it once, in the root. */
export function useArrowGroups() {
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
