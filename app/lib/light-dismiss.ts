// A press outside a dialog closes it, and does nothing else. The browser's own `closedby="any"`
// isn't used: WebKit (Safari) closes the dialog as the finger lifts, then sends the rest of the tap
// to whatever was underneath, so a tap beside the menu closed it and opened the cart.
// The listeners are on the document, not the dialogs: NVDA says "clickable" on the way into an
// element with a click handler.

type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
type Point = { clientX: number; clientY: number };

/** How long after a press closes a dialog its leftover mouse events can still arrive. */
const LEFTOVER_MS = 1000;

/** A finger that moves further than this is swiping, not tapping. */
const TAP_MOVEMENT = 10;

const LEFTOVER_EVENTS = ["mousedown", "mouseup", "click"] as const;

/** Spread onto a modal `<dialog>` that a press outside should close. */
export const lightDismiss = { "data-light-dismiss": "" } as const;

/** Whether a point is outside the dialog's box, so on its backdrop. */
export function isOutside(box: Box, { clientX, clientY }: Point): boolean {
  return clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom;
}

/**
 * The open dialog whose backdrop this event is on, if any. A press on the backdrop is dispatched
 * on the dialog itself, never on something inside it.
 */
function backdropOwner(event: PointerEvent): HTMLDialogElement | null {
  const { target } = event;
  if (!(target instanceof HTMLDialogElement) || !target.open) return null;
  if (!target.hasAttribute("data-light-dismiss")) return null;
  return isOutside(target.getBoundingClientRect(), event) ? target : null;
}

/** Closes `lightDismiss` dialogs on a press outside them. Returns a function that stops it. */
export function listenForLightDismiss(doc: Document): () => void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  // Selecting text, or dragging a sheet, can start inside the dialog and end on the backdrop. That
  // mustn't close it, so the press has to start outside too.
  let pressed: HTMLDialogElement | null = null;
  let pressedAt: Point = { clientX: 0, clientY: 0 };
  let dismissedAt: number | null = null;
  const isLeftover = (event: Event) =>
    dismissedAt !== null && event.timeStamp - dismissedAt <= LEFTOVER_MS;

  doc.addEventListener(
    "pointerdown",
    (event) => {
      dismissedAt = null;
      pressed = event.isPrimary && event.button === 0 ? backdropOwner(event) : null;
      pressedAt = { clientX: event.clientX, clientY: event.clientY };
    },
    options,
  );
  // The press became a scroll or a pinch.
  doc.addEventListener("pointercancel", () => (pressed = null), options);
  doc.addEventListener(
    "pointerup",
    (event) => {
      const dialog = pressed;
      pressed = null;
      if (!dialog || backdropOwner(event) !== dialog) return;
      // The page doesn't scroll behind a dialog (touch-scroll-lock.ts), so a swipe ends here too.
      const moved = Math.hypot(
        event.clientX - pressedAt.clientX,
        event.clientY - pressedAt.clientY,
      );
      if (moved > TAP_MOVEMENT) return;
      dismissedAt = event.timeStamp;
      dialog.close();
    },
    options,
  );
  // With the dialog gone, the rest of the press would land on the page: follow a link, open a menu
  // that opens on hover, or take the focus that just went back to the opener. After a tap,
  // cancelling `touchend` stops the browser making any mouse events from it, hover included.
  doc.addEventListener(
    "touchend",
    (event) => {
      if (isLeftover(event)) event.preventDefault();
    },
    { ...options, passive: false },
  );
  for (const type of LEFTOVER_EVENTS) {
    doc.addEventListener(
      type,
      (event) => {
        // `detail` is 0 for a click from the keyboard or a script: never part of the press.
        if (event.detail === 0 || !isLeftover(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      options,
    );
  }
  return () => listeners.abort();
}
