// Whether this browser may be counted. UK law (PECR Schedule A1, in force 5 February 2026) lets a shop
// count how its pages are used without asking first, as long as it says so and gives an easy way to
// say no. The switch is on /usage-statistics, linked from every page's footer.
//
// Counting stops for any of: the switch, "decline" in the cookie banner, or a browser that sends
// Global Privacy Control. A "no" is kept in localStorage, which is needed to honour it: "off" from the
// switch, or "declined" from the cookie banner. Shopify keeps its own copy of the banner's answer, but
// a page that is already open in another tab never hears of a change to that.

const KEY = "usage-statistics";
const OFF = "off";
const DECLINED = "declined";
/** The switch said no and the browser wouldn't keep it, so it holds for as long as this page does. */
let refusedHere = false;
/** Sent on `window` when the switch changes, so a running page stops or starts at once. */
export const USAGE_CHOICE_EVENT = "usage-choice";

export type UsageChoice = "on" | "off" | "declined-cookies" | "browser-signal";

type ConsentAnswer = { analytics?: string };
type PrivacyApi = {
  /** "loading" until Shopify has said what this shopper chose before. */
  consentStatus?: string;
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
  let kept: string | null;
  try {
    kept = window.localStorage.getItem(KEY);
  } catch {
    // Storage is blocked, so a "no" couldn't be kept either: take that as a no.
    return "off";
  }
  if (kept === OFF || refusedHere) return "off";
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true) {
    return "browser-signal";
  }
  return kept === DECLINED || analyticsAnswer() === "no" ? "declined-cookies" : "on";
}

/**
 * Whether counts may be sent. Not while Shopify is still finding out what this shopper chose before,
 * and not if its script never came: they may have declined.
 */
export const mayCount = (): boolean =>
  privacyApi()?.consentStatus === "loaded" && usageChoice() === "on";

/** Keeps the cookie banner's answer, so that every open tab follows it at once. */
function keepBannerAnswer(): void {
  const answer = analyticsAnswer();
  try {
    const kept = window.localStorage.getItem(KEY);
    if (answer === "no" && kept === null) window.localStorage.setItem(KEY, DECLINED);
    if (answer === "yes" && kept === DECLINED) window.localStorage.removeItem(KEY);
  } catch {
    // Blocked storage already counts as a no.
  }
}

/** Whether the shopper accepted analytics cookies: both checks, so "not asked yet" is a no. */
export function acceptedAnalytics(): boolean {
  try {
    return privacyApi()?.analyticsProcessingAllowed?.() === true && analyticsAnswer() === "yes";
  } catch {
    return false;
  }
}

/** Turns counting off or on. False if the browser wouldn't keep the answer after this page. */
export function setUsageChoice(on: boolean): boolean {
  let kept = true;
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, OFF);
  } catch {
    kept = false;
  }
  refusedHere = !on && !kept;
  window.dispatchEvent(new Event(USAGE_CHOICE_EVENT));
  return kept;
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
  const onBanner = () => {
    keepBannerAnswer();
    onChange();
  };
  document.addEventListener("visitorConsentCollected", onBanner, { signal });
  const late = window.setTimeout(onChange, CONSENT_LOADS_MS);
  return () => {
    ends.abort();
    window.clearTimeout(late);
  };
}
