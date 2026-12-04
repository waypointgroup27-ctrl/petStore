// Speaks short messages to screen readers through a polite live region, written to the region
// inside the open modal dialog when there is one. A modal makes the rest of the page inert, and
// screen readers ignore live regions there: NVDA with Chrome said nothing for a cart change made
// inside the open cart drawer while the message went to a region outside it.
//
// The timing follows what NVDA 2026.3 with Chrome did in testing (docs/accessibility.md §5.13):
// - it cuts speech short when focus moves, so a message waits until focus has settled;
// - it can drop the first change to a region in a dialog that has just opened, so the region
//   gets a silent change (an empty span) first;
// - it can ignore a region that is emptied and refilled moments apart, so the text is replaced
//   in one step, and a repeat of the same text is made to differ by a no-break space;
// - it can re-read an old message when focus comes back into the dialog, so the text is
//   cleared a few seconds after it was written.
// Nothing here is edited in Shopify admin. The regions are `LiveAnnouncer` components.

/** Marks a region `announce` may write to (`components/LiveAnnouncer.tsx`). */
export const LIVE_ANNOUNCER_ATTRIBUTE = "data-live-announcer";

/** How long a message waits for focus to settle, in milliseconds. */
export const ANNOUNCE_SETTLE_MS = 1_000;
/** How long after a silent change, in a region that wasn't ready, the message is written. */
export const ANNOUNCE_PRIME_MS = 250;
/** How long a message stays in its region before it's cleared. */
export const ANNOUNCE_CLEAR_MS = 3_000;

/**
 * `message`, made to differ from the same message just before it: with `repeat`, it ends in a
 * no-break space, which isn't read. A live region whose text doesn't change isn't read again.
 */
export function markRepeat(message: string, repeat: boolean): string {
  return repeat ? `${message}\u00a0` : message;
}

/** The parts of a live region the announcer touches. `N` is the silent node's type. */
export type AnnouncerRegion<N> = { textContent: string | null; append(node: N): void };

type Timer = unknown;

/** What an announcer needs from its environment, so it can run without a DOM in tests. */
export type AnnouncerEnvironment<N> = {
  /** The region to write to now: inside the open modal dialog, else the page's own. */
  findRegion: () => AnnouncerRegion<N> | null;
  /** A node whose insertion changes the region without adding words. */
  silentNode: () => N;
  setTimer: (callback: () => void, ms: number) => Timer;
  clearTimer: (timer: Timer) => void;
};

/**
 * Builds an `announce(message)` function. A new message cancels one still waiting to be
 * written, but every written message is still cleared on time, wherever it went. It never throws
 * when no region exists (the message is simply not spoken).
 */
export function createAnnouncer<N>(env: AnnouncerEnvironment<N>) {
  let waiting: Timer[] = [];
  const wait = (callback: () => void, ms: number) => {
    waiting.push(env.setTimer(callback, ms));
  };

  // Only an empty region is primed: a silent change to one still holding the last message could
  // make a screen reader read that message again (the region is aria-atomic).
  const prime = (region: AnnouncerRegion<N> | null) => {
    if (region && !region.textContent) region.append(env.silentNode());
  };

  const write = (region: AnnouncerRegion<N>, message: string) => {
    const text = markRepeat(message, region.textContent === message);
    region.textContent = text;
    env.setTimer(() => {
      if (region.textContent === text) region.textContent = "";
    }, ANNOUNCE_CLEAR_MS);
  };

  return function announce(message: string): void {
    for (const timer of waiting) env.clearTimer(timer);
    waiting = [];
    const primed = env.findRegion();
    prime(primed);
    wait(() => {
      const region = env.findRegion();
      if (!region) return;
      if (region === primed) {
        write(region, message);
        return;
      }
      // A dialog opened while the message waited: prime its region too, then write.
      prime(region);
      wait(() => write(region, message), ANNOUNCE_PRIME_MS);
    }, ANNOUNCE_SETTLE_MS);
  };
}

function findDocumentRegion(): HTMLElement | null {
  const selector = `[${LIVE_ANNOUNCER_ATTRIBUTE}]`;
  const inDialog = document.querySelector<HTMLElement>(`dialog[open] ${selector}`);
  if (inDialog) return inDialog;
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (region) => !region.closest("dialog"),
    ) ?? null
  );
}

let documentAnnouncer: ((message: string) => void) | null = null;

/**
 * Speaks `message` to screen-reader users, politely, from the region inside the open modal dialog
 * if there is one, else from the page's region. Does nothing on the server.
 */
export function announce(message: string): void {
  if (typeof document === "undefined") return;
  documentAnnouncer ??= createAnnouncer<HTMLSpanElement>({
    findRegion: findDocumentRegion,
    silentNode: () => document.createElement("span"),
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (timer) => {
      if (typeof timer === "number") window.clearTimeout(timer);
    },
  });
  documentAnnouncer(message);
}
