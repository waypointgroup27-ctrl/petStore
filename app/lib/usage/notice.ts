// The words of the /usage-statistics page, the same in every shop because the tracker is the same.
// UK law (PECR Schedule A1) asks for clear information about counting that is on without asking, so
// change these words in the same change as anything in this folder or the collector
// (observability/collector/src/upkeep.ts has how long things are kept) that makes them untrue.
import type { UsageChoice } from "./choice.ts";

export const USAGE_NOTICE_TITLE = "Usage statistics";

export const USAGE_NOTICE_DESCRIPTION =
  "What we count about how this site is used, what we never collect, and how to turn it off.";

export const USAGE_NOTICE_INTRO =
  "We count how our pages are used, so we can find what isn’t working and fix it. This is on unless you turn it off here.";

export type NoticeSection = { id: string; heading: string; text: string[]; list?: string[] };

/** Everything under the switch. `journeys` is whether this shop follows them (relay.server.ts). */
export function usageNotice(journeys: boolean): NoticeSection[] {
  return [
    {
      id: "what-we-count",
      heading: "What we count",
      text: ["We add these up into totals for each day:"],
      list: [
        "how many times each kind of page is opened, and which products are viewed or added to a bag",
        "which parts of a page are seen, and how far down people scroll",
        "which links, buttons and menus are used",
        "how many searches are made, and how many find nothing",
        "how quickly pages load, and any errors",
        "whether the screen is the size of a phone, a tablet or a computer",
      ],
    },
    {
      id: "what-we-never-collect",
      heading: "What we don’t collect",
      text: [
        "We don’t use cookies for these totals, and we don’t give you an ID.",
        "We don’t store your IP address, or read anything you type, including the words you search for.",
      ],
    },
    ...(journeys
      ? [
          {
            id: "if-you-accept-cookies",
            heading: "If you accept analytics cookies",
            text: [
              "We also record the order you visit pages in, under a random number kept in your browser until you close the tab. It says what kind of page each one was, such as “a product page”, but not which product. It isn’t linked to your name, orders or account.",
              "We delete it after 30 days. If you change your cookie choice to no before you close the tab, we delete it straight away.",
            ],
          },
        ]
      : []),
    {
      id: "how-we-use-it",
      heading: "How we use it",
      text: [
        "We use it only to improve this site. We don’t sell it, or use it for advertising.",
        "Companies that run our systems, such as Cloudflare, process it for us. We keep daily totals for about two years, and error reports for 90 days.",
      ],
    },
    {
      id: "other-ways-to-turn-it-off",
      heading: "Other ways to turn it off",
      text: [
        "We also stop counting if you decline cookies in our cookie message, or if your browser sends a Global Privacy Control signal.",
      ],
    },
  ];
}

/** The switch's words for each state. No button where pressing one couldn't change anything. */
export const USAGE_SWITCH: Record<UsageChoice, { status: string; button: string | null }> = {
  on: { status: "Usage statistics are on in this browser.", button: "Turn off usage statistics" },
  off: { status: "Usage statistics are off in this browser.", button: "Turn on usage statistics" },
  "declined-cookies": {
    status: "Usage statistics are off, because you declined cookies.",
    button: null,
  },
  "browser-signal": {
    status: "Usage statistics are off, because your browser asks sites not to track you.",
    button: null,
  },
};

export const USAGE_SWITCH_HEADING = "Your choice";
export const USAGE_SWITCH_FAILED =
  "Usage statistics are off until you leave or reload this page. Your browser won’t let us keep your choice for longer.";
export const USAGE_WITHOUT_SCRIPT =
  "JavaScript is turned off in your browser, so nothing is being counted.";
