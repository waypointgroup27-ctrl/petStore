// A modal sheet that rises from the bottom of the screen: the filters and quick add. The bar at
// the top can be dragged down to close the sheet or up to make it taller. Dragging is never the
// only way (WCAG 2.5.7): the bar is also a button that changes the height, and there's a Close
// button. The box and its motion are `.drawer-bottom` in app.css.
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { sheetRelease } from "~/lib/bottom-sheet";
import { closeDialog } from "~/lib/cart-drawer";
import { lightDismiss } from "~/lib/light-dismiss";
import { useTouchScrollLock } from "~/lib/touch-scroll-lock";

import { CloseIcon } from "./Icons";

// Movement below this is a tap on the bar, not a drag.
const DRAG_START = 4;

type Drag = {
  pointerId: number;
  /** Stops listening for the pointer. */
  listeners: AbortController;
  startY: number;
  height: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moving: boolean;
};

export function BottomSheet({
  id,
  title,
  className = "",
  children,
  footer,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
  /** Stays in view below the scrolling content. */
  footer?: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const drag = useRef<Drag | null>(null);
  // A drag that starts on the bar ends with a click on it, which mustn't also change the height.
  const justDragged = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const titleId = `${id}-title`;
  useTouchScrollLock(id);

  // Browsers put focus on a dialog's first control, which drew a focus ring on it after a tap.
  // Focus the heading instead: it says where you are, and Tab goes on to the controls. The
  // attribute is set here because React's autoFocus only focuses on mount. The listener covers
  // browsers that ignore it, and is native because React doesn't attach onToggle to a dialog
  // that came in the server's HTML.
  useEffect(() => {
    const dialog = dialogRef.current;
    const heading = titleRef.current;
    if (!dialog || !heading) return;
    heading.setAttribute("autofocus", "");
    const focusHeading = () => {
      if (dialog.open) heading.focus({ preventScroll: true });
    };
    dialog.addEventListener("toggle", focusHeading);
    return () => dialog.removeEventListener("toggle", focusHeading);
  }, []);

  function clearDragStyles() {
    const style = dialogRef.current?.style;
    if (!style) return;
    for (const name of ["transition", "transform", "height", "max-height"]) {
      style.removeProperty(name);
    }
  }

  /** Ends the drag, however it ended, and lets go of the pointer. */
  function stopDrag() {
    drag.current?.listeners.abort();
    drag.current = null;
  }

  function cancelDrag() {
    stopDrag();
    clearDragStyles();
    forgetDragSoon();
  }

  /**
   * The click that ends a drag, if any, comes before this runs. Later clicks, such as Enter on the
   * bar, are real ones.
   */
  function forgetDragSoon() {
    window.setTimeout(() => {
      justDragged.current = false;
    });
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    justDragged.current = false;
    const onClose = event.target instanceof Element && event.target.closest("[data-sheet-close]");
    if (event.button !== 0 || !event.isPrimary || onClose || !dialogRef.current) return;
    stopDrag();
    const listeners = new AbortController();
    drag.current = {
      pointerId: event.pointerId,
      listeners,
      startY: event.clientY,
      height: dialogRef.current.offsetHeight,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      moving: false,
    };
    // On the window, because a quick flick with a mouse leaves the bar before its first move.
    const { signal } = listeners;
    window.addEventListener("pointermove", onPointerMove, { signal });
    window.addEventListener("pointerup", onPointerUp, { signal });
    window.addEventListener("pointercancel", onPointerCancel, { signal });
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId === drag.current?.pointerId) cancelDrag();
  }

  function onPointerMove(event: PointerEvent) {
    const current = drag.current;
    const dialog = dialogRef.current;
    if (!current || !dialog || event.pointerId !== current.pointerId) return;
    // Let go outside the window, where no release is reported.
    if (event.buttons === 0) {
      cancelDrag();
      return;
    }
    const distance = event.clientY - current.startY;
    if (!current.moving) {
      if (Math.abs(distance) < DRAG_START) return;
      current.moving = true;
      justDragged.current = true;
      dialog.style.transition = "none";
    }
    const elapsed = event.timeStamp - current.lastTime;
    if (elapsed > 0) current.velocity = (event.clientY - current.lastY) / elapsed;
    current.lastY = event.clientY;
    current.lastTime = event.timeStamp;

    // Down moves the sheet; up stretches it, so no gap opens below it.
    dialog.style.transform = `translateY(${Math.max(0, distance)}px)`;
    if (distance < 0 && !expanded) {
      dialog.style.maxHeight = "94dvh";
      dialog.style.height = `${current.height - distance}px`;
    } else {
      dialog.style.removeProperty("height");
      dialog.style.removeProperty("max-height");
    }
  }

  function onPointerUp(event: PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    stopDrag();
    if (!current.moving) return;
    forgetDragSoon();
    const release = sheetRelease({
      distance: event.clientY - current.startY,
      velocity: current.velocity,
      pause: event.timeStamp - current.lastTime,
      height: current.height,
      expanded,
    });
    // The new height must be on the element before the drag's own styles go, or the sheet jumps.
    if (release === "expand") flushSync(() => setExpanded(true));
    if (release === "collapse") flushSync(() => setExpanded(false));
    clearDragStyles();
    if (release === "close") closeDialog(id);
  }

  // The listeners are on the window, so they'd outlive the sheet.
  useEffect(() => () => drag.current?.listeners.abort(), []);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      className={`drawer-bottom bg-surface text-on-surface ${className}`}
      aria-labelledby={titleId}
      data-expanded={expanded || undefined}
      {...lightDismiss}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        // Escape can close the sheet in the middle of a drag.
        cancelDrag();
        setExpanded(false);
      }}
    >
      <div className="sheet-column flex h-full max-h-[inherit] flex-col">
        <div
          className="relative flex shrink-0 cursor-grab touch-none items-center gap-2 ps-4 pe-2 pt-7 pb-1 select-none active:cursor-grabbing"
          data-sheet-handle
          onPointerDown={onPointerDown}
        >
          {/* The focus ring is on the bar: around the whole target it would cross the title. */}
          <button
            type="button"
            className="group outline-none absolute start-1/2 top-1 inline-flex h-11 w-20 -translate-x-1/2 cursor-[inherit] items-start justify-center rounded-sm pt-2"
            aria-label={expanded ? "Make panel shorter" : "Make panel taller"}
            onClick={(event) => {
              // `detail` counts pointer clicks, so it's 0 for Enter and Space: never the drag's.
              const endsDrag = justDragged.current && event.detail > 0;
              justDragged.current = false;
              if (!endsDrag) setExpanded(!expanded);
            }}
          >
            <span
              aria-hidden="true"
              className="bg-border-control group-focus-visible:outline-accent h-[0.3125rem] w-10 rounded-full group-focus-visible:outline-2 group-focus-visible:outline-offset-2 forced-colors:bg-[CanvasText]"
            />
          </button>
          {/* Takes focus on opening, so it isn't a control and draws no ring. */}
          <h2
            ref={titleRef}
            id={titleId}
            tabIndex={-1}
            className="text-on-surface min-w-0 flex-1 text-lg leading-snug font-medium wrap-anywhere outline-none"
          >
            {title}
          </h2>
          {/* Inset from the sheet's edge, which would cut off its focus ring. */}
          <button
            type="button"
            commandfor={id}
            command="close"
            data-sheet-close
            className="button-icon inline-flex size-icon-target shrink-0 cursor-pointer items-center justify-center rounded motion-safe:transition-[color,background-color,opacity,transform] motion-safe:active:scale-[0.97]"
            aria-label="Close"
            onClick={() => closeDialog(id)}
          >
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-content min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {children}
        </div>
        {footer ? <div className="border-border shrink-0 border-t p-4">{footer}</div> : null}
      </div>
    </dialog>
  );
}
