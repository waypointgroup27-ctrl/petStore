// Puts work off until the page has been drawn. `components/WhenIdle.tsx` uses it to load the parts of
// the layout that start closed.

/** The longest a busy page puts the work off. */
const IDLE_TIMEOUT_MS = 2000;

/**
 * Runs `task` when the browser is next idle, and returns a function that cancels it. Safari has no
 * `requestIdleCallback`, so there it runs shortly after.
 */
export function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback !== "function") {
    const timer = window.setTimeout(task, 200);
    return () => window.clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
  return () => window.cancelIdleCallback(handle);
}
