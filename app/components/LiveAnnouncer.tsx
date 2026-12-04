// A visually hidden polite live region that `announce` (`lib/live-announcer.ts`) writes to.
// The root layout has one for the page; each modal dialog that announces has its own inside,
// because a modal makes the page's region inert. Nothing here is edited in Shopify admin.

import { LIVE_ANNOUNCER_ATTRIBUTE } from "~/lib/live-announcer";

/**
 * Renders the empty region. `announce` writes to it directly; React never renders children
 * here, so it doesn't overwrite them.
 */
export function LiveAnnouncer() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      {...{ [LIVE_ANNOUNCER_ATTRIBUTE]: "" }}
    />
  );
}
