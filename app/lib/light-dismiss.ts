// A press outside a dialog closes it. `closedby="any"` asks the browser to do that, but Safari
// doesn't support it, so these handlers do the same. Where it is supported the browser
// closes the dialog first, and they find nothing to do.
import type { MouseEvent, PointerEvent } from "react";

type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
type Point = { clientX: number; clientY: number };

/** Whether a point is outside the dialog's box, so on its backdrop. */
export function isOutside(box: Box, { clientX, clientY }: Point): boolean {
  return clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom;
}

/** A press on the backdrop is dispatched on the dialog itself, never on something inside it. */
function isOnBackdrop(event: MouseEvent<HTMLDialogElement>): boolean {
  return (
    event.target === event.currentTarget &&
    isOutside(event.currentTarget.getBoundingClientRect(), event)
  );
}

// Where the current press began. Selecting text, or dragging a sheet, can start inside the dialog
// and end on the backdrop; that mustn't close it.
let pressBeganOutside = false;

/** Spread onto a modal `<dialog>`. */
export const lightDismiss = {
  closedby: "any",
  onPointerDown(event: PointerEvent<HTMLDialogElement>) {
    pressBeganOutside = isOnBackdrop(event);
  },
  onClick(event: MouseEvent<HTMLDialogElement>) {
    const dismiss = pressBeganOutside && isOnBackdrop(event);
    pressBeganOutside = false;
    if (dismiss && event.currentTarget.open) event.currentTarget.close();
  },
} as const;
