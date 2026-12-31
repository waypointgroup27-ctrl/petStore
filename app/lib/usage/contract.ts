// What a shop's page sends about how it was used, and what the collector accepts. The browser
// tracker (tracker.ts), the shop's relay (relay.server.ts) and the collector
// (WaypointGroup/observability/collector) all use this file, so they can't drift apart.
//
// A batch holds counts for one page view, never a list of who did what: no visitor ID, no page-load
// ID, no search words, no form text, no full addresses. `journey` is the one exception, and it is
// sent only after a shopper accepts analytics cookies, on shops where that is switched on.

/** Moments on the way to an order. Reports score a shop on these first. */
export const STEPS = [
  "product-view",
  "add-to-bag",
  "bag-view",
  "checkout-click",
  "search",
  "search-empty",
  "filter",
  "email-submit",
] as const;
export type Step = (typeof STEPS)[number];

/**
 * Speed measures, and the upper edges of the groups the collector counts them in. All are in
 * milliseconds except CLS, which is in thousandths. The first five are Google's Core Web Vitals and
 * their helpers. APP is the shop server's own share of the wait (the `Server-Timing` header), and
 * NAV is a click on a link until the next page shows.
 */
export const VITALS = {
  LCP: [1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000],
  INP: [50, 100, 150, 200, 300, 500, 1000],
  CLS: [10, 50, 100, 150, 250, 500],
  FCP: [500, 1000, 1800, 2500, 3000, 5000],
  TTFB: [100, 200, 400, 600, 800, 1200, 1800, 3000],
  APP: [100, 200, 400, 600, 800, 1200, 1800, 3000],
  NAV: [100, 200, 400, 600, 1000, 2000, 4000],
} as const;
export type Vital = keyof typeof VITALS;

export const DEVICES = ["phone", "tablet", "desktop"] as const;
export type Device = (typeof DEVICES)[number];

/** What can be counted about a page view. Each is 0 or 1 per view. */
export const PAGE_COUNTS = [
  "views",
  /** The first page of a visit: a fresh load that didn't come from the shop itself. */
  "landings",
  /** The page is long enough to scroll (1.5 screens or more). */
  "scrollable",
  /** Scrolled at least half a screen, so something below the first screen was seen. */
  "past_fold",
  "scroll_50",
  "scroll_90",
  /** Looked at for ten seconds or more. */
  "engaged",
] as const;
export type PageCount = (typeof PAGE_COUNTS)[number];

export const ERROR_KINDS = ["script", "promise", "resource", "http"] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

/** For one control: [views it was used in (0 or 1), clicks, bursts of angry clicks, dead clicks]. */
export type ControlUse = [used: number, clicks: number, rage: number, dead: number];

export type UsageBatch = {
  v: 1;
  /** The page's pattern, such as `/products/:handle`, never its full address. */
  page: string;
  device: Device;
  counts: Partial<Record<PageCount, number>>;
  /** Controls and page sections that came into view for the first time in this page view. */
  seen: string[];
  used: Record<string, ControlUse>;
  /** [visits it first happened in (0 or 1), times it happened] */
  steps: Partial<Record<Step, [visits: number, times: number]>>;
  vitals: [Vital, number][];
  errors: [kind: ErrorKind, message: string, source: string][];
  /** Product totals: [product handle, views, times added to the bag]. */
  items: [handle: string, views: number, adds: number][];
  journey?: {
    id: string;
    events: [order: number, page: string, step: string][];
  };
  /** A shopper took back their consent: delete this journey. */
  forget?: string;
};

/** A larger body is refused unread. A busy page sends about 3 KB. */
export const MAX_BODY_BYTES = 16_384;

export const LIMITS = {
  names: 200,
  errors: 5,
  items: 40,
  vitals: 10,
  events: 40,
  count: 200,
  message: 160,
  source: 80,
} as const;

const PAGE_PATTERN = /^\/[a-z0-9/:._-]{0,79}$/;
const NAME_PATTERN = /^[a-z0-9*][a-z0-9/._#:-]{0,95}$/;
const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{0,120}$/;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * An error message or file name with anything personal taken out: web and email addresses, what
 * follows a `?`, long numbers, and quoted text unless it is one short word of code, such as the
 * 'title' in "reading 'title'". What is left is plain ASCII, because the adviser puts it in front of an
 * AI model and anyone can send one.
 */
export function cleanText(text: string, limit: number): string {
  return (
    text
      .slice(0, 1000)
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[address]")
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
      .replace(/\?[^\s"'`]+/g, "?")
      // JSON errors quote what was being read, which can be anything.
      .replace(
        /(?<!\w)(["'`])(.*?)\1(?!\w)(?=(.*))/g,
        (quoted, _mark, inside: string, rest: string) =>
          /^[\w$.-]{1,40}$/.test(inside) && !/JSON/.test(rest) ? quoted : "[text]",
      )
      .replace(/\d{4,}/g, "#")
      .replace(/[^\x20-\x7e]+/g, " ")
      .replace(/[<>{}\\]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A whole number from 0 to `max`; anything else counts as 0. */
function count(value: unknown, max: number = LIMITS.count): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(Math.floor(value), max)
    : 0;
}

function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null;
}

const matching = (pattern: RegExp, value: unknown): string | null =>
  typeof value === "string" && pattern.test(value) ? value : null;

/**
 * Reads a batch from a request body. Anything unknown or out of range is dropped, because the
 * address is public and anyone can post to it. Null if there is no usable page view in it.
 */
export function parseBatch(body: unknown): UsageBatch | null {
  if (!isRecord(body) || body.v !== 1) return null;
  const page = matching(PAGE_PATTERN, body.page);
  const device = oneOf(DEVICES, body.device);
  if (!page || !device) return null;

  const counts: UsageBatch["counts"] = {};
  const sentCounts = isRecord(body.counts) ? body.counts : {};
  for (const name of PAGE_COUNTS) if (count(sentCounts[name], 1)) counts[name] = 1;

  const seen = new Set<string>();
  for (const value of list(body.seen, LIMITS.names)) {
    const name = matching(NAME_PATTERN, value);
    if (name) seen.add(name);
  }

  const used: UsageBatch["used"] = {};
  const sentUsed = isRecord(body.used) ? Object.entries(body.used).slice(0, LIMITS.names) : [];
  for (const [name, value] of sentUsed) {
    if (!NAME_PATTERN.test(name) || !Array.isArray(value)) continue;
    used[name] = [count(value[0], 1), count(value[1]), count(value[2]), count(value[3])];
  }

  const steps: UsageBatch["steps"] = {};
  const sentSteps = isRecord(body.steps) ? body.steps : {};
  for (const step of STEPS) {
    const value = sentSteps[step];
    if (Array.isArray(value)) steps[step] = [count(value[0], 1), count(value[1])];
  }

  const vitals: UsageBatch["vitals"] = [];
  for (const value of list(body.vitals, LIMITS.vitals)) {
    if (!Array.isArray(value)) continue;
    const metric = oneOf(Object.keys(VITALS) as Vital[], value[0]);
    const amount = value[1];
    if (metric && typeof amount === "number" && amount >= 0 && amount < 600_000) {
      vitals.push([metric, Math.round(amount)]);
    }
  }

  const errors: UsageBatch["errors"] = [];
  for (const value of list(body.errors, LIMITS.errors)) {
    if (!Array.isArray(value)) continue;
    const kind = oneOf(ERROR_KINDS, value[0]);
    if (!kind) continue;
    errors.push([
      kind,
      cleanText(String(value[1] ?? ""), LIMITS.message),
      cleanText(String(value[2] ?? ""), LIMITS.source),
    ]);
  }

  const items: UsageBatch["items"] = [];
  for (const value of list(body.items, LIMITS.items)) {
    if (!Array.isArray(value)) continue;
    const handle = matching(HANDLE_PATTERN, value[0]);
    if (handle) items.push([handle, count(value[1], 1), count(value[2], 20)]);
  }

  const batch: UsageBatch = {
    v: 1,
    page,
    device,
    counts,
    seen: [...seen],
    used,
    steps,
    vitals,
    errors,
    items,
  };

  if (isRecord(body.journey)) {
    const id = matching(ID_PATTERN, body.journey.id);
    const events: [number, string, string][] = [];
    for (const value of list(body.journey.events, LIMITS.events)) {
      if (!Array.isArray(value)) continue;
      const at = matching(PAGE_PATTERN, value[1]);
      const step = value[2] === "view" ? "view" : oneOf(STEPS, value[2]);
      if (at && step) events.push([count(value[0], 10_000), at, step]);
    }
    if (id && events.length > 0) batch.journey = { id, events };
  }
  const forget = matching(ID_PATTERN, body.forget);
  if (forget) batch.forget = forget;
  return batch;
}

/** The number of the group a speed value falls in; the last group is "slower than all of these". */
export function bucketOf(metric: Vital, value: number): number {
  const edges: readonly number[] = VITALS[metric];
  const index = edges.findIndex((edge) => value <= edge);
  return index === -1 ? edges.length : index;
}

/**
 * The value that three quarters of page views were at or under, worked out from the groups. It is an
 * estimate inside a group. Null with no data. Past the last edge it returns that edge.
 */
export function percentile75(metric: Vital, buckets: readonly number[]): number | null {
  const edges: readonly number[] = VITALS[metric];
  const total = buckets.reduce((sum, n) => sum + n, 0);
  if (total === 0) return null;
  const target = total * 0.75;
  let before = 0;
  for (let index = 0; index < buckets.length; index += 1) {
    const inGroup = buckets[index] ?? 0;
    const upper = edges[index];
    if (before + inGroup >= target) {
      if (upper === undefined) return edges[edges.length - 1] ?? null;
      const lower = index === 0 ? 0 : (edges[index - 1] ?? 0);
      return Math.round(lower + ((upper - lower) * (target - before)) / inGroup);
    }
    before += inGroup;
  }
  return edges[edges.length - 1] ?? null;
}
