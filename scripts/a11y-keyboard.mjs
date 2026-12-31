// Keyboard and announcement flows, run by `npm run a11y` after `a11y-check.mjs`. Start the app
// first (`npm run dev`). Each flow presses real keys (Chrome DevTools Protocol key events) and,
// after every key, checks where focus is: the element, its accessible name, and whether it's
// still inside the open dialog. It also records every change to a live region, with where the
// region sits, so it can check what a screen reader would have been told and when.
//
// It fails on what a machine can prove (docs/accessibility.md §6.1):
// - focus: each key moves it where the pattern says (dialogs, disclosure menus, the cart,
//   variant options, the newsletter form), Escape returns it to the opener, and focus never
//   leaves an open modal dialog
// - busy buttons use aria-disabled, never disabled, so focus stays on them
// - moving between pages: the new page's heading takes focus, or its title is announced, once
// - announcements: cart changes are spoken from the live region inside the open cart dialog,
//   after focus has moved there; nothing is written to a region the dialog has made inert
// - failures are shown in words on screen and announced (forced in the browser: the cart and
//   newsletter requests are answered by this script, so no sign-up ever reaches Postbox)
// - loading: text keeps its full strength, and a line or words show that something is loading
// - axe finds nothing serious inside each open dialog
// - forced colours: every tab stop on the home page keeps a solid outline of 2px or more
// - reduced motion: the drawers open without a transition
// The NVDA run in docs/accessibility.md §6.3 checks what is actually spoken.
//
// Flows need a product with two or more option values, found on /collections/all.
//   A11Y_REPORT  also write the key-by-key table as Markdown to this file
import fs from "node:fs";
import { createRequire } from "node:module";

import puppeteer from "puppeteer-core";

import { ANNOUNCE_CLEAR_MS, ANNOUNCE_SETTLE_MS } from "../app/lib/live-announcer.ts";
import { NEWSLETTER_ENDPOINT } from "../app/lib/newsletter.ts";
import { BASE, isLocalUrl, launchOptions, requireRunningApp, stop } from "./a11y-browser.mjs";

const axeSource = fs.readFileSync(
  createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  "utf8",
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Long enough for `announce` to write (it waits ANNOUNCE_SETTLE_MS), short of it clearing.
const ANNOUNCE_WAIT_MS = ANNOUNCE_SETTLE_MS + ANNOUNCE_CLEAR_MS / 2;
// How long the page must have been still before an announcement counts as "after it stopped
// changing" (docs/accessibility.md §5.13).
const STILL_BEFORE_ANNOUNCE_MS = 300;

// These flows add to a cart and press keys, so they run against a local app only.
if (!isLocalUrl(BASE)) {
  stop(
    `${BASE} isn't a local URL. These flows change a cart, so they only run against npm run dev.`,
  );
}
await requireRunningApp();
const browser = await puppeteer.launch(launchOptions());

// ── Recording ────────────────────────────────────────────────────────────────

const rows = []; // { screen, key, expected, observed, pass }
let screen = "";
let failures = 0;

function record(key, expected, observed, pass) {
  rows.push({ screen, key, expected, observed, pass });
  if (!pass) failures++;
  console.log(
    `${pass ? "  ✔" : "  ✖"} ${key.padEnd(16)} ${expected}${pass ? "" : `\n      observed: ${observed}`}`,
  );
}

function startScreen(name) {
  screen = name;
  console.log(`\n${name}`);
}

let lastAnswer = Promise.resolve();

/**
 * Fetches a GET here, one at a time, and hands the browser the answer. In dev, React's StrictMode
 * runs an effect twice, so quick add asks for its options twice at the same moment, and the local
 * Workers runtime sometimes answers one of two simultaneous requests with a 500 (Oxygen doesn't).
 * The server's real status is passed on, so a genuine failure still fails the check.
 */
function answerInTurn(request) {
  lastAnswer = lastAnswer.then(async () => {
    try {
      const response = await fetch(request.url(), { headers: request.headers() });
      await request.respond({
        status: response.status,
        contentType: response.headers.get("content-type") ?? undefined,
        body: Buffer.from(await response.arrayBuffer()),
      });
    } catch {
      // The server is unreachable, or the browser cancelled this request while it was answered.
      await request.abort("failed").catch(() => {});
    }
  });
  return lastAnswer;
}

/** Postbox, where the newsletter form posts. It holds the real list. */
const NEWSLETTER_HOST = new URL(NEWSLETTER_ENDPOINT).host;

/**
 * Opens a page with a recorder for live regions: every text change inside an element with
 * aria-live, role=status or role=alert, with the time, the region's dialog (if any), whether that
 * dialog was open, and where focus was.
 */
async function open(path, width, { setup } = {}) {
  const page = await browser.newPage();
  const mobile = width < 600;
  await page.setViewport({ width, height: mobile ? 844 : 900, isMobile: mobile, hasTouch: mobile });
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (setup?.intercept?.(request)) return;
    // Never let a newsletter sign-up leave the browser.
    const { host, pathname } = new URL(request.url());
    if (host === NEWSLETTER_HOST) return request.abort("failed");
    if (pathname.startsWith("/api/quick-add/")) return answerInTurn(request);
    return request.continue();
  });
  await page.evaluateOnNewDocument(() => {
    window.__announcements = [];
    // When anything outside a live region last changed, to tell whether an announcement came
    // after the page had stopped changing.
    window.__lastChange = 0;
    const LIVE = '[aria-live], [role="status"], [role="alert"]';
    const regionOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest(LIVE);
    const start = () =>
      new MutationObserver((mutations) => {
        if (mutations.some((mutation) => !regionOf(mutation.target)))
          window.__lastChange = performance.now();
        const seen = new Set();
        // A region inserted whole (an alert rendered with its text) shows up as an added node.
        const regions = mutations.flatMap((mutation) => [
          regionOf(mutation.target),
          ...[...mutation.addedNodes].flatMap((node) =>
            node.nodeType === 1
              ? [node.matches(LIVE) ? node : null, ...node.querySelectorAll(LIVE)]
              : [],
          ),
        ]);
        for (const region of regions) {
          if (!region || seen.has(region)) continue;
          seen.add(region);
          const dialog = region.closest("dialog");
          const focus = document.activeElement;
          window.__announcements.push({
            t: performance.now(),
            stillFor: performance.now() - window.__lastChange,
            text: (region.textContent ?? "").trim(),
            dialog: dialog?.id ?? null,
            dialogOpen: dialog ? dialog.open : null,
            openDialog: document.querySelector("dialog[open]")?.id ?? null,
            focusInOpenDialog: Boolean(focus?.closest("dialog[open]")),
          });
        }
      }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start);
  });
  await page.goto(BASE + path, { waitUntil: "networkidle0", timeout: 90_000 });
  // Shopify's cookie banner (shown only where consent applies) comes first in the page and isn't
  // part of these flows. With it removed, Chrome's Tab starting point is left inside the removed
  // banner and the next Tab does nothing, so spend that press here. Flows start from a control
  // they focus themselves, never from wherever Tab happens to start.
  await page.bringToFront();
  const hadBanner = await page.evaluate(() => {
    const banner = document.querySelector("#shopify-pc__banner");
    banner?.remove();
    return Boolean(banner);
  });
  if (hadBanner) {
    await page.keyboard.press("Tab");
    await page.evaluate(() => document.activeElement?.blur());
  }
  await sleep(500);
  return page;
}

/** Real key events through the DevTools Protocol. "Shift+Tab" holds Shift. */
async function press(page, key) {
  if (key.startsWith("Shift+")) {
    await page.keyboard.down("Shift");
    await page.keyboard.press(key.slice(6));
    await page.keyboard.up("Shift");
  } else {
    await page.keyboard.press(key);
  }
  await sleep(350);
}

/** Where focus is: tag, accessible name and role from Chrome's accessibility tree, and its dialog. */
async function focusNow(page) {
  const handle = await page.evaluateHandle(() => document.activeElement);
  const facts = await page.evaluate((el) => {
    if (!el || el === document.body) return { tag: "body" };
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id,
      dialog: el.closest("dialog[open]")?.id ?? null,
      disabled: el.disabled === true,
      ariaDisabled: el.getAttribute("aria-disabled") === "true",
      expanded: el.getAttribute("aria-expanded"),
    };
  }, handle);
  if (facts.tag === "body") return { ...facts, name: "", role: "" };
  const node = await page.accessibility.snapshot({ root: handle, interestingOnly: false });
  return { ...facts, name: node?.name ?? "", role: node?.role ?? "" };
}

/** A name without the hidden list position after it: "Dogs , 2 of 4" → "Dogs". */
const withoutPosition = (name) => name.replace(/\s*,\s*\d+ of \d+$/, "");

const describe = (f) =>
  f.tag === "body"
    ? "<body>"
    : `${f.role || f.tag} "${f.name}"${f.dialog ? ` in #${f.dialog}` : ""}`;

/** Presses a key and checks focus against `expect(focus)`. */
async function step(page, key, expected, expect) {
  await press(page, key);
  const focus = await focusNow(page);
  record(key, expected, describe(focus), Boolean(await expect(focus)));
  return focus;
}

async function announcements(page, since = 0) {
  return page.evaluate((t) => window.__announcements.filter((a) => a.t >= t && a.text), since);
}

const now = (page) => page.evaluate(() => performance.now());

/**
 * axe inside one open dialog, as a11y-check.mjs runs it on pages: WCAG 2.2 A/AA plus best
 * practice and 2.5.3 Label in Name. Serious or critical WCAG violations fail; the rest are listed.
 */
async function checkAxeIn(page, selector, label) {
  await page.evaluate(axeSource);
  const violations = await page.evaluate(async (scope) => {
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
    const { violations } = await window.axe.run(scope, {
      runOnly: { type: "tag", values: tags },
      rules: { "label-content-name-mismatch": { enabled: true } },
    });
    return violations.map((v) => ({
      text: `${v.impact} ${v.id} → ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 2)
        .join(", ")}`,
      failing:
        v.tags.some((t) => /^wcag\d/.test(t)) &&
        (v.impact === "serious" || v.impact === "critical"),
    }));
  }, selector);
  record(
    "(axe)",
    `no serious WCAG violations in the open ${label} (best-practice findings listed, not failed)`,
    violations.map((v) => v.text).join("; ") || "none",
    !violations.some((v) => v.failing),
  );
}

/** Tabs up to `max` times until `match(focus)`. Returns the focus, or null. */
async function tabTo(page, match, max = 12) {
  for (let i = 0; i < max; i++) {
    await press(page, "Tab");
    const focus = await focusNow(page);
    if (match(focus)) return focus;
  }
  return null;
}

/** Checks what the focused text box holds after `key`. */
async function expectBoxValue(page, key, expected, value) {
  const found = await page.evaluate(() => document.activeElement.value);
  record(key, expected, JSON.stringify(found), found === value);
}

async function visibleText(page, selector) {
  return page.evaluate((s) => {
    return [...document.querySelectorAll(s)]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          box.width > 1 &&
          box.height > 1 &&
          style.visibility !== "hidden" &&
          style.clip !== "rect(0px, 0px, 0px, 0px)"
        );
      })
      .map((el) => el.textContent.trim())
      .filter(Boolean)
      .join(" | ");
  }, selector);
}

// ── Flows ────────────────────────────────────────────────────────────────────

async function findProduct() {
  const page = await open("/collections/all", 1440);
  const paths = await page.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll('main a[href^="/products/"]')].map(
        (a) => a.getAttribute("href").split("?")[0],
      ),
    ),
  ]);
  await page.close();
  for (const path of paths.slice(0, 12)) {
    const candidate = await open(path, 1440);
    const ok = await candidate.evaluate(
      () =>
        document.querySelectorAll("[data-product-form] fieldset a").length >= 2 &&
        !document.querySelector("[data-testid=add-to-cart]")?.getAttribute("aria-disabled") &&
        // The flow adds the option after the selected one to the cart, so it must be in stock.
        !/Sold out/.test(
          document.querySelector("[data-product-form] fieldset a[aria-current=true]")
            ?.nextElementSibling?.textContent ?? "Sold out",
        ),
    );
    await candidate.close();
    if (ok) return path;
  }
  return null;
}

async function mobileMenu() {
  startScreen("Mobile menu (390px)");
  const page = await open("/", 390);
  // The first stop in the page's tab order (Shopify's cookie banner is removed above).
  const first = await page.evaluate(() => {
    const stop = [
      ...document.querySelectorAll("a[href], button, input, select, textarea, summary, [tabindex]"),
    ].find(
      (el) =>
        el.tabIndex >= 0 &&
        !el.closest("dialog:not([open]), [inert]") &&
        !el.matches(":disabled") &&
        el.checkVisibility(),
    );
    stop?.focus();
    return stop?.textContent?.trim() ?? "";
  });
  record(
    "(order)",
    "The skip link is the first stop in the page",
    JSON.stringify(first),
    /skip to content/i.test(first),
  );
  await step(page, "Tab", "Menu button", (f) => f.role === "button" && f.name === "Menu");
  await step(
    page,
    "Enter",
    "Opens the menu dialog; focus on Close menu inside it",
    (f) => f.dialog === "mobile-nav-drawer" && /close menu/i.test(f.name),
  );
  await checkAxeIn(page, "#mobile-nav-drawer", "menu");
  // NVDA reads a dialog's loose text and links as its description when it opens ("Menu, dialog,
  // Account Account"), but skips what's inside a landmark.
  const loose = await page.evaluate(() =>
    [...document.querySelectorAll("#mobile-nav-drawer a[href]")]
      .filter((a) => !a.closest("nav"))
      .map((a) => a.textContent.trim()),
  );
  record(
    "(structure)",
    "Every link in the menu dialog sits inside its nav landmark",
    loose.join(", ") || "all inside",
    loose.length === 0,
  );
  // Every tab stop in the dialog in DOM order (visual order here: one column, top to bottom).
  const order = await page.evaluate(() =>
    [...document.querySelectorAll("#mobile-nav-drawer :is(a[href], button, summary)")]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => (el.getAttribute("aria-label") ?? el.textContent).trim()),
  );
  // Chrome joins the hidden ", 2 of 4" to the name with a space ("Dogs , 2 of 4").
  const tidy = (name) => name.replace(/\s+,/g, ",");
  for (const key of ["Tab", "Shift+Tab"]) {
    const visited = [];
    let left = false;
    for (let i = 0; i < order.length + 2; i++) {
      await press(page, key);
      const f = await focusNow(page);
      if (f.tag === "body") continue; // the browser's own UI, between the last stop and the first
      if (f.dialog !== "mobile-nav-drawer") left = describe(f);
      else if (visited.at(-1) !== tidy(f.name)) visited.push(tidy(f.name));
    }
    // Each stop must be the one after the previous, wrapping from the last to the first.
    const expected = key === "Tab" ? order : [...order].reverse();
    const after = (name) => expected[(expected.indexOf(name) + 1) % expected.length];
    const inOrder = visited.every((name, i) => i === 0 || after(visited[i - 1]) === name);
    const complete = expected.every((name) => visited.includes(name));
    record(
      `${key} ×${order.length + 2}`,
      `Reaches every control in the dialog, in ${key === "Tab" ? "" : "reverse "}order, and never leaves it`,
      left ? `left the dialog: ${left}` : visited.join(" → "),
      !left && inOrder && complete,
    );
  }
  await page.focus("#mobile-nav-drawer summary");
  const sectionOpen = () =>
    page.evaluate(() => document.querySelector("#mobile-nav-drawer details").open);
  const before = await sectionOpen();
  await step(
    page,
    "Enter",
    "A section's summary toggles its sub-menu",
    async () => (await sectionOpen()) !== before,
  );
  await step(page, "Space", "Space toggles it back", async () => (await sectionOpen()) === before);
  await step(
    page,
    "Escape",
    "Closes the menu; focus returns to the Menu button",
    (f) => f.name === "Menu" && !f.dialog,
  );
  await page.close();
}

async function searchDrawer() {
  startScreen("Search drawer (390px)");
  const page = await open("/", 390);
  await page.evaluate(() =>
    [...document.querySelectorAll('header a[aria-label="Search"]')]
      .find((a) => a.offsetParent)
      ?.focus(),
  );
  await step(
    page,
    "Enter",
    "Opens the search dialog; focus in the search field",
    (f) => f.dialog === "search-drawer" && f.tag === "input",
  );
  const since = await now(page);
  await page.keyboard.type("dog", { delay: 80 });
  await sleep(ANNOUNCE_WAIT_MS);
  const said = await announcements(page, since);
  const count = said.find((a) => /suggestion/i.test(a.text));
  record(
    "type “dog”",
    "The suggestion count is announced from inside the dialog",
    count ? `"${count.text}" in #${count.dialog}` : JSON.stringify(said),
    count?.dialog === "search-drawer",
  );
  await checkAxeIn(page, "#search-drawer", "search drawer");
  await step(
    page,
    "Tab",
    "Close button",
    (f) => f.dialog === "search-drawer" && /close/i.test(f.name),
  );
  await step(
    page,
    "Escape",
    "Closes; focus returns to the Search link",
    (f) => f.name === "Search" && !f.dialog,
  );
  // WebKit sometimes focuses the dialog itself as it opens, where typing is lost. Do the same here.
  await page.evaluate(() => {
    document.activeElement.click();
    const dialog = document.getElementById("search-drawer");
    dialog.tabIndex = -1;
    dialog.focus();
    dialog.removeAttribute("tabindex");
  });
  await sleep(300);
  const field = await page.evaluate(() => document.activeElement?.id);
  record(
    "(focus slips)",
    "Focus that lands on the dialog itself as it opens goes to the search field",
    `focus on #${field}`,
    field === "search-drawer-query",
  );
  await page.close();
}

/**
 * A tap on the page beside the menu, search or cart closes it and does nothing else: the page's
 * own buttons and links are right under the tap (app/lib/light-dismiss.ts).
 */
async function pressOutside() {
  startScreen("Tapping outside the menu, search and cart (390px)");
  const page = await open("/", 390);
  const openDialogs = () =>
    page.$$eval("dialog[open]", (dialogs) => dialogs.map((dialog) => dialog.id).join(", "));
  for (const [id, opener] of [
    ["mobile-nav-drawer", '[data-testid="nav-trigger"]'],
    ["search-drawer", 'header a[aria-label="Search"]'],
    ["cart-drawer", '[data-testid="cart-trigger"]'],
  ]) {
    // Level with the header's buttons, and halfway down the page.
    for (const y of [60, 400]) {
      await page.evaluate((opener) => {
        const control = [...document.querySelectorAll(opener)].find((el) => el.offsetParent);
        control?.focus();
        control?.click();
      }, opener);
      await sleep(500);
      const box = await page.evaluate((id) => {
        const { left, right } = document.getElementById(id).getBoundingClientRect();
        return { left, right };
      }, id);
      // The strip of page is on the right of the menu and on the left of the other two.
      const outside = box.left > 0 ? box.left / 2 : (box.right + 390) / 2;
      // Inside, on the bar at the top: further down are links, which close it to navigate.
      await page.touchscreen.tap((box.left + box.right) / 2, 30);
      await sleep(300);
      const afterInside = await openDialogs();
      const url = page.url();
      await page.touchscreen.tap(outside, y);
      await sleep(500);
      const afterOutside = await openDialogs();
      const focusReturned = await page.evaluate(
        (opener) => document.activeElement?.matches(opener) ?? false,
        opener,
      );
      record(
        `tap at ${y}px`,
        `#${id}: a tap inside leaves it open; one outside closes it, opens nothing else and returns focus`,
        `open after inside: ${afterInside || "none"}; after outside: ${afterOutside || "none"}; focus returned: ${focusReturned}`,
        afterInside === id && afterOutside === "" && page.url() === url && focusReturned,
      );
    }
  }
  await page.close();
}

/**
 * A finger moved on an open dialog, or on the page beside it, leaves the page where it was
 * (app/lib/touch-scroll-lock.ts). The body's own scroll lock is switched off first, because Safari
 * on iPhone doesn't keep to it and Chrome does.
 */
async function pageStaysStill() {
  startScreen("Swiping on an open dialog (390px)");
  const page = await open("/collections/all", 390);
  await page.addStyleTag({ content: "body { overflow: visible !important }" });
  const swipe = async (x, y, distance) => {
    const finger = await page.touchscreen.touchStart(x, y);
    for (let moved = 1; moved <= 10; moved++) await finger.move(x, y + (distance * moved) / 10);
    await finger.end();
    await sleep(400);
  };
  const scrollY = () => page.evaluate(() => Math.round(window.scrollY));

  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await swipe(200, 500, -200);
  const free = await scrollY();
  record("swipe", "With nothing open, the page scrolls", `600 → ${free}`, free > 600);

  for (const [id, opener] of [
    ["mobile-nav-drawer", '[data-testid="nav-trigger"]'],
    ["search-drawer", 'header a[aria-label="Search"]'],
    ["cart-drawer", '[data-testid="cart-trigger"]'],
    ["collection-filter-drawer", 'main button[command="show-modal"]'],
    ["quick-add-sheet", "main a.pw-quick-add"],
  ]) {
    await page.evaluate((opener) => {
      const control = [...document.querySelectorAll(opener)].find((el) => el.offsetParent);
      control?.focus({ preventScroll: true });
      control?.click();
    }, opener);
    await sleep(1500);
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    const box = await page.evaluate((id) => {
      const dialog = document.getElementById(id);
      const { left, right, top } = dialog.getBoundingClientRect();
      return { left, right, top, open: dialog.open };
    }, id);
    const middle = (box.left + box.right) / 2;
    // The strip of page beside a drawer, or above a sheet.
    const beside = box.left > 0 ? box.left / 2 : box.right < 390 ? (box.right + 390) / 2 : 195;
    const moved = [];
    let closed = false;
    for (const [x, y] of [
      [middle, box.top + 40],
      [middle, 500],
      [middle, 780],
      [beside, box.top > 0 ? box.top / 2 : 500],
    ]) {
      for (const distance of [-200, 200]) {
        await swipe(x, y, distance);
        moved.push(await scrollY());
        const stillOpen = await page.evaluate((id) => document.getElementById(id).open, id);
        // Dragging a sheet down by its bar is meant to close it.
        const bar = box.top > 0 && y === box.top + 40 && distance > 0;
        if (!stillOpen && !bar) closed = true;
        await page.evaluate((id) => {
          const dialog = document.getElementById(id);
          if (!dialog.open) dialog.showModal();
          window.scrollTo({ top: 600, behavior: "instant" });
        }, id);
      }
    }
    record(
      "swipe",
      `#${id}: swiping on its top, middle, bottom or beside it doesn't move the page or close it`,
      `open: ${box.open}; closed by a swipe: ${closed}; page at ${moved.join(", ")}`,
      box.open && !closed && moved.every((y) => y === 600),
    );
    await page.evaluate((id) => document.getElementById(id).close(), id);
    await sleep(500);
  }
  await page.close();
}

/** The price filter's slider: arrow keys fill the Min box, then the products update and focus stays. */
async function priceSlider() {
  startScreen("Price slider (1440px)");
  const page = await open("/collections/all", 1440);
  const priceNow = () =>
    page.evaluate(() => {
      const box = document.querySelector('aside input[name="filter.v.price.gte"]');
      const url = new URLSearchParams(location.search).get("filter.v.price.gte");
      return `box ${box.value || "empty"}, URL ${url || "empty"}`;
    });
  await page.evaluate(() => document.querySelector('aside input[type="range"]')?.focus());
  const since = await now(page);
  await press(page, "ArrowRight");
  await press(page, "ArrowRight");
  await page
    .waitForFunction(() => location.search.includes("filter.v.price.gte=2"), { timeout: 10_000 })
    .catch(() => {});
  await sleep(ANNOUNCE_WAIT_MS);
  const picked = await priceNow();
  record("ArrowRight ×2", "The minimum becomes 2", picked, picked === "box 2, URL 2");
  const focus = await focusNow(page);
  record("(focus)", "Stays on the handle", describe(focus), focus.name === "Minimum price");
  const said = await announcements(page, since);
  record(
    "(status)",
    "The new number of products is announced",
    JSON.stringify(said.map((a) => a.text)),
    said.some((a) => /product|Showing/.test(a.text)),
  );
  await press(page, "Home");
  await page
    .waitForFunction(() => !/price\.gte=\d/.test(location.search), { timeout: 10_000 })
    .catch(() => {});
  const cleared = await priceNow();
  record("Home", "No minimum again", cleared, cleared === "box empty, URL empty");

  // Regression: with the handles close together, pressing one could take hold of the other, and a
  // price typed in pence was spoken rounded to the pound.
  for (const [min, max] of [
    ["20.50", "30"],
    ["30", "30"],
  ]) {
    await page.goto(`${BASE}/collections/all?filter.v.price.gte=${min}&filter.v.price.lte=${max}`, {
      waitUntil: "networkidle2",
    });
    const close = await page.evaluate(() => {
      const handles = [...document.querySelectorAll("aside .price-slider-handle")];
      handles[0]?.scrollIntoView({ block: "center" });
      return handles.map((handle, index) => {
        const box = handle.getBoundingClientRect();
        const target = parseFloat(getComputedStyle(handle, "::after").width) * (2.75 / 1.5);
        const at = Number(handle.style.getPropertyValue("--at"));
        const centre = box.left + target / 2 + (box.width - target) * at;
        // A pixel to its own side: with both at one price, each keeps its own half.
        const hit = document.elementFromPoint(centre + (index ? 1 : -1), box.top + box.height / 2);
        const input = handle.querySelector("input");
        return { own: hit === input, says: input.getAttribute("aria-valuetext") };
      });
    });
    record(
      "(press)",
      `Handles at £${min} and £${max}: pressing each one takes hold of it, and it says its exact price`,
      JSON.stringify(close),
      close.length === 2 &&
        close.every((handle) => handle.own) &&
        close[0].says === `£${min}` &&
        close[1].says === `£${max}`,
    );
  }

  // What the slider shows and says, the boxes, the chip and the products always agree. Each of
  // these used to show one range and apply another, or apply one that finds nothing.
  const agree = () =>
    page.evaluate(() => {
      const values = (type) => [...document.querySelectorAll(`aside input[type="${type}"]`)];
      const url = new URLSearchParams(location.search);
      return {
        boxes: values("number").map((input) => input.value),
        says: values("range").map((input) => input.getAttribute("aria-valuetext")),
        url: ["gte", "lte"].map((end) => url.get(`filter.v.price.${end}`) ?? ""),
        chip: document.querySelector('[aria-label="Active filters"] a')?.textContent ?? "",
        products: document.querySelectorAll("#product-grid > li").length,
      };
    });
  const openAt = (query) =>
    page.goto(`${BASE}/collections/all?${query}`, { waitUntil: "networkidle2" });
  const focusField = (type, index) =>
    page.evaluate(
      (t, i) => document.querySelectorAll(`aside input[type="${t}"]`)[i]?.focus(),
      type,
      index,
    );
  /** Waits for the edit to be sent and the products to load. */
  const applied = async () => {
    await sleep(600);
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 15_000 }).catch(() => {});
    return agree();
  };

  await openAt("filter.v.price.gte=80&filter.v.price.lte=20");
  const shared = await agree();
  record(
    "(link)",
    "A link with £80 as the minimum and £20 as the maximum shows £20 to £80 everywhere",
    JSON.stringify(shared),
    shared.boxes.join() === "20,80" &&
      shared.says.join() === "£20,£80" &&
      shared.url.join() === "20,80" &&
      /£20.*£80/.test(shared.chip) &&
      shared.products > 0,
  );

  await openAt("filter.v.price.lte=20");
  await focusField("number", 0);
  await page.keyboard.type("80", { delay: 80 });
  const typing = await applied();
  record(
    "type “80”",
    "In Min, with £20 in Max: £20 to £80 is applied, and the boxes aren't changed while in use",
    JSON.stringify(typing),
    typing.boxes.join() === "80,20" &&
      typing.says.join() === "£20,£80" &&
      typing.url.join() === "20,80",
  );
  await press(page, "Tab");
  const between = await agree();
  await press(page, "Tab");
  const tidied = await agree();
  record(
    "Tab ×2",
    "The boxes swap once focus has left both of them",
    `${between.boxes} → ${tidied.boxes}`,
    between.boxes.join() === "80,20" && tidied.boxes.join() === "20,80",
  );

  await openAt("filter.v.price.gte=5000");
  const dear = await agree();
  record(
    "(link)",
    "A minimum above the dearest price is announced as it is, not as the end of the slider",
    JSON.stringify(dear),
    dear.boxes[0] === "5000" && dear.says[0] === "£5000" && dear.products === 0,
  );

  await openAt("filter.v.price.gte=20.50");
  await focusField("range", 0);
  await press(page, "ArrowRight");
  const step = await applied();
  record(
    "ArrowRight",
    "From £20.50, the next stop is £21",
    JSON.stringify(step),
    step.boxes[0] === "21" && step.url[0] === "21",
  );

  await openAt("");
  await focusField("range", 1);
  await press(page, "Home");
  const cheapest = await applied();
  record(
    "Home",
    "On the maximum: it stops at the cheapest price, which still finds a product",
    JSON.stringify(cheapest),
    Number(cheapest.boxes[1]) > 0 && cheapest.boxes[1] === cheapest.url[1] && cheapest.products > 0,
  );

  // Regression: a search filtered down to nothing took the filters away, and focus with them.
  await page.goto(`${BASE}/search?q=bed&filter.v.price.lte=1`, { waitUntil: "networkidle2" });
  await focusField("range", 1);
  const emptied = await now(page);
  await press(page, "ArrowRight");
  await page
    .waitForFunction(() => location.search.includes("price.lte=2"), { timeout: 10_000 })
    .catch(() => {});
  await sleep(ANNOUNCE_WAIT_MS);
  const kept = await focusNow(page);
  const heard = await announcements(page, emptied);
  record(
    "ArrowRight",
    "On a search with nothing in that price range, focus stays and the count is announced",
    `${describe(kept)}; ${JSON.stringify(heard.map((a) => a.text))}`,
    kept.name === "Maximum price" && heard.some((a) => /^0 results/.test(a.text)),
  );
  await page.close();
}

/**
 * Choosing and removing filters: the new count is announced once, from the open sheet on phones,
 * and removing a filter never drops focus, although it takes the pressed chip away.
 */
async function filters() {
  startScreen("Choosing and removing filters (390px and 1440px)");
  const texts = (said) => JSON.stringify(said.map((a) => `${a.text} (${a.dialog ?? "page"})`));
  /** Presses `key` on the focused control and waits for the list to change and be announced. */
  const change = async (page, key) => {
    const since = await now(page);
    const before = await page.evaluate(() => location.search);
    await press(page, key);
    await page
      .waitForFunction((search) => location.search !== search, { timeout: 20_000 }, before)
      .catch(() => {});
    await sleep(ANNOUNCE_WAIT_MS);
    return announcements(page, since);
  };
  const isCount = (a) => /product|Showing|result/.test(a.text);
  const focusOn = (page, selector, text) =>
    page.evaluate(
      (s, t) =>
        [...document.querySelectorAll(s)].find((el) => !t || el.textContent.trim() === t)?.focus(),
      selector,
      text,
    );
  const CHIPS = '[role="region"][aria-label="Active filters"] a';

  const phone = await open("/collections/all", 390);
  await focusOn(phone, 'main button[command="show-modal"]');
  await press(phone, "Enter");
  await focusOn(phone, "#collection-filter-drawer input[type=checkbox]");
  const chosen = await change(phone, "Space");
  const kept = await focusNow(phone);
  record(
    "Space",
    "Ticking a filter in the sheet: focus stays, and the count is announced once, from the sheet",
    `${describe(kept)}; ${texts(chosen)}`,
    kept.role === "checkbox" &&
      chosen.length === 1 &&
      isCount(chosen[0]) &&
      chosen[0].dialog === "collection-filter-drawer",
  );
  await press(phone, "Escape");
  await focusOn(phone, CHIPS);
  const removed = await change(phone, "Enter");
  const onFilter = await focusNow(phone);
  record(
    "Enter",
    "Removing the only filter: focus goes to the Filter button, and the count is announced once",
    `${describe(onFilter)}; ${texts(removed)}`,
    /^Filter/.test(onFilter.name) &&
      onFilter.role === "button" &&
      removed.length === 1 &&
      isCount(removed[0]),
  );
  await phone.close();

  const desktop = await open(
    "/collections/all?filter.v.availability=1&filter.v.price.gte=1&filter.v.price.lte=100",
    1440,
  );
  const clear = await desktop.evaluate((s) => {
    const link = [...document.querySelectorAll(s)].find((a) => a.textContent === "Clear all");
    const { width, height } = link.getBoundingClientRect();
    return { width, height };
  }, CHIPS);
  record(
    "(size)",
    "Clear all is at least 44px each way",
    `${clear.width} × ${clear.height}`,
    clear.width >= 44 && clear.height >= 44,
  );
  await focusOn(desktop, CHIPS);
  const one = await change(desktop, "Enter");
  const next = await focusNow(desktop);
  record(
    "Enter",
    "Removing one of two filters: focus goes to the other's chip, and the count is announced once",
    `${describe(next)}; ${texts(one)}`,
    /^Remove .* filter$/.test(next.name) && one.length === 1 && isCount(one[0]),
  );
  await focusOn(desktop, CHIPS, "Clear all");
  const all = await change(desktop, "Enter");
  const start = await desktop.evaluate(() => {
    const el = document.activeElement;
    return el === document.querySelector("aside summary") ? "first group" : el.outerHTML;
  });
  record(
    "Enter",
    "Clear all: focus goes to the start of the filters, and the count is announced once",
    `${start.slice(0, 80)}; ${texts(all)}`,
    start === "first group" && all.length === 1 && isCount(all[0]),
  );
  await desktop.goto(`${BASE}/collections/all?filter.v.price.gte=100000`, {
    waitUntil: "networkidle2",
  });
  await focusOn(desktop, "main a", "Clear all filters");
  await change(desktop, "Enter");
  const fromEmpty = await focusNow(desktop);
  record(
    "Enter",
    "Clear all filters, with nothing found: focus goes to the start of the filters too",
    describe(fromEmpty),
    fromEmpty.tag === "summary",
  );
  await desktop.close();
}

async function bottomSheets() {
  startScreen("Filter and quick add sheets (390px)");
  const page = await open("/collections/all", 390);
  await page.evaluate(() => document.querySelector('main button[command="show-modal"]')?.focus());
  await step(
    page,
    "Enter",
    "Opens the filters; focus on the heading, not a control",
    (f) => f.id === "collection-filter-drawer-title",
  );
  await step(page, "Tab", "Close button", (f) => f.dialog && f.name === "Close");
  // Regression: the ring ran past the sheet's edge, which cut its right side off.
  const room = await page.evaluate(() => {
    const button = document.activeElement.getBoundingClientRect();
    const style = getComputedStyle(document.activeElement);
    const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const sheet = document.activeElement.closest("dialog").getBoundingClientRect();
    return Math.min(sheet.right - button.right, button.top - sheet.top) - ring;
  });
  record("(focus)", "The Close button's focus ring fits inside the sheet", `${room}px`, room >= 0);
  await press(page, "Shift+Tab");
  await step(
    page,
    "Enter",
    "Backwards to the bar: Enter makes the sheet taller, so dragging isn't needed (2.5.7)",
    (f) => f.name === "Make panel shorter",
  );
  // Regression: after a drag, the bar ignored Enter until it was pressed with a pointer again.
  // The sheet has to finish growing first, or this reads where the bar was on its way up.
  await sleep(500);
  const bar = await page.evaluate(() => {
    const box = document.activeElement.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + 12 };
  });
  await page.mouse.move(bar.x, bar.y);
  await page.mouse.down();
  await page.mouse.move(bar.x, bar.y + 100, { steps: 4 });
  await page.mouse.up();
  const dragged = await page.evaluate(() => document.activeElement.getAttribute("aria-label"));
  record(
    "(drag)",
    "Dragging down makes the sheet shorter",
    dragged,
    dragged === "Make panel taller",
  );
  await step(
    page,
    "Enter",
    "After dragging the sheet down a step, Enter on the bar still works",
    (f) => f.name === "Make panel shorter",
  );
  await sleep(500);
  await page.mouse.move(bar.x, bar.y);
  await page.mouse.down();
  await page.mouse.move(bar.x, bar.y + 60, { steps: 4 });
  await step(page, "Escape", "Closes in the middle of a drag; focus returns to Filter", (f) =>
    /^Filter/.test(f.name),
  );
  await page.mouse.up();
  await press(page, "Enter");
  await press(page, "Shift+Tab");
  await step(
    page,
    "Enter",
    "Reopened after that, Enter on the bar still works",
    (f) => f.name === "Make panel shorter",
  );
  await step(page, "Escape", "Closes; focus returns to Filter", (f) => /^Filter/.test(f.name));

  await page.evaluate(() => document.querySelector("main a.pw-quick-add")?.focus());
  await step(
    page,
    "Enter",
    "Opens quick add, not the product page; focus on the product's name",
    (f) => f.id === "quick-add-sheet-title",
  );
  const ready = await page
    .waitForSelector("#quick-add-sheet input[type=radio]:checked", { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  record("(load)", "The options load, with one chosen", String(ready), ready);
  await checkAxeIn(page, "#quick-add-sheet", "quick add sheet");
  // The first option with a choice to make: an option can have one value (one colour, many sizes).
  await page.evaluate(() => {
    const groups = [...document.querySelectorAll("#quick-add-sheet fieldset")];
    const choice = groups.find((group) => group.querySelectorAll("input").length > 1);
    choice?.querySelector("input:checked")?.focus();
  });
  const before = await page.evaluate(() => document.activeElement.value);
  await press(page, "ArrowDown");
  const after = await page.evaluate(() => [
    document.activeElement.value,
    document.activeElement.checked,
  ]);
  record(
    "ArrowDown",
    "Chooses the next option",
    `${before} → ${after[0]}`,
    after[0] !== before && after[1],
  );
  await step(
    page,
    "Escape",
    "Closes; focus returns to the card's quick-add button",
    (f) => /^Choose options for/.test(f.name) && !f.dialog,
  );
  await page.close();
}

async function footerMenus() {
  startScreen("Footer link groups (390px)");
  const page = await open("/", 390);
  const groups = await page.$$eval("footer details", (all) => all.map((group) => group.open));
  record(
    "(load)",
    "The link groups start closed",
    JSON.stringify(groups),
    groups.length > 0 && groups.every((isOpen) => !isOpen),
  );
  await page.evaluate(() => document.querySelector("footer details summary").focus());
  await press(page, "Enter");
  const opened = await page.$eval("footer details", (group) => group.open);
  record("Enter", "Opens the first group", String(opened), opened);
  await step(page, "Tab", "Onto its first link", (f) => f.tag === "a");
  await press(page, "Shift+Tab");
  await press(page, "Space");
  const closed = await page.$eval("footer details", (group) => !group.open);
  record("Space", "Closes it again", String(closed), closed);
  await page.close();
}

async function productAndCart(productPath) {
  startScreen(`Product page and cart drawer (390px) ${productPath}`);
  let failCart = false;
  const page = await open(productPath, 390, {
    setup: {
      intercept: (request) => {
        if (
          failCart &&
          new URL(request.url()).pathname === "/api/cart" &&
          request.method() === "POST"
        ) {
          request.respond({ status: 503, contentType: "text/plain", body: "Service Unavailable" });
          return true;
        }
        return false;
      },
    },
  });
  const title = await page.evaluate(() => document.querySelector("h1").textContent.trim());
  await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    h1.tabIndex = -1;
    h1.focus();
  });
  // Tab from the title to the option values (a price may come first on some pages).
  const firstOption = await tabTo(
    page,
    (f) => f.tag === "a" && Boolean(f.name) && f.id !== "product-add-to-cart",
    3,
  );
  record(
    "Tab",
    "From the title, Tab reaches the option values",
    firstOption ? describe(firstOption) : "not reached",
    Boolean(firstOption),
  );
  // Shopify lists the values in the merchant's order, so the selected one isn't always first.
  const isCurrent = () =>
    page.evaluate(() => document.activeElement.getAttribute("aria-current") === "true");
  let reachedCurrent = await isCurrent();
  for (let i = 0; i < 40 && !reachedCurrent; i++) {
    await press(page, "Tab");
    if (!(await page.evaluate(() => document.activeElement.matches("[data-product-form] a"))))
      break;
    reachedCurrent = await isCurrent();
  }
  record(
    "Tab…",
    "One of them is the selected option, with aria-current=true",
    describe(await focusNow(page)),
    reachedCurrent,
  );
  const next = await step(page, "Tab", "Next option value", (f) => f.tag === "a");
  const since = await now(page);
  await step(
    page,
    "Enter",
    "Choosing it keeps focus on the same option",
    (f) => f.tag === "a" && f.name === next.name,
  );
  await sleep(800);
  const chosen = (await announcements(page, since)).find((a) => /selected/.test(a.text));
  record(
    "(announce)",
    "The choice and its price or stock are announced",
    chosen?.text ?? "nothing",
    Boolean(chosen),
  );

  // Past every remaining option value: some products have 20 or more sizes.
  const box = await tabTo(page, (f) => f.id === "quantity", 40);
  record("Tab…", "Reach the quantity box", box ? describe(box) : "not reached", Boolean(box));
  await press(page, "Backspace");
  await expectBoxValue(page, "Backspace", "The box can be emptied", "");
  await press(page, "5");
  await expectBoxValue(page, "5", "Typing 5 then gives 5, not 15", "5");
  await press(page, "Backspace");
  const settleAt = await now(page);
  await step(
    page,
    "Enter",
    "Enter in an empty box adds nothing: focus stays there and the drawer stays shut",
    (f) => f.id === "quantity",
  );
  await expectBoxValue(page, "Enter", "The box settles on 1", "1");
  await sleep(ANNOUNCE_WAIT_MS);
  const settled = (await announcements(page, settleAt)).find((a) => a.text === "Quantity 1");
  record(
    "(announce)",
    "The quantity it settled on is announced",
    settled?.text ?? "nothing",
    Boolean(settled),
  );
  await press(page, "Backspace");
  await step(
    page,
    "Tab",
    "Leaving the box empty goes on to Increase quantity",
    (f) => f.name === "Increase quantity",
  );
  const left = await page.evaluate(() => document.querySelector("#quantity").value);
  record("(state)", "The box it left has settled on 1", JSON.stringify(left), left === "1");
  await step(
    page,
    "Enter",
    "Quantity goes to 2; focus stays on Increase",
    (f) => f.name === "Increase quantity",
  );
  await tabTo(page, (f) => f.id === "product-add-to-cart", 3);
  await step(
    page,
    "Shift+Tab",
    "Back to Increase quantity, the control before it",
    (f) => f.name === "Increase quantity",
  );
  await step(page, "Tab", "Forward to Add to cart again", (f) => f.id === "product-add-to-cart");

  // Watch the button while the add is in flight: aria-disabled, never disabled, keeps focus.
  await page.evaluate(() => {
    window.__busy = [];
    const button = document.getElementById("product-add-to-cart");
    new MutationObserver(() =>
      window.__busy.push({
        ariaDisabled: button.getAttribute("aria-disabled"),
        disabled: button.disabled,
        focused: document.activeElement === button,
      }),
    ).observe(button, { attributes: true });
  });
  const addAt = await now(page);
  await press(page, "Enter");
  await page.waitForSelector("#cart-drawer[open]", { timeout: 15_000 }).catch(() => null);
  const busy = await page.evaluate(() => window.__busy);
  const sawBusy = busy.some((b) => b.ariaDisabled === "true");
  record(
    "Enter (busy)",
    "While adding, Add to cart is aria-disabled, never disabled, and keeps focus",
    JSON.stringify(busy.slice(0, 2)),
    sawBusy && busy.every((b) => !b.disabled && b.focused),
  );
  const inDrawer = await focusNow(page);
  record(
    "Enter",
    "The cart drawer opens with focus inside it",
    describe(inDrawer),
    inDrawer.dialog === "cart-drawer",
  );
  await sleep(ANNOUNCE_WAIT_MS);
  const said = await announcements(page, addAt);
  const added = said.find((a) => /added to your cart/.test(a.text));
  record(
    "(announce)",
    `"<product>, <chosen option> added to your cart." from inside the open dialog, after focus moved there`,
    added
      ? `"${added.text}" in #${added.dialog}, focus in dialog: ${added.focusInOpenDialog}`
      : JSON.stringify(said.map((a) => a.text)),
    Boolean(added) &&
      added.dialog === "cart-drawer" &&
      added.focusInOpenDialog &&
      added.text.startsWith(title) &&
      // The option's name ends with its place in the list ("30cm, 2 of 3"); the message has the value.
      added.text.includes(withoutPosition(next.name)),
  );
  record(
    "(timing)",
    `It comes after the page has stopped changing (still for ${STILL_BEFORE_ANNOUNCE_MS} ms or more)`,
    added ? `still for ${Math.round(added.stillFor)} ms` : "no announcement",
    Boolean(added) && added.stillFor >= STILL_BEFORE_ANNOUNCE_MS,
  );
  const inert = said.filter((a) => a.openDialog && a.dialog !== a.openDialog);
  record(
    "(announce)",
    "Nothing is written to a live region the open dialog has made inert",
    inert.map((a) => a.text).join(" | ") || "none",
    inert.length === 0,
  );
  const description = await page.evaluate(
    () =>
      document.getElementById(
        document.querySelector("#cart-drawer").getAttribute("aria-describedby") ?? "",
      )?.textContent ?? "",
  );
  record(
    "(name)",
    "The dialog has a short description: item count and total",
    JSON.stringify(description),
    /\d+ items?, estimated total/.test(description),
  );
  const badgeHidden = await page.evaluate(() =>
    document.querySelector("#cart-drawer .cart-count-badge")?.getAttribute("aria-hidden"),
  );
  record(
    "(name)",
    "The count badge is hidden from screen readers, since the description says it",
    `aria-hidden=${badgeHidden}`,
    badgeHidden === "true",
  );
  await checkAxeIn(page, "#cart-drawer", "cart drawer");

  await tabTo(page, (f) => /^Increase quantity for/.test(f.name));
  const lineAt = await now(page);
  await step(
    page,
    "Enter",
    "Increase a line: focus stays on the button",
    (f) => /^Increase quantity for/.test(f.name) && f.dialog === "cart-drawer",
  );
  await sleep(ANNOUNCE_WAIT_MS);
  const quantity = (await announcements(page, lineAt)).find((a) =>
    /quantity \d+\. Estimated total/.test(a.text),
  );
  record(
    "(announce)",
    "The new quantity and total, from inside the dialog",
    quantity ? `"${quantity.text}" in #${quantity.dialog}` : "nothing",
    quantity?.dialog === "cart-drawer",
  );

  await step(
    page,
    "Shift+Tab",
    "Back to the line's quantity box",
    (f) => /^Quantity for/.test(f.name) && f.dialog === "cart-drawer",
  );
  const lineQuantity = await page.evaluate(() => document.activeElement.value);
  const clearAt = await now(page);
  await press(page, "Backspace");
  await expectBoxValue(page, "Backspace", "The line's box can be emptied", "");
  await press(page, "Tab");
  await sleep(ANNOUNCE_WAIT_MS);
  const kept = await page.evaluate(
    () => document.querySelector('#cart-drawer input[name="quantity"]')?.value ?? "no line",
  );
  record(
    "Tab",
    "Leaving it empty keeps the line, with the quantity it had",
    JSON.stringify(kept),
    kept === lineQuantity,
  );
  const restored = (await announcements(page, clearAt)).find((a) =>
    a.text.endsWith(`, quantity ${lineQuantity}.`),
  );
  record(
    "(announce)",
    "The quantity put back is announced, from inside the dialog",
    restored ? `"${restored.text}" in #${restored.dialog}` : "nothing",
    restored?.dialog === "cart-drawer",
  );

  await tabTo(page, (f) => /^Remove /.test(f.name), 4);
  const removeAt = await now(page);
  await step(
    page,
    "Enter",
    "Remove the only line: focus moves to the Cart heading",
    (f) => f.id === "cart-drawer-title",
  );
  await sleep(ANNOUNCE_WAIT_MS);
  const removed = (await announcements(page, removeAt)).find((a) => /removed/.test(a.text));
  record(
    "(announce)",
    "The removal, from inside the dialog",
    removed ? `"${removed.text}" in #${removed.dialog}` : "nothing",
    removed?.dialog === "cart-drawer" && /cart is empty/.test(removed.text),
  );
  await step(
    page,
    "Escape",
    "Closes the drawer; focus returns to Add to cart",
    (f) => f.id === "product-add-to-cart",
  );

  failCart = true;
  const failAt = await now(page);
  await step(
    page,
    "Enter",
    "Forced failure (503): the drawer stays shut and focus stays on Add to cart",
    (f) => f.id === "product-add-to-cart" && !f.dialog,
  );
  await sleep(ANNOUNCE_WAIT_MS);
  const shown = await visibleText(page, '[data-product-form] [role="alert"]');
  record(
    "(error)",
    "The failure is shown in words under the button",
    shown || "nothing visible",
    /wrong|try again|couldn/i.test(shown),
  );
  const spoken = await announcements(page, failAt);
  // Only a region a screen reader can reach counts: not one inside a closed dialog, and not one
  // outside an open modal dialog.
  const reachable = spoken.filter((a) =>
    a.openDialog ? a.dialog === a.openDialog : a.dialog === null,
  );
  record(
    "(announce)",
    'The failure is announced from a region a screen reader can reach, and nothing says "added"',
    JSON.stringify(reachable.map((a) => a.text)),
    reachable.some((a) => /wrong|try again/i.test(a.text)) &&
      !spoken.some((a) => /added to your cart/.test(a.text)),
  );
  await page.close();
}

/**
 * Following a link swaps the page without a page load, so the app has to say so and give focus a
 * place (lib/page-focus.ts): on the new page's heading, or left alone with the title announced.
 */
async function pageChanges() {
  startScreen("Moving between pages (1440px)");
  let failProduct = false;
  let holdProduct = null;
  const page = await open("/collections/all", 1440, {
    setup: {
      intercept: (request) => {
        // React Router's request for a product page's data.
        if (!/^\/products\/.*\.data$/.test(new URL(request.url()).pathname)) return false;
        if (failProduct) {
          request.respond({ status: 503, contentType: "text/plain", body: "Service Unavailable" });
          return true;
        }
        if (!holdProduct) return false;
        void holdProduct.then(() => request.continue());
        return true;
      },
    },
  });
  const CARD = "#product-grid a.card-link";
  const facts = () =>
    page.evaluate(() => {
      const heading = document.querySelector("main h1");
      return {
        path: location.pathname,
        y: Math.round(scrollY),
        title: document.title,
        heading: heading?.textContent.trim(),
        onHeading: document.activeElement === heading,
        onMain: document.activeElement?.id === "main-content",
        onBody: document.activeElement === document.body,
        ring: getComputedStyle(document.activeElement).outlineStyle !== "none",
        dialog: document.querySelector("dialog[open]")?.id ?? null,
      };
    });
  /** Does `act`, waits for the page to change, and returns where things are and what was said. */
  const follow = async (act) => {
    const from = await page.evaluate(() => location.pathname);
    const since = await now(page);
    await act();
    await page
      .waitForFunction((path) => location.pathname !== path, { timeout: 20_000 }, from)
      .catch(() => {});
    await sleep(ANNOUNCE_WAIT_MS);
    const said = (await announcements(page, since)).map((a) => a.text);
    return { ...(await facts()), said };
  };
  const focusCard = (index) =>
    page.evaluate((s, i) => document.querySelectorAll(s)[i]?.focus(), CARD, index);
  const show = (f) =>
    `${f.path} at ${f.y}px; focus: ${f.onHeading ? "h1" : f.onMain ? "main" : f.onBody ? "<body>" : "elsewhere"}; ring: ${f.ring}; said: ${JSON.stringify(f.said)}`;

  const first = await facts();
  record("(load)", "The first load leaves focus at the top", show(first), first.onBody);

  await focusCard(0);
  const product = await follow(() => press(page, "Enter"));
  record(
    "Enter",
    "A product link: focus goes to the new page's heading, with a ring, and nothing else is said",
    show(product),
    product.path.startsWith("/products/") &&
      product.onHeading &&
      product.ring &&
      product.y === 0 &&
      product.said.length === 0,
  );
  await step(
    page,
    "Tab",
    "Goes on from the heading, not from the top of the page",
    (f) => f.tag !== "body" && f.name !== "Skip to content",
  );

  await page.focus('header a[href="/collections/all"]');
  const list = await follow(() => press(page, "Enter"));
  record(
    "Enter",
    "A header link, which stays on the page: focus still goes to the new heading",
    show(list),
    list.path === "/collections/all" && list.onHeading && list.said.length === 0,
  );

  // Far enough down that the heading is out of view.
  await focusCard(12);
  const left = await page.evaluate(() => Math.round(scrollY));
  await follow(() => press(page, "Enter"));
  const back = await follow(() => page.evaluate(() => history.back()));
  record(
    "(Back)",
    "Goes back to the same place in the list, and says the page's title once",
    `left at ${left}px; ${show(back)}`,
    left > 600 &&
      Math.abs(back.y - left) <= 2 &&
      back.said.length === 1 &&
      back.said[0] === back.title,
  );

  // Back with the cart open: it's in the layout, so it would stay open over the other page.
  await focusCard(0);
  await follow(() => press(page, "Enter"));
  await page.focus('[data-testid="cart-trigger"]');
  await press(page, "Enter");
  const opened = (await facts()).dialog;
  const behind = await follow(() => page.evaluate(() => history.back()));
  record(
    "(Back)",
    "Closes the cart, which would cover the other page",
    `opened: ${opened}; open after Back: ${behind.dialog ?? "none"}`,
    opened === "cart-drawer" && behind.dialog === null,
  );

  const clicked = await follow(() =>
    page
      .evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), CARD)
      .then(() => page.click(CARD)),
  );
  record(
    "(mouse)",
    "A clicked link: focus goes to the heading, with no ring",
    show(clicked),
    clicked.onHeading && !clicked.ring,
  );

  // The shopper opens the cart while the next page is still loading.
  await page.goto(`${BASE}/collections/all`, { waitUntil: "networkidle2" });
  let release = () => {};
  holdProduct = new Promise((resolve) => (release = resolve));
  await focusCard(0);
  await press(page, "Enter");
  await page.focus('[data-testid="cart-trigger"]');
  await press(page, "Enter");
  const during = await follow(() => release());
  const inside = await page.evaluate(() => Boolean(document.activeElement.closest("#cart-drawer")));
  holdProduct = null;
  record(
    "(open dialog)",
    "The page changes behind an open cart: focus stays in the cart, and the title is said once",
    `${show(during)}; focus in the cart: ${inside}`,
    during.dialog === "cart-drawer" &&
      inside &&
      during.said.length === 1 &&
      during.said[0] === during.title,
  );

  // A page that can't load, then Try again.
  await page.goto(`${BASE}/collections/all`, { waitUntil: "networkidle2" });
  failProduct = true;
  await focusCard(0);
  const failed = await follow(() => press(page, "Enter"));
  record(
    "Enter",
    "Forced failure (503): the error page takes focus",
    `${show(failed)}; ${failed.heading}`,
    failed.onMain,
  );
  failProduct = false;
  await page.evaluate(() =>
    [...document.querySelectorAll("main a")].find((a) => a.textContent === "Try again")?.focus(),
  );
  await press(page, "Enter");
  await page
    .waitForFunction(() => document.querySelector("[data-product-form]"), { timeout: 20_000 })
    .catch(() => {});
  await sleep(500);
  const retried = { ...(await facts()), said: [] };
  record(
    "Enter",
    "Try again works: focus goes to the page's heading",
    show(retried),
    retried.onHeading,
  );
  await page.close();

  const dogs = await open("/collections/dogs", 1440);
  const TILE = 'nav[aria-label$=" categories"] a:not([aria-current])';
  const tile = await dogs.evaluate((s) => {
    const link = document.querySelector(s);
    link?.focus();
    return link?.getAttribute("href") ?? null;
  }, TILE);
  if (!tile) {
    record("-", "The Dogs page has a category row", "none", false);
  } else {
    const since = await now(dogs);
    await press(dogs, "Enter");
    await dogs
      .waitForFunction((path) => location.pathname === path, { timeout: 20_000 }, tile)
      .catch(() => {});
    await sleep(ANNOUNCE_WAIT_MS);
    const after = await dogs.evaluate(() => ({
      href: document.activeElement?.getAttribute("href"),
      title: document.title,
    }));
    const said = (await announcements(dogs, since)).map((a) => a.text);
    record(
      "Enter",
      "A category tile stays on the page: focus stays on it, and the new page is announced once",
      `focus: ${after.href}; said: ${JSON.stringify(said)}`,
      after.href === tile && said.length === 1 && said[0] === after.title,
    );
  }
  await dogs.close();
}

/** A product link in the cart closes the cart, which would otherwise cover the page it opens. */
async function cartProductLink(productPath) {
  startScreen("Product link in the cart (1440px)");
  const page = await open(productPath, 1440);
  const title = await page.evaluate(() => document.querySelector("main h1").textContent.trim());
  await page.focus("#product-add-to-cart");
  await press(page, "Enter");
  await page
    .waitForSelector("#cart-drawer[open] [data-testid=cart-line] a", { timeout: 20_000 })
    .catch(() => {});
  // Another page, so the link has somewhere to go.
  await page.goto(`${BASE}/collections/all`, { waitUntil: "networkidle2" });
  await page.focus('[data-testid="cart-trigger"]');
  await press(page, "Enter");
  const link = "#cart-drawer[open] [data-testid=cart-line] a";
  await page.waitForSelector(link, { timeout: 10_000 }).catch(() => {});
  await page.evaluate((s) => document.querySelector(s)?.focus(), link);
  await press(page, "Enter");
  await page
    .waitForFunction(() => document.querySelector("[data-product-form]"), { timeout: 20_000 })
    .catch(() => {});
  await sleep(500);
  const after = await page.evaluate(() => ({
    open: document.querySelector("dialog[open]")?.id ?? null,
    heading: document.querySelector("main h1")?.textContent.trim(),
    onHeading: document.activeElement === document.querySelector("main h1"),
  }));
  record(
    "Enter",
    "The cart closes, and focus goes to the product page's heading",
    `open: ${after.open ?? "none"}; page: ${after.heading}; focus on its heading: ${after.onHeading}`,
    after.open === null && after.heading === title && after.onHeading,
  );
  await page.close();
}

/**
 * While something loads, its text stays at full strength (a fade takes it below 4.5:1) and
 * another sign shows. The answers are held back, so the loading state lasts long enough to look at.
 */
async function loadingStates(productPath) {
  startScreen("Loading states (390px)");
  let holdMs = 0;
  const page = await open(productPath, 390, {
    setup: {
      intercept: (request) => {
        if (!holdMs || !["fetch", "xhr"].includes(request.resourceType())) return false;
        setTimeout(() => request.continue().catch(() => {}), holdMs);
        return true;
      },
    },
  });
  // The faintest text inside an element, with every ancestor's opacity multiplied in.
  const faintest = (selector) =>
    page.evaluate((selector) => {
      const root = document.querySelector(selector);
      if (!root) return null;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let least = { opacity: 1, text: "" };
      let words = 0;
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent.trim();
        if (!text) continue;
        words += 1;
        let opacity = 1;
        for (let el = walker.currentNode.parentElement; el; el = el.parentElement)
          opacity *= Number(getComputedStyle(el).opacity);
        if (opacity < least.opacity) least = { opacity, text };
      }
      return { ...least, words, busy: Boolean(root.closest('[aria-busy="true"]')) };
    }, selector);
  const shown = (state) =>
    state
      ? `loading: ${state.busy}; ${state.words} texts, faintest at ${state.opacity}${state.text ? ` ("${state.text}")` : ""}`
      : "nothing there";

  await page.evaluate(() =>
    [...document.querySelectorAll('header a[aria-label="Search"]')]
      .find((a) => a.offsetParent)
      ?.focus(),
  );
  await press(page, "Enter");
  await page.keyboard.type("dog", { delay: 80 });
  const results = "#search-drawer [aria-busy]";
  await page
    .waitForSelector(`${results}[aria-busy="false"] h3`, { timeout: 20_000 })
    .catch(() => {});
  holdMs = 3000;
  await page.keyboard.type(" b", { delay: 80 });
  await page.waitForSelector(`${results}[aria-busy="true"]`, { timeout: 5000 }).catch(() => {});
  await sleep(300);
  const suggestions = await faintest(results);
  const bar = await page.evaluate(() => {
    const bar = document.querySelector("#search-drawer .loading-bar");
    return bar ? getComputedStyle(bar, "::before").borderTopWidth : "none";
  });
  record(
    "type “ b”",
    "The last suggestions stay readable while the next ones load, under a moving line",
    `${shown(suggestions)}; line: ${bar}`,
    Boolean(suggestions?.busy) &&
      suggestions.words > 1 &&
      suggestions.opacity === 1 &&
      bar === "3px",
  );
  holdMs = 0;
  await sleep(3500);
  await press(page, "Escape");

  await page.focus("#product-add-to-cart");
  await press(page, "Enter");
  const line = "#cart-drawer[open] [data-testid=cart-line]";
  await page.waitForSelector(`${line}:not([aria-busy])`, { timeout: 20_000 }).catch(() => {});
  holdMs = 3000;
  await page.evaluate(
    (line) => document.querySelector(`${line} button[value="increase"]`)?.focus(),
    line,
  );
  await press(page, "Enter");
  await sleep(500);
  const cartLine = await faintest(line);
  const words = await page.evaluate(
    (line) => document.querySelector(line)?.textContent.includes("(updating)") ?? false,
    line,
  );
  record(
    "Enter",
    "A cart line stays readable while its quantity changes, and says it's updating",
    `${shown(cartLine)}; says (updating): ${words}`,
    Boolean(cartLine?.busy) && cartLine.opacity === 1 && words,
  );

  // Ticking a filter part-way down the list: the line has to show in the window, not only at the
  // top of the list. The desktop sidebar, because the phone's filter sheet covers the list.
  holdMs = 0;
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE}/collections/all`, { waitUntil: "networkidle2" });
  await page.evaluate(() => window.scrollTo(0, 900));
  await sleep(300);
  holdMs = 3000;
  await page.evaluate(() =>
    [...document.querySelectorAll('main input[type="checkbox"]')]
      .find((input) => input.checkVisibility())
      ?.focus({ preventScroll: true }),
  );
  await press(page, "Space");
  await sleep(600);
  const products = await faintest('main [aria-busy="true"]');
  const progress = await page.evaluate(() => {
    const line = document.querySelector("main .loading-bar")?.getBoundingClientRect();
    if (!line) return { shows: false, where: "none" };
    const header = document.querySelector("header").getBoundingClientRect().bottom;
    return {
      shows: line.top >= header - 1 && line.top < window.innerHeight,
      where: `${Math.round(line.top)}px down, header to ${Math.round(header)}px`,
    };
  });
  record(
    "Space",
    "Products stay readable while a filter loads, and the line shows under the header",
    `${shown(products)}; line: ${progress.where}`,
    Boolean(products?.busy) && products.words > 1 && products.opacity === 1 && progress.shows,
  );
  await page.close();
}

async function desktopMenu() {
  startScreen("Desktop menu (1440px)");
  const page = await open("/", 1440);
  // Start on the top-level link before the first item with a panel, so Tab arrives for real.
  const before = await page.evaluate(() => {
    const items = [...document.querySelectorAll("[data-desktop-nav] ul > li")];
    const index = items.findIndex((item) => item.querySelector(":scope > button"));
    const link = items[index - 1]?.querySelector(":scope > a");
    link?.focus();
    return Boolean(link);
  });
  const menuState = () =>
    page.evaluate(() => {
      const button = document.querySelector("[data-desktop-nav] button[aria-expanded]");
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      return {
        expanded: button.getAttribute("aria-expanded"),
        visible: getComputedStyle(panel).visibility === "visible",
      };
    });
  if (before) {
    await step(page, "Tab", "Onto the first link with a panel", (f) => f.role === "link");
    const shown = await menuState();
    record(
      "(focus)",
      "Tabbing onto the link shows its panel, and the button says expanded",
      JSON.stringify(shown),
      shown.expanded === "true" && shown.visible,
    );
  } else {
    record("(setup)", "A top-level link comes before the first item with a panel", "none", false);
  }
  const topLink = (await focusNow(page)).name;
  const inPanel = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      const box = el?.getBoundingClientRect();
      return { inPanel: Boolean(el?.closest(".pw-mega")), left: box?.left, top: box?.top };
    });
  await step(page, "ArrowDown", "ArrowDown moves into the panel", async () => {
    return (await inPanel()).inPanel;
  });
  const shopAll = await inPanel();
  const column = await step(
    page,
    "ArrowDown",
    "ArrowDown from Shop all moves on to the categories",
    async (f) => {
      const now = await inPanel();
      return f.role === "link" && now.inPanel && now.left > shopAll.left;
    },
  );
  const columnAt = await inPanel();
  await step(page, "ArrowDown", "ArrowDown moves down the same column", async (f) => {
    const now = await inPanel();
    return f.name !== column.name && now.left === columnAt.left && now.top > columnAt.top;
  });
  await step(page, "ArrowUp", "ArrowUp moves back up", (f) => f.name === column.name);
  await page.evaluate(() =>
    document.querySelector("[data-desktop-nav] button[aria-expanded]").focus(),
  );
  const name = (await focusNow(page)).name;
  await step(
    page,
    "Escape",
    "Escape on the button closes the panel; focus stays",
    (f) => f.name === name && f.expanded === "false",
  );
  await step(
    page,
    "Enter",
    "Expands the panel; focus stays on the button",
    (f) => f.name === name && f.expanded === "true",
  );
  await step(page, "Tab", "First link in the panel", (f) => f.role === "link");
  // NVDA read the old state when aria-expanded changed in the same frame that focus arrived, so
  // the button must read "false" for at least one frame before focus lands on it.
  await page.evaluate(() => {
    const button = document.querySelector("[data-desktop-nav] button[aria-expanded]");
    window.__collapse = { frame: 0, falseFrame: null, focusFrame: null };
    const tick = () => {
      window.__collapse.frame++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new MutationObserver(() => {
      if (button.getAttribute("aria-expanded") === "false")
        window.__collapse.falseFrame ??= window.__collapse.frame;
    }).observe(button, { attributes: true });
    button.addEventListener(
      "focus",
      () => (window.__collapse.focusFrame = window.__collapse.frame),
      { once: true },
    );
  });
  await step(
    page,
    "Escape",
    "Closes the panel; focus back on the button, collapsed",
    (f) => f.name === name && f.expanded === "false",
  );
  const timing = await page.evaluate(() => window.__collapse);
  const frames =
    timing.falseFrame != null && timing.focusFrame != null
      ? timing.focusFrame - timing.falseFrame
      : null;
  record(
    "(timing)",
    "aria-expanded is false at least one frame before focus returns",
    frames == null ? JSON.stringify(timing) : `${frames} frame(s) apart`,
    frames != null && frames >= 1,
  );
  await step(page, "Space", "Space opens it too", (f) => f.expanded === "true");
  await step(
    page,
    "Escape",
    "Escape closes it with focus on the button",
    (f) => f.name === name && f.expanded === "false",
  );
  await step(
    page,
    "ArrowRight",
    "ArrowRight moves to the next top-level link",
    (f) => f.role === "link" && f.name !== topLink,
  );
  await step(
    page,
    "ArrowLeft",
    "ArrowLeft moves back to the first link with a panel",
    (f) => f.name === topLink,
  );
  // Focus holds the first panel open; hovering the next item must not leave two open.
  const items = await page.$$("[data-desktop-nav] ul > li.pw-nav-item");
  if (items[1]) {
    await items[1].hover();
    await sleep(350);
    const openCount = await page.evaluate(
      () => document.querySelectorAll("[data-desktop-nav] .pw-nav-item[data-open]").length,
    );
    record(
      "(hover)",
      "Hovering another item leaves one panel open",
      `${openCount} open`,
      openCount === 1,
    );
  }
  await page.close();
}

async function newsletter() {
  startScreen("Newsletter (footer, 1440px)");
  let reply = null;
  const page = await open("/", 1440, {
    setup: {
      intercept: (request) => {
        if (new URL(request.url()).host !== NEWSLETTER_HOST) return false;
        // It's another site, so the browser asks leave first (OPTIONS) and wants CORS headers.
        const headers = {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type",
        };
        if (request.method() === "OPTIONS") request.respond({ status: 204, headers });
        else if (reply) request.respond({ ...reply, headers });
        else request.abort("failed");
        return true;
      },
    },
  });
  const field = "#newsletter-email";
  await page.focus(field);
  const fieldState = () =>
    page.evaluate((s) => {
      const input = document.querySelector(s);
      const ids = (input.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      return {
        invalid: input.getAttribute("aria-invalid"),
        described: ids.map((id) => document.getElementById(id)?.textContent?.trim()).join(" "),
      };
    }, field);
  await step(
    page,
    "Enter",
    "Empty submit: focus stays in the field",
    (f) => f.id === "newsletter-email",
  );
  let shown = await visibleText(page, 'footer form [role="alert"]');
  let state = await fieldState();
  record(
    "(error)",
    "The error is on screen in words, and the field is invalid and described by it",
    `"${shown}", aria-invalid=${state.invalid}, described by "${state.described}"`,
    /enter your email/i.test(shown) && state.invalid === "true" && state.described === shown,
  );
  const againAt = await now(page);
  await press(page, "Enter");
  const again = (await announcements(page, againAt)).find((a) => /enter your email/i.test(a.text));
  record(
    "Enter",
    "Submitting empty again says the error again (the region still changes)",
    again ? JSON.stringify(again.text) : "nothing new",
    Boolean(again),
  );
  await page.keyboard.type("not-an-address");
  await step(
    page,
    "Enter",
    "Malformed address: focus stays in the field",
    (f) => f.id === "newsletter-email",
  );
  shown = await visibleText(page, 'footer form [role="alert"]');
  record("(error)", "Asks for a valid address, on screen", shown, /valid email/i.test(shown));
  await page.evaluate((s) => (document.querySelector(s).value = ""), field);
  await page.keyboard.type("a11y.check@example.com");
  reply = { status: 500, contentType: "text/plain", body: "Internal Server Error" };
  await step(
    page,
    "Enter",
    "Forced failure (answered in the browser): focus stays in the field",
    (f) => f.id === "newsletter-email",
  );
  await sleep(1_000);
  shown = await visibleText(page, 'footer form [role="alert"]');
  state = await fieldState();
  record(
    "(error)",
    "The failure is on screen in words; a failure that isn't about the address doesn't describe the field",
    `"${shown}", described by "${state.described}"`,
    /wrong|try again/i.test(shown) && state.described === "",
  );
  reply = {
    status: 202,
    contentType: "application/json",
    body: JSON.stringify({ ok: true, subscribed: true }),
  };
  await step(
    page,
    "Enter",
    "Success (answered in the browser)",
    (f) => f.id === "newsletter-email",
  );
  await sleep(1_000);
  shown = await visibleText(page, 'footer form [role="status"]');
  record(
    "(status)",
    "The page says the sign-up is complete, and asks for nothing more",
    shown,
    /you're subscribed/i.test(shown) && !/confirm|inbox/i.test(shown),
  );
  await page.close();
}

/** Product cards have quick add on phones only (components/ProductCard.tsx). */
async function quickAddPhonesOnly() {
  startScreen("Quick add on phones only (collection page)");
  const page = await open("/collections/all", 390);
  for (const [width, onPhones] of [
    [390, true],
    [768, false],
    [1440, false],
  ]) {
    await page.setViewport({ width, height: 900 });
    const shown = await page.$$eval(
      ".pw-quick-add",
      (buttons) => buttons.filter((button) => button.checkVisibility()).length,
    );
    record(
      `(${width}px)`,
      onPhones ? "Cards have a quick add button" : "No card has a quick add button",
      `${shown} shown`,
      shown > 0 === onPhones,
    );
  }
  await page.close();
}

async function sortWithArrowKeys() {
  startScreen("Sort, with the arrow keys (collection page, 1440px)");
  const page = await open("/collections/all", 1440);
  await page.focus("#sort-by");
  const before = await page.evaluate(() => document.querySelector("#sort-by").value);
  await press(page, "ArrowDown");
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 15_000 }).catch(() => {});
  await sleep(800);
  const after = await page.evaluate(() => document.querySelector("#sort-by")?.value);
  const focus = await focusNow(page);
  record(
    "ArrowDown",
    "Picks the next sort order, which applies, and focus stays on the select",
    `${before} → ${after}; focus: ${describe(focus)}`,
    after !== before && focus.id === "sort-by",
  );
  // Back changes only the query string here, and the sheet must not stay over the changed list.
  // Quick add is on phones only, so the window narrows first.
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluate(() => document.querySelector("main a.pw-quick-add")?.focus());
  await press(page, "Enter");
  const isOpen = () =>
    page.evaluate(() => document.querySelector("#quick-add-sheet")?.open ?? false);
  const opened = await isOpen();
  await page.evaluate(() => history.back());
  await sleep(2_000);
  const stillOpen = await isOpen();
  record(
    "(Back)",
    "Closes the quick add sheet when only the sort order changes",
    `opened: ${opened}; open after Back: ${stillOpen}`,
    opened && !stillOpen,
  );
  await page.close();
}

/**
 * Groups of like controls (lib/arrow-groups.ts): the arrows move focus between them without
 * following a link, and Tab still reaches each one.
 */
async function arrowGroups(productPath) {
  startScreen("Arrow keys in groups (category row, product options, 1440px)");
  const page = await open("/collections/dogs", 1440);
  const items = await page.$$eval('nav[aria-label$=" categories"] [data-arrow-group] a', (links) =>
    links.map((link) => link.getAttribute("href")),
  );
  if (items.length < 3) {
    record("-", "The Dogs page has a category row of three or more", `${items.length}`, false);
    await page.close();
    return;
  }
  const href = () => page.evaluate(() => document.activeElement?.getAttribute("href"));
  const url = () => page.evaluate(() => location.pathname);
  const stepTo = async (key, expected, i) => {
    await press(page, key);
    const where = await href();
    record(key, expected, where ?? "nothing", where === items[i]);
  };
  await page.focus('nav[aria-label$=" categories"] [data-arrow-group] a');
  const before = await url();
  await stepTo("ArrowRight", "Next category", 1);
  await stepTo("ArrowLeft", "Back to the first", 0);
  await stepTo("ArrowLeft", "Wraps to the last", items.length - 1);
  await stepTo("Shift+Tab", "Shift+Tab still reaches the one before", items.length - 2);
  record("-", "The arrows never followed a link", await url(), (await url()) === before);
  await page.close();

  if (!productPath) return;
  const product = await open(productPath, 1440);
  const options = await product.$$eval("fieldset [data-arrow-group]", (groups) =>
    groups.map((group) => group.querySelectorAll("a[href]").length),
  );
  const first = options.findIndex((count) => count >= 2);
  if (first < 0) {
    record("-", "A product option with two or more values", "none", false);
    await product.close();
    return;
  }
  const productUrl = await product.evaluate(() => location.href);
  await product.evaluate((index) => {
    document
      .querySelectorAll("fieldset [data-arrow-group]")
      [index].querySelector("a[href]")
      .focus();
  }, first);
  await press(product, "ArrowRight");
  const moved = await product.evaluate((index) => {
    const links = [
      ...document
        .querySelectorAll("fieldset [data-arrow-group]")
        [index].querySelectorAll("a[href]"),
    ];
    return links.indexOf(document.activeElement);
  }, first);
  record("ArrowRight", "Next value of the same option", `value ${moved + 1}`, moved === 1);
  const after = await product.evaluate(() => location.href);
  record("-", "Moving didn't pick the value", after, after === productUrl);
  await product.close();
}

async function narrowDialogs() {
  startScreen("Dialogs at 320px");
  const page = await open("/", 320);
  for (const [name, opener, dialog] of [
    ["menu", "[data-testid=nav-trigger]", "#mobile-nav-drawer"],
    ["search", 'header a[aria-label="Search"]', "#search-drawer"],
    ["cart", "[data-testid=cart-trigger]", "#cart-drawer"],
  ]) {
    await page.evaluate(
      (s) =>
        [...document.querySelectorAll(s)]
          .find((el) => el instanceof HTMLElement && el.offsetParent !== null)
          ?.focus(),
      opener,
    );
    await press(page, "Enter");
    await sleep(400);
    const fit = await page.evaluate((s) => {
      const box = document.querySelector(s).getBoundingClientRect();
      const sticking = [...document.querySelectorAll(`${s} *`)]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1);
        })
        .map((el) => `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 20)}"`);
      return {
        open: document.querySelector(s).open,
        sideways: document.documentElement.scrollWidth > window.innerWidth,
        sticking: sticking.slice(0, 3),
      };
    }, dialog);
    record(
      "Enter",
      `The ${name} dialog fits 320px: nothing scrolls sideways or sticks out of it`,
      fit.sticking.length ? `sticks out: ${fit.sticking.join(", ")}` : JSON.stringify(fit),
      fit.open && !fit.sideways && fit.sticking.length === 0,
    );
    await press(page, "Escape");
  }
  await page.close();
}

async function forcedColours() {
  startScreen("Forced colours (Windows High Contrast), home page at 1440px");
  const page = await open("/", 1440);
  await page.emulateMediaFeatures([{ name: "forced-colors", value: "active" }]);
  const weak = [];
  let stops = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      // A product card's link draws its ring on ::after, round the whole card.
      const style =
        [getComputedStyle(el), getComputedStyle(el, "::after")].find(
          (s) => s.outlineStyle !== "none",
        ) ?? getComputedStyle(el);
      return {
        name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40),
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
    if (!ring) continue;
    stops++;
    if (ring.style === "none" || ring.width < 2)
      weak.push(`"${ring.name}" (${ring.style} ${ring.width}px)`);
  }
  record(
    "Tab ×60",
    "Every tab stop has a solid outline of 2px or more (box-shadow alone vanishes in forced colours)",
    weak.join(", ") || `${stops} stops, all outlined`,
    weak.length === 0,
  );
  await page.close();
  await forcedColoursQuickAdd();
}

/**
 * Forced colours drop a button's fill, so it needs a border, and they can't recolour an SVG file
 * in an `<img>`, so a dark theme hides its dark lines. Icons are inline (`Icons.tsx`) instead; the
 * logo swaps its file for forced colours (`Logo.tsx`).
 */
async function forcedColoursButtons(productPath) {
  startScreen("Forced colours, buttons and icons at 1440px");
  for (const path of ["/collections/all", productPath].filter(Boolean)) {
    const page = await open(path, 1440);
    await page.emulateMediaFeatures([{ name: "forced-colors", value: "active" }]);
    const found = await page.evaluate(() => {
      const add = document.getElementById("product-add-to-cart");
      return {
        files: [...document.querySelectorAll(":is(button, a, summary) img")]
          .filter((img) => !img.closest("picture")?.querySelector('[media*="forced-colors"]'))
          .map((img) => new URL(img.src, location.href).pathname)
          .filter((file) => file.endsWith(".svg")),
        border: add ? getComputedStyle(add).borderTopWidth : null,
      };
    });
    record(
      "(state)",
      `${path}: no control draws its icon from an SVG file`,
      [...new Set(found.files)].join(", ") || "none",
      found.files.length === 0,
    );
    if (path === productPath) {
      record(
        "(state)",
        "Add to cart has a border, so it still looks like a button",
        `${found.border} wide`,
        parseFloat(found.border) >= 1,
      );
    }
    await page.close();
  }
}

/** The chosen option opts out of forced colours, so its ring has to use a system colour itself. */
async function forcedColoursQuickAdd() {
  const page = await open("/collections/all", 390);
  await page.emulateMediaFeatures([
    { name: "forced-colors", value: "active" },
    { name: "prefers-color-scheme", value: "dark" },
  ]);
  await page.evaluate(() => document.querySelector("main a.pw-quick-add")?.focus());
  await press(page, "Enter");
  await page
    .waitForSelector("#quick-add-sheet input[type=radio]:checked", { timeout: 15_000 })
    .catch(() => {});
  await page.evaluate(() => document.querySelector("#quick-add-sheet input:checked")?.focus());
  const ring = await page.evaluate(() => {
    const pill = document.activeElement?.closest(".option-pill");
    if (!pill) return null;
    const probe = document.createElement("span");
    probe.style.color = "CanvasText";
    pill.parentElement.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    const style = getComputedStyle(pill);
    return { style: style.outlineStyle, colour: style.outlineColor, text };
  });
  record(
    "(focus)",
    "The chosen quick add option's ring takes the theme's text colour",
    JSON.stringify(ring),
    ring !== null && ring.style !== "none" && ring.colour === ring.text,
  );
  await page.close();
}

async function reducedMotion() {
  startScreen("Reduced motion (390px)");
  const page = await open("/", 390);
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.focus("[data-testid=nav-trigger]");
  await press(page, "Enter");
  const motion = await page.evaluate(() => {
    const dialog = document.querySelector("#mobile-nav-drawer");
    const seconds = (value) =>
      Math.max(
        ...value.split(",").map((v) => parseFloat(v) * (v.trim().endsWith("ms") ? 0.001 : 1)),
      );
    return {
      transition: seconds(getComputedStyle(dialog).transitionDuration),
      animations: document.getAnimations().map((a) => a.effect?.getTiming().duration ?? 0),
    };
  });
  record(
    "Enter",
    "The menu drawer opens without a transition",
    JSON.stringify(motion),
    motion.transition <= 0.001 && motion.animations.every((d) => typeof d !== "number" || d <= 1),
  );
  await page.close();
}

/** The switch on /usage-statistics, a page that is there only where counting is set up (docs/usage.md). */
async function usageSwitch() {
  startScreen("Usage statistics switch (390px)");
  if (!(await fetch(`${BASE}/usage-statistics`)).ok) {
    console.log("  Skipped: counting isn't set up here (docs/usage.md)");
    return;
  }
  // Chrome gives a name in capitals where the style does.
  const isNamed = (f, name) => f.name.toLowerCase() === name;
  const page = await open("/usage-statistics", 390);
  const reached = await tabTo(page, (f) => isNamed(f, "turn off usage statistics"), 40);
  record(
    "Tab",
    "Reaches the switch",
    reached ? describe(reached) : "not reached",
    Boolean(reached),
  );
  for (const [key, state, next] of [
    ["Enter", "off", "turn on usage statistics"],
    ["Space", "on", "turn off usage statistics"],
  ]) {
    const since = await now(page);
    await press(page, key);
    const focus = await focusNow(page);
    record(
      key,
      `Turns counting ${state}, and focus stays on the switch`,
      describe(focus),
      isNamed(focus, next),
    );
    await sleep(ANNOUNCE_WAIT_MS);
    const said = (await announcements(page, since)).map((a) => a.text);
    record(
      "(announce)",
      `Says that counting is ${state}`,
      said.join(" | ") || "nothing",
      said.some((text) => text.includes(`are ${state} in this browser`)),
    );
  }
  await page.close();
}

// ── Run ──────────────────────────────────────────────────────────────────────

console.log(`Keyboard and announcement flows against ${BASE}`);
const productPath = await findProduct();
await mobileMenu();
await searchDrawer();
await pressOutside();
await pageStaysStill();
await bottomSheets();
await filters();
await priceSlider();
await footerMenus();
if (productPath) {
  await productAndCart(productPath);
  await cartProductLink(productPath);
  await loadingStates(productPath);
} else {
  startScreen("Product page and cart drawer");
  record("-", "A product with two or more option values on /collections/all", "none found", false);
}
await pageChanges();
await desktopMenu();
await newsletter();
await quickAddPhonesOnly();
await usageSwitch();
await sortWithArrowKeys();
await arrowGroups(productPath);
await narrowDialogs();
await forcedColours();
await forcedColoursButtons(productPath);
await reducedMotion();
await browser.close();

if (process.env.A11Y_REPORT) {
  const cell = (value) => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
  const byScreen = Object.groupBy(rows, (row) => row.screen);
  const markdown = Object.entries(byScreen)
    .map(([name, list]) =>
      [
        `### ${name}`,
        "",
        "| Key | Expected | Observed | Result |",
        "| --- | --- | --- | --- |",
        ...list.map(
          (r) =>
            `| ${cell(r.key)} | ${cell(r.expected)} | ${cell(r.observed)} | ${r.pass ? "pass" : "**FAIL**"} |`,
        ),
      ].join("\n"),
    )
    .join("\n\n");
  fs.writeFileSync(process.env.A11Y_REPORT, `${markdown}\n`);
}

console.log(
  failures
    ? `\n✖ ${failures} keyboard or announcement failure(s). Fix them before you push.`
    : `\n✔ Keyboard and announcement flows passed (${rows.length} checks).`,
);
process.exit(failures ? 1 : 0);
