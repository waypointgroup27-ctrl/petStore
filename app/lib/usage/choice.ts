// Whether this browser may be counted. UK law (PECR Schedule A1, in force 5 February 2026) lets a shop
// count how its pages are used without asking first, as long as it says so and gives an easy way to
// say no. The switch is on /usage-statistics, linked from every page's footer.
//
// Counting stops for any of: the switch, "decline" in the cookie banner, or a browser that sends
// Global Privacy Control. The switch's answer is kept in localStorage, which is needed to honour it.

const KEY = "usage-statistics";
/** Sent on `window` when the switch changes, so a running page stops or starts at once. */
export const USAGE_CHOICE_EVENT = "usage-choice";

export type UsageChoice = "on" | "off" | "declined-cookies" | "browser-signal";

type ConsentAnswer = { analytics?: string };
type PrivacyApi = {
  currentVisitorConsent?: () => ConsentAnswer | undefined;
  analyticsProcessingAllowed?: () => boolean;
};

/** Shopify's Customer Privacy API, once its script has loaded. */
export function privacyApi(): PrivacyApi | undefined {
  return (window as { Shopify?: { customerPrivacy?: PrivacyApi } }).Shopify?.customerPrivacy;
}

function analyticsAnswer(): string {
  try {
    return privacyApi()?.currentVisitorConsent?.()?.analytics ?? "";
  } catch {
    return "";
  }
}

/** What this browser has chosen, and why it is off if it is. */
export function usageChoice(): UsageChoice {
  try {
    if (window.localStorage.getItem(KEY) === "off") return "off";
  } catch {
    // Storage is blocked, so a "no" couldn't be kept either: take that as a no.
    return "off";
  }
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true) {
    return "browser-signal";
  }
  return analyticsAnswer() === "no" ? "declined-cookies" : "on";
}

export const mayCount = (): boolean => usageChoice() === "on";

/** Whether the shopper accepted analytics cookies: both checks, so "not asked yet" is a no. */
export function acceptedAnalytics(): boolean {
  try {
    return privacyApi()?.analyticsProcessingAllowed?.() === true && analyticsAnswer() === "yes";
  } catch {
    return false;
  }
}

/** Turns counting off or on for this browser. False if the browser wouldn't keep the answer. */
export function setUsageChoice(on: boolean): boolean {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, "off");
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(USAGE_CHOICE_EVENT));
  return true;
}

/** How long after a page opens Shopify's consent script may take to say what was chosen before. */
const CONSENT_LOADS_MS = 3000;

/** Calls `onChange` when the answer may have changed. For React's `useSyncExternalStore`. */
export function onUsageChoice(onChange: () => void): () => void {
  const ends = new AbortController();
  const { signal } = ends;
  window.addEventListener(USAGE_CHOICE_EVENT, onChange, { signal });
  // The switch was used in another tab.
  window.addEventListener("storage", onChange, { signal });
  document.addEventListener("visitorConsentCollected", onChange, { signal });
  const late = window.setTimeout(onChange, CONSENT_LOADS_MS);
  return () => {
    ends.abort();
    window.clearTimeout(late);
  };
}
