// Counts how a page is used, in the shopper's browser: what came into view, what was pressed, how far
// down they went, how fast it was, what broke. One small batch of counts goes to the shop's own
// address (relay.server.ts) when they leave a page. The shop loads this file after the page is up,
// so it adds nothing to what a first visit waits for.
//
// It sets no cookie, gives nobody an ID and keeps no list of actions. What is kept in memory is only
// "already counted on this page view". Search words and anything typed are never read.
// A journey (journey.ts) is separate, and starts only after analytics cookies are accepted.
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

import { mayCount, onUsageChoice, usageChoice } from "./choice.ts";
import {
  cleanText,
  LIMITS,
  MAX_BODY_BYTES,
  type Device,
  type ErrorKind,
  type PageCount,
  type Step,
  type UsageBatch,
} from "./contract.ts";
import { forgetJourney, startJourney, type Journey } from "./journey.ts";
import {
  areaOf,
  areasIn,
  CONTROL_SELECTOR,
  countedPage,
  nameOf,
  pagePattern,
  productHandle,
  sectionName,
  type NameTable,
} from "./names.ts";

export const USAGE_PATH = "/api/usage";

/** Clicks on these look like a try at something that isn't a control. */
const LOOKS_CLICKABLE = "img, picture, svg, video, h1, h2, h3";
const ENGAGED_MS = 10_000;
const RAGE_CLICKS = 3;
const RAGE_WINDOW_MS = 1000;
const DEAD_AFTER_MS = 1000;
/** How long the search page gets to show its products before "nothing found" is counted. */
const SEARCH_SETTLE_MS = 1500;
/** How long the new page gets to be drawn after the address changes. */
const DRAW_TIMEOUT_MS = 5000;
/** A page that takes longer than this wasn't waited for: the click led somewhere else. */
const LONGEST_NAVIGATION_MS = 30_000;

type View = {
  path: string;
  page: string;
  seen: Set<string>;
  used: Set<string>;
  counted: Set<PageCount>;
  errors: number;
  visibleMs: number;
};

const device = (): Device =>
  window.innerWidth < 768 ? "phone" : window.innerWidth < 1024 ? "tablet" : "desktop";

const emptyBatch = (page: string): UsageBatch => ({
  v: 1,
  page,
  device: device(),
  counts: {},
  seen: [],
  used: {},
  steps: {},
  vitals: [],
  errors: [],
  items: [],
});

const newView = (path: string, table: NameTable): View => ({
  path,
  page: pagePattern(path, table),
  seen: new Set(),
  used: new Set(),
  counted: new Set(),
  errors: 0,
  visibleMs: 0,
});

/** True for a visit's first page: opened from outside the shop, not reloaded or gone back to. */
function isLanding(): boolean {
  const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (navigation && navigation.type !== "navigate") return false;
  try {
    return !document.referrer || new URL(document.referrer).origin !== window.location.origin;
  } catch {
    return true;
  }
}

/** Starts counting. Call it once, after the page is up. Returns a function that stops it. */
export function startUsage(table: NameTable, options: { journeys: boolean }): () => void {
  let stop: (() => void) | null = null;
  const update = () => {
    // Counting may begin before the cookie answer is known. Sending may not: see flush.
    if (usageChoice() === "on") {
      stop ??= run(table, options);
      return;
    }
    stop?.();
    stop = null;
    // Left from before the shopper said no, on a page that was already closed.
    forgetJourney();
  };
  update();
  const stopListening = onUsageChoice(update);
  return () => {
    stopListening();
    stop?.();
    stop = null;
  };
}

/**
 * Starts counting if the server said this deployment may: `<html data-usage>`, set by the root layout
 * from `usageMode` (relay.server.ts). The shop calls this once, after the page is up.
 */
export function startUsageIfOn(table: NameTable): void {
  // The names need `:has()`. A browser without it (before 2024) isn't counted.
  if (!CSS.supports("selector(:has(*))")) return;
  const mode = document.documentElement.dataset.usage;
  if (mode === "totals" || mode === "journeys") {
    startUsage(table, { journeys: mode === "journeys" });
  }
}

function run(table: NameTable, options: { journeys: boolean }): () => void {
  const { origin } = window.location;
  const endings = new AbortController();
  const listen = { signal: endings.signal, passive: true } as const;
  const listenFirst = { ...listen, capture: true } as const;

  let view = newView(window.location.pathname, table);
  let batch = emptyBatch(view.page);
  let journey: Journey | null = null;
  let visibleSince = document.visibilityState === "visible" ? performance.now() : null;
  let lastChange = 0;
  /** The address has changed, but the page still shows the one before. */
  let awaitingPage = false;
  let leftAt: number | null = null;
  let search = "";
  /** Steps already counted for this visit (this tab, until it is reloaded). */
  const stepsTaken = new Set<Step>();
  const timers = new Set<number>();
  const after = (ms: number, task: () => void) => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      task();
    }, ms);
    timers.add(timer);
  };

  // ── Counting ──────────────────────────────────────────────────────────────

  const countPage = (name: PageCount) => {
    if (view.counted.has(name)) return;
    view.counted.add(name);
    batch.counts[name] = 1;
  };

  const step = (name: Step) => {
    const first = !stepsTaken.has(name);
    stepsTaken.add(name);
    const [visits, times] = batch.steps[name] ?? [0, 0];
    batch.steps[name] = [first ? 1 : visits, times + 1];
    journey?.record(view.page, name);
  };

  const item = (handle: string, views: number, adds: number) => {
    const known = batch.items.find(([each]) => each === handle);
    if (known) {
      known[1] = Math.max(known[1], views);
      known[2] += adds;
    } else if (batch.items.length < LIMITS.items) batch.items.push([handle, views, adds]);
  };

  const sawName = (name: string) => {
    if (view.seen.has(name) || batch.seen.length >= LIMITS.names) return;
    view.seen.add(name);
    batch.seen.push(name);
    // The bag page counts this itself, when it opens.
    if (name === sectionName("bag") && view.page !== "/cart") step("bag-view");
  };

  const usedName = (name: string, clicks: number, rage: number, dead: number) => {
    // A control someone used was seen, even if the browser hadn't reported it yet.
    if (clicks > 0) sawName(name);
    const [used, ...sums] = batch.used[name] ?? [0, 0, 0, 0];
    const first = clicks > 0 && !view.used.has(name);
    if (first) view.used.add(name);
    batch.used[name] = [first ? 1 : used, sums[0] + clicks, sums[1] + rage, sums[2] + dead];
  };

  const fault = (kind: ErrorKind, message: string, source: string) => {
    if (view.errors >= LIMITS.errors || batch.errors.length >= LIMITS.errors) return;
    view.errors += 1;
    batch.errors.push([kind, cleanText(message, LIMITS.message), cleanText(source, LIMITS.source)]);
  };

  /** Speed of the page the browser loaded, which the shopper may have left by the time it's known. */
  const loadedPage = view.page;
  let loadSpeeds: UsageBatch["vitals"] = [];

  // ── What came into view ───────────────────────────────────────────────────

  let watched = new WeakSet<Element>();
  const sections = new WeakMap<Element, string>();
  const inView = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const { target, boundingClientRect: box } = entry;
        const section = sections.get(target);
        if (section) {
          // A tall section never shows half of itself on a phone: filling half the screen counts.
          const enough =
            entry.intersectionRatio >= 0.5 ||
            entry.intersectionRect.height >= window.innerHeight * 0.5;
          if (!enough) continue;
          sawName(sectionName(section));
        } else {
          // Text kept for screen readers sits in a 1px box: nobody saw it.
          const hidden = box.width <= 2 && target.tagName !== "INPUT";
          if (hidden || entry.intersectionRatio < 0.5) continue;
          sawName(nameOf(target, table, origin));
        }
        inView.unobserve(target);
      }
    },
    { threshold: [0, 0.25, 0.5] },
  );

  const watchPage = () => {
    if (awaitingPage) return;
    for (const [name, selector] of areasIn(table)) {
      for (const section of document.querySelectorAll(selector)) {
        if (watched.has(section)) continue;
        watched.add(section);
        sections.set(section, name);
        inView.observe(section);
      }
    }
    for (const control of document.querySelectorAll(CONTROL_SELECTOR)) {
      if (watched.has(control)) continue;
      watched.add(control);
      inView.observe(control);
    }
  };

  let watchQueued = false;
  const changes = new MutationObserver(() => {
    lastChange = performance.now();
    if (awaitingPage) showNewPage();
    if (watchQueued) return;
    watchQueued = true;
    after(300, () => {
      watchQueued = false;
      watchPage();
    });
  });

  // ── How far down, and for how long ────────────────────────────────────────

  const measureScroll = () => {
    if (awaitingPage) return;
    const { scrollHeight } = document.documentElement;
    if (scrollHeight < window.innerHeight * 1.5) return;
    countPage("scrollable");
    if (window.scrollY >= window.innerHeight * 0.5) countPage("past_fold");
    const reached = (window.scrollY + window.innerHeight) / scrollHeight;
    if (reached >= 0.5) countPage("scroll_50");
    if (reached >= 0.9) countPage("scroll_90");
  };
  let scrollQueued = false;
  const onScroll = () => {
    if (scrollQueued) return;
    scrollQueued = true;
    after(200, () => {
      scrollQueued = false;
      measureScroll();
    });
  };

  const addVisibleTime = () => {
    if (visibleSince !== null) view.visibleMs += performance.now() - visibleSince;
    visibleSince = document.visibilityState === "visible" ? performance.now() : null;
    if (view.visibleMs >= ENGAGED_MS) countPage("engaged");
  };

  // ── Clicks ────────────────────────────────────────────────────────────────

  let recent: { name: string; times: number[] } = { name: "", times: [] };
  const isRage = (name: string): boolean => {
    if (table.repeatable.includes(name)) return false;
    const now = performance.now();
    const times =
      recent.name === name ? recent.times.filter((at) => now - at < RAGE_WINDOW_MS) : [];
    recent = { name, times: [...times, now] };
    // Only on the third click, so one burst counts once.
    return recent.times.length === RAGE_CLICKS;
  };

  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest(CONTROL_SELECTOR);
    if (control) {
      const name = nameOf(control, table, origin);
      usedName(name, 1, isRage(name) ? 1 : 0, 0);
      if (name === "bag.checkout") step("checkout-click");
      if (name === "email.submit") step("email-submit");
      if (name.startsWith("filters.")) step("filter");
      const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey;
      if (control instanceof HTMLAnchorElement && control.origin === origin && plain) {
        leftAt = performance.now();
      }
      return;
    }
    // A label passes its click on to its field, which is counted when that arrives.
    const missed = event.target.closest(LOOKS_CLICKABLE);
    if (!missed || event.target.closest("label")) return;
    const kind = /^H\d$/.test(missed.tagName) ? "heading" : "image";
    const name = `${areaOf(missed, table)}.not-a-link-${kind}`;
    const pressedAt = performance.now();
    const { href } = window.location;
    const pageThen = view;
    if (isRage(name)) usedName(name, 0, 1, 0);
    after(DEAD_AFTER_MS, () => {
      const nothingHappened =
        lastChange < pressedAt &&
        window.location.href === href &&
        !document.getSelection()?.toString();
      if (nothingHappened && view === pageThen) usedName(name, 0, 0, 1);
    });
  };

  // ── Faults ────────────────────────────────────────────────────────────────

  /** A built file's name without the part that changes with each release. */
  const fileName = (address: string) =>
    (address.split(/[?#]/)[0]?.split("/").pop() ?? "").replace(/-[\w-]{6,}(?=\.\w+$)/, "");

  const onError = (event: Event) => {
    if (event instanceof ErrorEvent) {
      // Browser add-ons run on our pages too, and their faults aren't ours.
      if (/^(chrome|moz|safari-web)-extension:/.test(event.filename) || !event.filename) return;
      fault("script", event.message, `${fileName(event.filename)}:${event.lineno}`);
    } else if (event.target instanceof HTMLImageElement) {
      fault("resource", "A photo didn't load", areaOf(event.target, table));
    } else if (event.target instanceof HTMLScriptElement && event.target.src) {
      fault("resource", "A script didn't load", fileName(event.target.src));
    }
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const { reason } = event;
    const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
    if (/AbortError/.test(message)) return;
    fault("promise", message, "");
  };

  // ── Sending ───────────────────────────────────────────────────────────────

  const isEmpty = ({ seen, vitals, errors, items, counts, used, steps }: UsageBatch) =>
    seen.length + vitals.length + errors.length + items.length === 0 &&
    [counts, used, steps].every((part) => Object.keys(part).length === 0);

  const send = (sending: UsageBatch) => {
    const body = JSON.stringify(sending);
    if (body.length > MAX_BODY_BYTES) return;
    navigator.sendBeacon(USAGE_PATH, new Blob([body], { type: "application/json" }));
  };

  const flush = () => {
    // Again now that everything has loaded: a page can be short when it first opens.
    measureScroll();
    const sending = batch;
    batch = emptyBatch(view.page);
    const events = journey?.take();
    if (events) sending.journey = events;
    const speeds = loadSpeeds;
    loadSpeeds = [];
    // Asked again each time: the answer may have changed, or may not be known yet.
    if (!mayCount()) return;
    if (sending.page === loadedPage) sending.vitals.push(...speeds);
    else if (speeds.length > 0) send({ ...emptyBatch(loadedPage), vitals: speeds });
    if (!events && isEmpty(sending)) return;
    for (const name of Object.keys(sending.used)) moveToPage(sending.used, name);
    sending.seen = sending.seen.map(withPage);
    send(sending);
  };
  // The parts every page has are marked, so the collector counts them once for the whole shop.
  const withPage = (name: string) =>
    countedPage(name, view.page, table) === "*" ? `*${name}` : name;
  const moveToPage = (used: UsageBatch["used"], name: string) => {
    const marked = withPage(name);
    const value = used[name];
    if (marked === name || !value) return;
    used[marked] = value;
    delete used[name];
  };

  // ── Pages ─────────────────────────────────────────────────────────────────

  const beginView = () => {
    countPage("views");
    journey?.record(view.page, "view");
    const handle = productHandle(view.path);
    if (handle) {
      step("product-view");
      item(handle, 1, 0);
    }
    if (view.page === "/cart") step("bag-view");
  };

  /** What is on the page can be looked at now, because it belongs to this address. */
  const lookAtPage = () => {
    measureScroll();
    watchPage();
  };

  /** The first change to the page after the address changed is the new page being drawn. */
  const showNewPage = () => {
    awaitingPage = false;
    after(0, lookAtPage);
  };

  const countSearch = () => {
    const words =
      window.location.pathname === "/search"
        ? (new URLSearchParams(window.location.search).get("q") ?? "").trim()
        : "";
    if (words === search) return;
    // Kept in memory only, to tell a new search from a change of filter. Never sent.
    search = words;
    if (!words) return;
    step("search");
    after(SEARCH_SETTLE_MS, () => {
      const stillThere = window.location.pathname === "/search" && search === words;
      if (stillThere && !document.querySelector('main a[href*="/products/"]')) {
        step("search-empty");
      }
    });
  };

  const onAddressChange = (changedAt: number) => {
    const path = window.location.pathname;
    if (path !== view.path) {
      const waited = leftAt === null ? null : changedAt - leftAt;
      addVisibleTime();
      // The page being left was measured before its address changed.
      awaitingPage = true;
      flush();
      view = newView(path, table);
      batch = emptyBatch(view.page);
      // Counted for the page it led to: that page's data is what was waited for.
      if (waited !== null && waited < LONGEST_NAVIGATION_MS) {
        batch.vitals.push(["NAV", Math.round(waited)]);
      }
      inView.disconnect();
      watched = new WeakSet();
      beginView();
      const thisView = view;
      if (lastChange > changedAt) showNewPage();
      else {
        after(DRAW_TIMEOUT_MS, () => {
          if (awaitingPage && view === thisView) showNewPage();
        });
      }
    }
    leftAt = null;
    countSearch();
  };

  // React Router changes the address with these two, and the browser says nothing when it does.
  const { pushState, replaceState } = window.history;
  const announceAfter =
    (change: typeof pushState): typeof pushState =>
    (...args) => {
      measureScroll();
      change.apply(window.history, args);
      const changedAt = performance.now();
      after(0, () => onAddressChange(changedAt));
    };
  window.history.pushState = announceAfter(pushState);
  window.history.replaceState = announceAfter(replaceState);

  // The shop's own code publishes "added to the bag" here. Shopify passes it on to others only after
  // cookies are accepted, so it is counted where it is published. Nothing about the shopper is read.
  type Bus = { publish: (event: string, ...payload: unknown[]) => void };
  const bus = (window as { Shopify?: { analytics?: Bus } }).Shopify?.analytics;
  const publish = bus?.publish;
  if (bus && publish) {
    bus.publish = (event, ...payload) => {
      publish.call(bus, event, ...payload);
      if (event !== "product_added_to_cart") return;
      step("add-to-bag");
      const [sent] = payload as [
        { currentLine?: { merchandise?: { product?: { handle?: string } } } }?,
      ];
      const handle = sent?.currentLine?.merchandise?.product?.handle;
      if (handle) item(handle, 0, 1);
    };
  }

  // ── Start ─────────────────────────────────────────────────────────────────

  document.addEventListener("click", onClick, listenFirst);
  window.addEventListener("scroll", onScroll, listen);
  window.addEventListener("error", onError, listenFirst);
  window.addEventListener("unhandledrejection", onRejection, listen);
  const onBack = () => {
    measureScroll();
    const changedAt = performance.now();
    after(0, () => onAddressChange(changedAt));
  };
  window.addEventListener("popstate", onBack, listen);
  // On the window and not capturing, so it runs after web-vitals has handed over its last values.
  const onVisibility = () => {
    addVisibleTime();
    if (document.visibilityState === "hidden") flush();
  };
  window.addEventListener("visibilitychange", onVisibility, listen);
  window.addEventListener("pagehide", flush, listen);

  const reported = new Set<string>();
  const report = (metric: Metric) => {
    if (endings.signal.aborted || reported.has(metric.name)) return;
    reported.add(metric.name);
    const value = metric.name === "CLS" ? metric.value * 1000 : metric.value;
    loadSpeeds.push([metric.name, Math.round(value)]);
    if (metric.name !== "TTFB") return;
    const [navigation] = metric.entries as PerformanceNavigationTiming[];
    const server = navigation?.serverTiming?.find(({ name }) => name === "app");
    if (server) loadSpeeds.push(["APP", Math.round(server.duration)]);
    const status = navigation?.responseStatus ?? 0;
    if (status >= 400) fault("http", String(status), loadedPage);
  };
  for (const start of [onTTFB, onFCP, onLCP, onCLS, onINP]) start(report);

  if (options.journeys) journey = startJourney();
  if (isLanding()) countPage("landings");
  changes.observe(document.body, { childList: true, subtree: true });
  beginView();
  lookAtPage();
  countSearch();

  return () => {
    endings.abort();
    changes.disconnect();
    inView.disconnect();
    for (const timer of timers) window.clearTimeout(timer);
    window.history.pushState = pushState;
    window.history.replaceState = replaceState;
    if (bus && publish) bus.publish = publish;
    journey?.end();
  };
}
