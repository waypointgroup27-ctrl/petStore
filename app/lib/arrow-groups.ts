// Arrow keys inside a group of like controls: the category row, option pills, photo thumbnails,
// filter chips and tiles. Mark the group's element with `data-arrow-group`; `useArrowGroups`
// (called once, in root.tsx) handles every marked group on the page.
// Tab still reaches every item, so the arrows are a shortcut and the tab order never changes.
// Moving focus never follows a link or ticks a box: Enter or Space does that.
import { useEffect } from "react";

// The attribute that marks a group: `<ul data-arrow-group>`.
const ARROW_GROUP_ATTRIBUTE = "data-arrow-group";

/** The controls the arrows move between. Text fields keep their arrows for the caret. */
const ITEM_SELECTOR = 'a[href], button:not([disabled]), input[type="checkbox"]:not([disabled])';

/** A box on screen; DOMRect fits, and plain objects keep the logic testable in Node. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** Keys this module handles. Anything else is left to the browser. */
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End";

const KEYS: ReadonlySet<string> = new Set<ArrowKey>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
]);

/** Whether `key` is one this module handles. */
export function isArrowKey(key: string): key is ArrowKey {
  return KEYS.has(key);
}

// Rows in a wrapping flex or grid share a top edge, give or take a rounding pixel.
const SAME_ROW = 2;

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
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowDown":
    case "ArrowUp":
      return nearestInNextRow(index, boxes, key === "ArrowDown" ? 1 : -1);
  }
}

function nearestInNextRow(index: number, boxes: readonly Box[], direction: 1 | -1): number {
  const from = boxes[index];
  const centre = (from.left + from.right) / 2;
  let best = -1;
  let bestRow = Infinity;
  let bestAcross = Infinity;
  boxes.forEach((box, candidate) => {
    // How far the candidate's row is from this one; zero or less means it's not in that direction.
    const row = direction === 1 ? box.top - from.top : from.top - box.top;
    if (candidate === index || row <= SAME_ROW) return;
    const across = Math.abs((box.left + box.right) / 2 - centre);
    const closerRow = row < bestRow - SAME_ROW;
    const sameRow = Math.abs(row - bestRow) <= SAME_ROW;
    if (closerRow || (sameRow && across < bestAcross)) {
      best = candidate;
      if (closerRow) bestRow = row;
      bestAcross = across;
    }
  });
  return best;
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
