// Where focus goes when a link changes the page (WCAG 2.4.3, 4.1.3). A link followed in the
// browser swaps the content without a page load, so nothing tells a screen reader, and focus
// falls to <body> with the content that held it. `usePageFocus` (called once, in root.tsx) moves
// focus to the new page's <h1>: that says where the shopper is, once, and Tab goes on from there.
// `pageFocusAction` holds the rules, without the DOM, so they're tested in Node.
// Nothing here is edited in Shopify admin.
import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";

import { announce } from "~/lib/live-announcer";
import { takeRetryFocus } from "~/lib/route-error";

const SEARCH_PATH = "/search";

/**
 * What makes a URL its own page: the path, and the words searched for. Everything else in the
 * query (filters, sort, a variant, Load more) and the hash change the page the shopper is on.
 */
export function pageKey({ pathname, search }: { pathname: string; search: string }): string {
  if (pathname !== SEARCH_PATH) return pathname;
  return `${pathname}?q=${new URLSearchParams(search).get("q") ?? ""}`;
}

/** What a navigation left behind. */
export type PageFocusFacts = {
  /** A different `pageKey` from before. False on the first load. */
  pageChanged: boolean;
  /** Try again was pressed on an error page (`takeRetryFocus`). */
  retried: boolean;
  /** A modal dialog is open, so the rest of the page can't take focus. */
  dialogOpen: boolean;
  /** The page is scrolled and its heading isn't in view: Back put the shopper where they were. */
  scrolledPastHeading: boolean;
  /**
   * - `lost`: on <body>.
   * - `followed-link`: still on the link that was followed, in the new page's content and in view,
   *   such as a category tile.
   * - `product-option`: the same, on an option that's another product. Its own message says so.
   * - `error-page`: the error page has just taken it (`RouteErrorBoundary`).
   * - `elsewhere`: anywhere else, such as a header link, which stays when the page changes.
   */
  focus: "lost" | "followed-link" | "product-option" | "error-page" | "elsewhere";
};

/** Move focus to the page's heading, say its title and leave focus alone, or do nothing. */
export type PageFocusAction = "heading" | "announce" | "none";

/** What to do after a navigation. One action only, so the new page is never announced twice. */
export function pageFocusAction(facts: PageFocusFacts): PageFocusAction {
  // The error page and its focused link are gone, and the page that failed is here.
  if (!facts.pageChanged) return facts.retried && facts.focus === "lost" ? "heading" : "none";
  if (facts.focus === "error-page" || facts.focus === "product-option") return "none";
  if (facts.dialogOpen || facts.scrolledPastHeading || facts.focus === "followed-link") {
    return "announce";
  }
  return "heading";
}

function inView(element: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  return top >= 0 && bottom <= window.innerHeight;
}

function focusPlace(main: HTMLElement | null, before: Element | null, back: boolean) {
  const focused = document.activeElement;
  if (!focused || focused === document.body) return "lost";
  // Focus can also be left on <main>, by a click on its text. Only a new arrival is the error page.
  if (focused === main && focused !== before) return "error-page";
  const followed =
    !back &&
    main?.contains(focused) &&
    focused instanceof HTMLAnchorElement &&
    focused.pathname === window.location.pathname &&
    inView(focused);
  if (!followed) return "elsewhere";
  return focused.closest("[data-product-form]") ? "product-option" : "followed-link";
}

/** Focuses the heading without scrolling: ScrollRestoration has already put the page in place. */
function focusHeading(heading: HTMLElement, usedPointer: boolean) {
  // Not a tab stop. An <h1> can't take focus without it.
  if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
  // Pages of one route share the element, and focusing it again would say nothing.
  if (document.activeElement === heading) heading.blur();
  // Safari doesn't focus a clicked link, and draws the ring when nothing had focus before.
  // (`focusVisible` isn't in TypeScript's FocusOptions yet.)
  const options: FocusOptions & { focusVisible?: boolean } = { preventScroll: true };
  if (usedPointer) options.focusVisible = false;
  heading.focus(options);
}

/** Applies `pageFocusAction` after every navigation. Call it once, in the root. */
export function usePageFocus() {
  const location = useLocation();
  const back = useNavigationType() === "POP";
  const page = pageKey(location);
  const shownPage = useRef(page);
  const focusBefore = useRef<Element | null>(null);
  const usedPointer = useRef(false);

  useEffect(() => {
    const onPointer = () => (usedPointer.current = true);
    const onKey = () => (usedPointer.current = false);
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);

  // Before any effect moves focus: the error page's runs before this hook's own effect.
  useLayoutEffect(() => {
    focusBefore.current = document.activeElement;
  }, [location.key]);

  useEffect(() => {
    const pageChanged = shownPage.current !== page;
    shownPage.current = page;
    // Back leaves the cart, search and menu open over the page it goes to. Links close them.
    if (pageChanged && back) {
      for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
        dialog.close();
      }
    }

    const main = document.getElementById("main-content");
    const heading = main?.querySelector("h1") ?? main;
    const action = pageFocusAction({
      pageChanged,
      retried: takeRetryFocus(),
      dialogOpen: document.querySelector("dialog[open]") !== null,
      scrolledPastHeading: window.scrollY > 0 && heading !== null && !inView(heading),
      focus: focusPlace(main, focusBefore.current, back),
    });
    if (action === "heading" && heading) focusHeading(heading, usedPointer.current);
    if (action === "announce") announce(document.title);
  }, [location.key, page, back]);
}
