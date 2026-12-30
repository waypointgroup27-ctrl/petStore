// Keeps the page still behind an open dialog on touch screens. `overflow: hidden` on the body
// (app.css) does it in desktop browsers, but Safari on iPhone still scrolled the page when a finger
// moved on part of a dialog that doesn't scroll, such as a cart with two items in it.
import { useEffect } from "react";

type Axis = "x" | "y";

function scrollsAlong(element: Element, axis: Axis): boolean {
  const style = getComputedStyle(element);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  if (overflow !== "auto" && overflow !== "scroll") return false;
  return axis === "y"
    ? element.scrollHeight > element.clientHeight
    : element.scrollWidth > element.clientWidth;
}

/** Whether something between `target` and `dialog`, both included, can scroll along `axis`. */
export function scrollsInside(target: Element, dialog: Element, axis: Axis): boolean {
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (scrollsAlong(element, axis)) return true;
    if (element === dialog) return false;
  }
  return false;
}

/** The price slider's handles follow the finger, and long text in a field is dragged along. */
function handlesDrags(target: Element): boolean {
  if (target.matches("input[type=range]")) return true;
  return target.matches("input, textarea") && target.scrollWidth > target.clientWidth;
}

/**
 * Stops finger movements in the open dialog, or on its backdrop, from scrolling the page. Lists
 * inside it still scroll; they need `overscroll-contain`, which stops them passing the scroll on at
 * their ends. Listens on the document, because browsers don't wait for a listener on the dialog when
 * the finger is on its backdrop, so call this only while the dialog is open: the rest of the time,
 * scrolling the page shouldn't wait for a script.
 */
export function lockTouchScroll(dialog: Element): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const doc = dialog.ownerDocument;
  let start: { x: number; y: number } | null = null;
  // Decided on a finger's first movement and kept until it lifts.
  let blocked: boolean | null = null;

  doc.addEventListener(
    "touchstart",
    (event) => {
      const [touch] = event.touches;
      start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      blocked = null;
    },
    { signal, passive: true },
  );
  doc.addEventListener(
    "touchmove",
    (event) => {
      // Two fingers zoom, and one finger pans a page that's zoomed in (WCAG 1.4.4).
      if (!start || event.touches.length > 1 || (window.visualViewport?.scale ?? 1) > 1) return;
      const { target } = event;
      if (!(target instanceof Element) || !dialog.contains(target)) return;
      if (blocked === null) {
        const [touch] = event.touches;
        const across = Math.abs(touch.clientX - start.x) > Math.abs(touch.clientY - start.y);
        // A list that scrolls keeps every swipe, so a wobbly start doesn't stop it. Only a row of
        // photos in a sheet that doesn't scroll depends on the direction.
        blocked =
          !handlesDrags(target) &&
          !scrollsInside(target, dialog, "y") &&
          !(across && scrollsInside(target, dialog, "x"));
      }
      if (blocked && event.cancelable) event.preventDefault();
    },
    { signal, passive: false },
  );
  return () => listeners.abort();
}

/** Runs `lockTouchScroll` whenever the dialog with this id is open. */
export function useTouchScrollLock(id: string): void {
  useEffect(() => {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    let unlock: (() => void) | null = null;
    const update = () => {
      unlock?.();
      unlock = dialog.hasAttribute("open") ? lockTouchScroll(dialog) : null;
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(dialog, { attributeFilter: ["open"] });
    return () => {
      observer.disconnect();
      unlock?.();
    };
  }, [id]);
}
