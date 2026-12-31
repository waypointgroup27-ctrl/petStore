// The order one shopper visited pages in, for shoppers who accepted analytics cookies, on shops where
// journeys are switched on (USAGE_JOURNEYS, relay.server.ts). It holds kinds of page and steps only
// ("/products/:handle", "add-to-bag"): never which product, collection or link, so a journey can't
// show what someone is interested in. The collector deletes it after 30 days.
//
// The ID is random, lives in this tab only, and is never joined to an order, an account or an email.
// Taking consent back deletes the journey here and at the collector. That works while the tab is open:
// once it is closed nothing knows the ID any more, and the collector's 30 days run out.
import { acceptedAnalytics } from "./choice.ts";
import { LIMITS, type Step, type UsageBatch } from "./contract.ts";

const KEY = "usage-journey";

export type Journey = {
  record: (page: string, step: Step | "view") => void;
  /** What happened since the last call, or undefined if nothing did. */
  take: () => UsageBatch["journey"];
  end: () => void;
};

type Kept = { id: string; next: number };

function readKept(): Kept | null {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { id, next } = kept as Partial<Kept>;
    return typeof id === "string" && typeof next === "number" ? { id, next } : null;
  } catch {
    return null;
  }
}

/** Deletes this tab's journey, here and at the collector, if there is one. */
export function forgetJourney(): void {
  const kept = readKept();
  if (!kept) return;
  const batch = { v: 1, page: "/", device: "desktop", forget: kept.id };
  // Kept if the browser won't send it, so the next page can try again.
  if (!navigator.sendBeacon("/api/usage", new Blob([JSON.stringify(batch)]))) return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Blocked storage holds nothing to remove.
  }
}

/** Follows the consent answer: records nothing until it is yes, and deletes everything on a no. */
export function startJourney(): Journey {
  let kept = readKept();
  let events: [number, string, string][] = [];

  const forget = () => {
    events = [];
    kept = null;
    forgetJourney();
  };

  const onAnswer = () => {
    if (!acceptedAnalytics()) forget();
  };
  document.addEventListener("visitorConsentCollected", onAnswer);

  return {
    record(page, step) {
      if (!acceptedAnalytics() || events.length >= LIMITS.events) return;
      kept ??= { id: crypto.randomUUID(), next: 1 };
      events.push([kept.next, page, step]);
      kept.next += 1;
      try {
        window.sessionStorage.setItem(KEY, JSON.stringify(kept));
      } catch {
        // Without storage the journey ends at the next full page load.
      }
    },
    take() {
      if (!kept || events.length === 0) return undefined;
      const journey = { id: kept.id, events };
      events = [];
      return journey;
    },
    // Counting stopped, so the shopper said no in one of the ways choice.ts lists.
    end() {
      document.removeEventListener("visitorConsentCollected", onAnswer);
      forget();
    },
  };
}
