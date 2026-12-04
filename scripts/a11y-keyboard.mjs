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
// - announcements: cart changes are spoken from the live region inside the open cart dialog,
//   after focus has moved there; nothing is written to a region the dialog has made inert
// - failures are shown in words on screen and announced (forced in the browser: the cart and
//   newsletter requests are answered by this script, so no sign-up ever reaches the server)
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

import { BASE, launchOptions, requireRunningApp } from "./a11y-browser.mjs";

const axeSource = fs.readFileSync(
  createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  "utf8",
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// lib/live-announcer.ts waits ANNOUNCE_SETTLE_MS (1 s) and clears after ANNOUNCE_CLEAR_MS (3 s).
const ANNOUNCE_WAIT_MS = 2_500;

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
    if (new URL(request.url()).pathname === "/api/newsletter") return request.abort("failed");
    return request.continue();
  });
  await page.evaluateOnNewDocument(() => {
    window.__announcements = [];
    const LIVE = '[aria-live], [role="status"], [role="alert"]';
    const regionOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest(LIVE);
    const start = () =>
      new MutationObserver((mutations) => {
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
  // Shopify's cookie banner comes first in the page and isn't part of these flows. With it
  // removed, Chrome's Tab starting point is left inside the removed banner and the next Tab does
  // nothing, so spend that press here, then put focus back on the page.
  await page.bringToFront();
  await page.evaluate(() => document.querySelector("#shopify-pc__banner")?.remove());
  await page.keyboard.press("Tab");
  await page.evaluate(() => document.activeElement?.blur());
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

async function axeIn(page, selector) {
  await page.evaluate(axeSource);
  return page.evaluate(async (scope) => {
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const { violations } = await window.axe.run(scope, { runOnly: { type: "tag", values: tags } });
    return violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map(
        (v) =>
          `${v.id} → ${v.nodes
            .map((n) => n.target.join(" "))
            .slice(0, 2)
            .join(", ")}`,
      );
  }, selector);
}

async function checkAxeIn(page, selector, label) {
  const found = await axeIn(page, selector);
  record(
    "(axe)",
    `no serious axe violations in the open ${label}`,
    found.join("; ") || "none",
    found.length === 0,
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
        !document.querySelector("[data-testid=add-to-cart]")?.getAttribute("aria-disabled"),
    );
    await candidate.close();
    if (ok) return path;
  }
  return null;
}

async function mobileMenu() {
  startScreen("Mobile menu (390px)");
  const page = await open("/", 390);
  const skip = await tabTo(page, (f) => /skip to content/i.test(f.name), 2);
  record(
    "Tab",
    "From the top of the page, the skip link comes first",
    skip ? describe(skip) : "not reached",
    Boolean(skip),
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
  let left = false;
  for (let i = 0; i < 14; i++) {
    await press(page, "Tab");
    const f = await focusNow(page);
    if (f.tag !== "body" && f.dialog !== "mobile-nav-drawer") left = describe(f);
  }
  record(
    "Tab ×14",
    "Focus never leaves the open dialog (it may pass through the browser's own UI)",
    left || "stayed inside",
    !left,
  );
  await page.focus("#mobile-nav-drawer summary");
  const before = await page.evaluate(
    () => document.querySelector("#mobile-nav-drawer details").open,
  );
  await step(
    page,
    "Enter",
    "A section's summary toggles its sub-menu",
    async () =>
      (await page.evaluate(() => document.querySelector("#mobile-nav-drawer details").open)) !==
      before,
  );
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
  await step(
    page,
    "Tab",
    "First control after the title: the selected option, marked current",
    (f) => f.tag === "a" && f.name.length > 0,
  );
  const current = await page.evaluate(() => document.activeElement.getAttribute("aria-current"));
  record(
    "(state)",
    "The selected option has aria-current=true",
    `aria-current=${current}`,
    current === "true",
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

  const increase = await tabTo(page, (f) => f.name === "Increase quantity");
  record(
    "Tab…",
    "Reach Increase quantity",
    increase ? describe(increase) : "not reached",
    Boolean(increase),
  );
  await step(
    page,
    "Enter",
    "Quantity goes to 2; focus stays on Increase",
    (f) => f.name === "Increase quantity",
  );
  await tabTo(page, (f) => f.id === "product-add-to-cart", 3);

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
    `"<product> added to your cart." from inside the open dialog, after focus moved there`,
    added
      ? `"${added.text}" in #${added.dialog}, focus in dialog: ${added.focusInOpenDialog}`
      : JSON.stringify(said.map((a) => a.text)),
    Boolean(added) &&
      added.dialog === "cart-drawer" &&
      added.focusInOpenDialog &&
      added.text.startsWith(title),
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
    "Forced failure (503): focus stays on Add to cart",
    (f) => f.id === "product-add-to-cart" || f.dialog === "cart-drawer",
  );
  await sleep(ANNOUNCE_WAIT_MS);
  const shown = await visibleText(
    page,
    '[data-product-form] [role="alert"], #cart-drawer[open] [role="alert"]',
  );
  record(
    "(error)",
    "The failure is shown in words on screen",
    shown || "nothing visible",
    /wrong|try again|couldn/i.test(shown),
  );
  const spoken = await announcements(page, failAt);
  record(
    "(announce)",
    'The failure is announced, and nothing says "added"',
    JSON.stringify(spoken.map((a) => a.text)),
    spoken.some((a) => /wrong|try again/i.test(a.text)) &&
      !spoken.some((a) => /added to your cart/.test(a.text)),
  );
  await page.close();
}

async function desktopMenu() {
  startScreen("Desktop menu (1440px)");
  const page = await open("/", 1440);
  await page.evaluate(() =>
    document.querySelector("[data-desktop-nav] button[aria-expanded]").focus(),
  );
  const name = (await focusNow(page)).name;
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
  await page.close();
}

async function newsletter() {
  startScreen("Newsletter (footer, 1440px)");
  let reply = null;
  const page = await open("/", 1440, {
    setup: {
      intercept: (request) => {
        if (new URL(request.url()).pathname !== "/api/newsletter") return false;
        if (reply) request.respond(reply);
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
  reply = { status: 503, contentType: "text/plain", body: "Service Unavailable" };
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
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ ok: true, message: "Thanks for signing up." }),
  };
  await step(
    page,
    "Enter",
    "Success (answered in the browser)",
    (f) => f.id === "newsletter-email",
  );
  await sleep(1_000);
  shown = await visibleText(page, 'footer form [role="status"]');
  record("(status)", "The confirmation is on screen", shown, /thanks/i.test(shown));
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
      const style = getComputedStyle(el);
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

// ── Run ──────────────────────────────────────────────────────────────────────

console.log(`Keyboard and announcement flows against ${BASE}`);
const productPath = await findProduct();
await mobileMenu();
await searchDrawer();
if (productPath) await productAndCart(productPath);
else {
  startScreen("Product page and cart drawer");
  record("-", "A product with two or more option values on /collections/all", "none found", false);
}
await desktopMenu();
await newsletter();
await forcedColours();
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
