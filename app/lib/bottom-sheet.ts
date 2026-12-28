// What a bottom sheet (`components/BottomSheet.tsx`) does when a drag on its handle ends. Kept
// apart from the component so it can be tested. Nothing here is edited in Shopify admin.

/** How a drag ended. Distances are CSS pixels, down is positive. */
export type SheetDrag = {
  /** How far the finger moved from where it started. */
  distance: number;
  /** Speed at release, in pixels per millisecond. */
  velocity: number;
  /** How long the finger was still before it let go, in milliseconds. */
  pause: number;
  /** The sheet's height when the drag started. */
  height: number;
  /** Whether the sheet was at its full height. */
  expanded: boolean;
};

export type SheetRelease = "close" | "collapse" | "expand" | "stay";

// A drag shorter than this is a wobble or a tap, so nothing changes.
const SMALLEST_DRAG = 40;
// Faster than this counts as a flick, however short.
const FLICK = 0.5;
// Holding still for longer than this before letting go isn't a flick.
const LONGEST_PAUSE = 100;

/**
 * Up makes the sheet taller. Down closes it once dragged a third of its height or flicked. A
 * full-height sheet dragged down goes back to its usual height first, unless pulled past halfway.
 */
export function sheetRelease({
  distance,
  velocity,
  pause,
  height,
  expanded,
}: SheetDrag): SheetRelease {
  if (Math.abs(distance) < SMALLEST_DRAG) return "stay";
  if (distance < 0) return expanded ? "stay" : "expand";
  if (expanded) return distance > height / 2 ? "close" : "collapse";
  const flicked = velocity > FLICK && pause <= LONGEST_PAUSE;
  return distance > height / 3 || flicked ? "close" : "stay";
}
