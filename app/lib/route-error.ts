// What an error page says: the page doesn't exist, the shopper is offline, or the shop couldn't
// answer. Used by the route error boundary (`components/NotFound.tsx`) and the root one
// (`root.tsx`). The copy lives here, not in Shopify admin.
import { useSyncExternalStore } from "react";
import { isRouteErrorResponse } from "react-router";

/** The three cases an error page tells apart. */
export type RouteErrorKind = "not-found" | "offline" | "unavailable";

/**
 * Which error page to show. `online` is `navigator.onLine`: `false` is reliable, `true` doesn't
 * prove a connection, so a failure while "online" is "unavailable".
 *
 * A 404 wins even offline: the server answered, so the page really doesn't exist.
 */
export function routeErrorKind(error: unknown, online: boolean): RouteErrorKind {
  if (isRouteErrorResponse(error) && error.status === 404) return "not-found";
  return online ? "unavailable" : "offline";
}

/** An error page's heading, its explanation, and whether trying again could help. */
export type RouteErrorCopy = { title: string; message: string; canRetry: boolean };

/** UK English copy for each kind of error page. */
export const ROUTE_ERROR_COPY = {
  "not-found": {
    title: "Page not found",
    message: "The page you were looking for has moved or no longer exists.",
    canRetry: false,
  },
  offline: {
    title: "You're offline",
    message:
      "This page couldn't load because your device is offline. Check your connection, then try again.",
    canRetry: true,
  },
  unavailable: {
    title: "Something went wrong",
    message: "We couldn't load this page just now. Please try again in a moment.",
    canRetry: true,
  },
} as const satisfies Record<RouteErrorKind, RouteErrorCopy>;

// Set when Try again is pressed, read by the root layout after the next navigation (see
// `takeRetryFocus`). Module state, not React state: the error page that sets it is gone by then.
let retryPressed = false;

/** Notes that Try again was pressed, so a successful retry can move focus to the new page. */
export function noteRetry(): void {
  retryPressed = true;
}

/**
 * True once after Try again was pressed. `usePageFocus` (`lib/page-focus.ts`) calls it after each
 * navigation: if the retry worked, the error page and its focused link are gone, focus has fallen
 * to <body>, and the new page's heading should take it.
 */
export function takeRetryFocus(): boolean {
  const pressed = retryPressed;
  retryPressed = false;
  return pressed;
}

/** Said after Try again, when the page still couldn't load. */
export const STILL_FAILING_MESSAGE = "Still couldn't load this page.";

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * `navigator.onLine`, kept up to date. It reads `true` on the server and while hydrating, so a
 * server-rendered error page hydrates without a mismatch; React then re-renders with the
 * browser's real value.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );
}
