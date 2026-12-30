// Loads parts of the layout that start closed (search, quick add) or empty (the cart's Shop Pay
// button) after the page has been drawn, so their code isn't in every page's first download.
import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";

import { whenIdle } from "~/lib/when-idle";

/**
 * React's `lazy`, for a part the page works without: if its code can't load (offline, say),
 * nothing is drawn, where `lazy` alone would replace the page with an error. So whatever opens the
 * part must work without it: the search and quick add buttons are links to a page.
 */
export function lazyPart<Props>(load: () => Promise<ComponentType<Props>>) {
  return lazy(() =>
    load().then(
      (component) => ({ default: component }),
      () => ({ default: (() => null) as ComponentType<Props> }),
    ),
  );
}

/** Draws its `lazyPart` once the browser is idle, and `fallback` until its code has loaded. */
export function WhenIdle({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [idle, setIdle] = useState(false);
  useEffect(() => whenIdle(() => setIdle(true)), []);
  return idle ? <Suspense fallback={fallback}>{children}</Suspense> : fallback;
}
