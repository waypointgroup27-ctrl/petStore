// NVDA + Chrome flows over a local storefront (docs/accessibility.md §6.3). Puppeteer drives a
// headful Chrome; guidepup drives NVDA with real keystrokes. Every speak and cancel event NVDA
// sends is logged with a time, including live-region speech that no key asked for.
//
// Safety:
// - Local URLs only; it refuses anything else, so it never runs against the live shop.
// - Before every key, the window in front must belong to the Chrome this script launched
//   (checked by process ID, never by title). If not, the run stops, so keys never land in
//   another app.
// - Cart and newsletter failures are forced in the browser. Every newsletter request is
//   answered here, so no sign-up reaches Postbox. Nothing goes near checkout.
//
// Set-up, once, outside the repo: copy scripts/nvda/tools/package.json and package-lock.json there, then
//   npm ci && npx guidepup install nvda
// Run:
//   GUIDEPUP_DIR=<that folder> node scripts/nvda/flows.mjs http://localhost:5173 <out-prefix> [flows]
// Writes <out-prefix>.json (every step and every speech event) and <out-prefix>.md (a table per
// screen: key, expected, observed, result). Flows: product, cart, menu, desktopNav, newsletter.
// `cart` expects the line `product` adds.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import puppeteer from "puppeteer-core";

import { NEWSLETTER_ENDPOINT } from "../../app/lib/newsletter.ts";
import { findChrome, isLocalUrl, stop } from "../a11y-browser.mjs";

const [BASE = "http://localhost:5173", OUT = "nvda-run", only] = process.argv.slice(2);
const ONLY = only?.split(",");
if (!isLocalUrl(BASE)) stop("Local URLs only.");
if (process.platform !== "win32") stop("NVDA runs on Windows only.");
if (!process.env.GUIDEPUP_DIR) stop("Set GUIDEPUP_DIR to the folder where guidepup is installed.");

const fromTools = createRequire(path.join(process.env.GUIDEPUP_DIR, "package.json"));
const { nvda } = fromTools("@guidepup/guidepup");
const { NVDAClient } = fromTools("@guidepup/guidepup/lib/windows/NVDA/NVDAClient.js");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Speech log ───────────────────────────────────────────────────────────────
// guidepup keeps only speech that follows a command, so wrap the client's emit to see it all.
const T0 = Date.now();
const speech = []; // { t, step, type, text }
let stepId = "setup";
const originalEmit = NVDAClient.prototype.emit;
NVDAClient.prototype.emit = function (event, ...args) {
  if (event === "speak" || event === "cancel") {
    speech.push({
      t: Date.now() - T0,
      step: stepId,
      type: event,
      text: event === "speak" ? args[0] : "",
    });
  }
  return originalEmit.call(this, event, ...args);
};

// ── Foreground guard ─────────────────────────────────────────────────────────
const helper = spawn(
  "powershell",
  [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    fileURLToPath(new URL("./foreground.ps1", import.meta.url)),
  ],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const waiting = [];
createInterface({ input: helper.stdout }).on("line", (line) => waiting.shift()?.(line));
function foreground(command = "?") {
  return new Promise((resolve) => {
    waiting.push((line) => {
      const [pid, ...title] = line.split("\t");
      resolve({ pid: Number(pid), title: title.join("\t") });
    });
    helper.stdin.write(`${command}\n`);
  });
}
class NotInFront extends Error {}
let chromePid = 0;
async function assertChromeInFront() {
  const win = await foreground();
  if (win.pid !== chromePid) {
    throw new NotInFront(
      `Stopped: the window in front is "${win.title}" (pid ${win.pid}), not the test Chrome (pid ${chromePid}).`,
    );
  }
}

// ── Browser ──────────────────────────────────────────────────────────────────
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: false,
  defaultViewport: null,
  args: [
    "--force-renderer-accessibility",
    "--window-size=1440,960",
    "--window-position=0,0",
    "--no-first-run",
    "--lang=en-GB",
  ],
});
chromePid = browser.process().pid;
const [page] = await browser.pages();
let failCart = false;
let newsletterReply = null; // null: abort the request
await page.setRequestInterception(true);
page.on("request", (request) => {
  const url = new URL(request.url());
  if (request.isNavigationRequest() && url.origin !== BASE) return request.abort();
  // The newsletter form posts to Postbox, which holds the real list.
  if (url.host === new URL(NEWSLETTER_ENDPOINT).host) {
    // It's another site, so the browser asks leave first (OPTIONS) and wants CORS headers.
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    if (request.method() === "OPTIONS") return request.respond({ status: 204, headers });
    if (!newsletterReply) return request.abort("failed");
    return request.respond({ ...newsletterReply, headers });
  }
  if (failCart && url.pathname === "/api/cart" && request.method() === "POST") {
    return request.respond({ status: 503, contentType: "text/plain", body: "Service Unavailable" });
  }
  return request.continue();
});

async function bringToFront() {
  await page.bringToFront();
  await foreground(`show ${chromePid}`);
  await sleep(600);
  await assertChromeInFront();
}

/** Network idle, then no DOM change for 700 ms, then time for speech to finish. */
async function quiet() {
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 15_000 }).catch(() => {});
  await page
    .evaluate(
      () =>
        new Promise((resolve) => {
          let timer = setTimeout(done, 700);
          const observer = new MutationObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(done, 700);
          });
          observer.observe(document.body, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
          });
          setTimeout(done, 8_000);
          function done() {
            observer.disconnect();
            resolve();
          }
        }),
    )
    .catch(() => {});
  await sleep(2_500);
}

function focusNow() {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "<body>";
    const name = (el.getAttribute("aria-label") ?? el.textContent ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 60);
    const dialog = el.closest("dialog[open]");
    const id = el.id && !el.id.startsWith("_") ? `#${el.id}` : "";
    return `<${el.tagName.toLowerCase()}${id}> ${JSON.stringify(name)}${dialog ? ` in #${dialog.id}` : ""}`;
  });
}

// ── Steps ────────────────────────────────────────────────────────────────────
const steps = [];
let screen = "";
let n = 0;

/**
 * Presses `key` (a guidepup key name) or runs `act`, waits for the page to settle, then records
 * what NVDA said in that time and where focus is. `pass` is null for steps that only move on.
 */
async function step(
  key,
  expected,
  { act, expectSpeech, rejectSpeech, expectFocus, info = false } = {},
) {
  stepId = String(++n);
  const from = speech.length;
  if (act) await act();
  else {
    await assertChromeInFront();
    await nvda.press(key);
  }
  await quiet();
  const said = speech
    .slice(from)
    .filter((e) => e.type === "speak" && e.text)
    .map((e) => e.text);
  const focus = await focusNow();
  const heard = said.join(" | ");
  const pass = info
    ? null
    : (!expectSpeech || expectSpeech.test(heard)) &&
      (!rejectSpeech || !rejectSpeech.test(heard)) &&
      (!expectFocus || expectFocus.test(focus));
  const row = { n, screen, key, expected, said, focus, pass };
  steps.push(row);
  const mark = pass === null ? "info" : pass ? "pass" : "FAIL";
  console.log(
    `[${mark}] ${screen} #${n} ${key}\n  focus: ${focus}\n  said:  ${said.map((s) => JSON.stringify(s)).join("\n         ")}`,
  );
  return row;
}

async function goto(pagePath, { width } = {}) {
  // Desktop flows emulate a 1440px viewport too: CI's Windows runner has a 1024 × 768 screen,
  // which would show the phone header instead of the desktop menu.
  await page.setViewport(width ? { width, height: 844 } : { width: 1440, height: 900 });
  await page.goto(BASE + pagePath, { waitUntil: "networkidle0", timeout: 90_000 });
  await sleep(800);
  await bringToFront();
  await sleep(1_500);
}

/** Puts focus on a starting control without a key; NVDA follows focus. */
async function focusOn(selector, description) {
  stepId = `${n}-setup`;
  const found = await page.evaluate((s) => {
    const el = [...document.querySelectorAll(s)].find(
      (e) => e instanceof HTMLElement && e.offsetParent !== null,
    );
    el?.focus();
    return Boolean(el);
  }, selector);
  if (!found) throw new Error(`No visible ${description} (${selector})`);
  await sleep(1_500);
}

/** Types `text` one key at a time, checking the test Chrome is in front before each. */
async function typeChecked(text) {
  for (const character of text) {
    await assertChromeInFront();
    await nvda.type(character);
  }
}

async function tabUntil(match, expected, max = 6) {
  for (let i = 0; i < max; i++) {
    const row = await step("Tab", expected, { info: true });
    if (match(row)) return row;
  }
  return null;
}

const flows = {
  async product() {
    await goto("/collections/all");
    const candidates = await page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll('main a[href^="/products/"]')].map(
          (a) => a.getAttribute("href").split("?")[0],
        ),
      ),
    ]);
    let productPath = null;
    for (const candidate of candidates.slice(0, 12)) {
      await page.goto(BASE + candidate, { waitUntil: "networkidle0" });
      const ok = await page.evaluate(
        () =>
          document.querySelectorAll("[data-product-form] fieldset a").length >= 2 &&
          !document.querySelector("[data-testid=add-to-cart]")?.getAttribute("aria-disabled"),
      );
      if (ok) {
        productPath = candidate;
        break;
      }
    }
    if (!productPath) throw new Error("No product with two or more option values");
    screen = `Product page ${productPath}`;
    await goto(productPath);

    let heading = null;
    for (let i = 0; i < 8 && !heading; i++) {
      const row = await step("h", "H moves by heading", { info: true });
      if (/level 1/i.test(row.said.join(" "))) heading = row;
    }
    steps.push({
      n: ++n,
      screen,
      key: "h…",
      expected: "H reaches the product title, heading level 1",
      said: heading?.said ?? [],
      focus: "",
      pass: Boolean(heading),
    });
    // On some pages Tab after H starts from a container rather than the heading, so keep tabbing
    // before calling it a failure (docs/accessibility.md §6.3).
    const option = await tabUntil(
      (row) => /grouping|current/i.test(row.said.join(" ")),
      "Tab to the option values",
      3,
    );
    if (option) option.pass = /grouping/i.test(option.said.join(" "));
    // Shopify lists the values in the merchant's order, so the selected one isn't always first.
    const isCurrent = (row) => /current/i.test(row.said.join(" "));
    const selected =
      option && isCurrent(option)
        ? option
        : await tabUntil(isCurrent, "Tab to the selected value, read as current", 20);
    if (!selected) throw new Error("No option value was read as current");
    selected.pass = true;
    const next = await step("Tab", "The next option value, a link", { expectSpeech: /link/i });
    // The link's name ends with its place in the list ("Large, 4 of 5"); the cart message doesn't.
    const optionName = (next.focus.match(/"(.+)"/)?.[1] ?? "").replace(/, \d+ of \d+$/, "");
    await step("Enter", "“<option> selected, <price>”; focus stays on the option", {
      expectSpeech: /selected, (£|sold out)/i,
      expectFocus: /<a>/,
    });
    // Every value left in this group and in any second one (a bed's 7 colours) is a Tab stop.
    const add = await tabUntil((row) => /Add to cart/.test(row.focus), "Tab to Add to cart", 30);
    if (!add) throw new Error("Tab never reached Add to cart");
    add.pass = /add to cart, button/i.test(add.said.join(" "));
    const title = await page.evaluate(
      () => document.querySelector("h1")?.textContent?.trim() ?? "",
    );
    // NVDA reads "Lite™" as "Lite trademark", and "L61cm" as "L 61cm".
    const quoted = (text) =>
      text
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s*™/g, "(?:™| trademark)")
        .replace(/([a-z])(?=\d)/gi, "$1\\s*");
    // With two things to choose, the message names both: "<product>, <size> / <colour> added …".
    await step(
      "Enter",
      "“Cart, dialog, 1 item, estimated total …”, then “<product>, <option> added to your cart.”",
      {
        expectSpeech: new RegExp(
          `Cart, dialog, \\d+ items?, estimated total.*${quoted(title)}, [^|]*${quoted(optionName)}[^|]* added to your cart\\.`,
          "i",
        ),
        rejectSpeech: /http|Checkout Checkout/i,
        expectFocus: /in #cart-drawer/,
      },
    );
    await step("d", "Next landmark inside the dialog", { info: true });
    await step("Escape", "Closes the drawer; “Add to cart, button”", {
      expectSpeech: /add to cart, button/i,
      expectFocus: /product-add-to-cart/,
    });
    failCart = true;
    await step(
      "Enter",
      "Forced failure (503): “alert, Something went wrong …”, and nothing says “added”",
      {
        expectSpeech: /alert.*(wrong|try again)/i,
        rejectSpeech: /added to your cart/i,
      },
    );
    failCart = false;
    if (await page.evaluate(() => Boolean(document.querySelector("dialog#cart-drawer[open]")))) {
      await step("Escape", "Close the drawer the failure opened", {
        expectFocus: /product-add-to-cart/,
      });
    }
  },

  async cart() {
    screen = "Cart drawer";
    await goto("/");
    await focusOn("[data-testid=cart-trigger]", "cart link");
    await step("Enter", "“Cart, dialog, <count>, estimated total …”, then the heading", {
      expectSpeech: /Cart, dialog, \d+ items?, estimated total/i,
      rejectSpeech: /http/i,
      expectFocus: /in #cart-drawer/,
    });
    const increase = await tabUntil(
      (row) => /Increase quantity/.test(row.focus),
      "Tab to the line's Increase button",
    );
    if (increase) increase.pass = /increase quantity for .*button/i.test(increase.said.join(" "));
    await step("Enter", "“<line>, quantity 2. Estimated total …”; focus stays on Increase", {
      expectSpeech: /quantity \d+\. Estimated total/i,
      expectFocus: /Increase quantity/,
    });
    await step("Tab", "“Remove <line>, button”", { expectSpeech: /remove .*button/i });
    await step("Enter", "“<line> removed. Your cart is empty.”; focus on the Cart heading", {
      expectSpeech: /removed\. (Your cart is empty|Estimated total)/i,
      expectFocus: /cart-drawer-title|Remove/,
    });
    await step("Escape", "Closes; focus returns to the cart link", { expectFocus: /<a>.*cart/i });
  },

  async menu() {
    screen = "Phone menu (390px)";
    await goto("/", { width: 390 });
    await focusOn("[data-testid=nav-trigger]", "menu button");
    await step("Enter", "“Menu, dialog”, then “Close menu, button”", {
      expectSpeech: /^Menu, dialog \| Close menu, button/i,
      expectFocus: /Close menu.*in #mobile-nav-drawer/,
    });
    await step("Tab", "The first menu link", {
      expectSpeech: /link/i,
      expectFocus: /in #mobile-nav-drawer/,
    });
    await step("Tab", "A section with a sub-menu: “<name>, button, collapsed”", {
      expectSpeech: /button, collapsed/i,
      expectFocus: /<summary>/,
    });
    await step("Space", "“expanded”", { expectSpeech: /expanded/i, expectFocus: /<summary>/ });
    await step("Tab", "The first link inside the section", { expectSpeech: /link/i });
    await step("Escape", "Closes; “Menu, button”", {
      expectSpeech: /Menu, button/i,
      expectFocus: /<button> "Menu"/,
    });

    screen = "Search drawer (390px)";
    await focusOn('header a[aria-label="Search"]', "search link");
    await step("Enter", "“Search, dialog”, then “Search products, edit”", {
      expectSpeech: /search products, edit/i,
      expectFocus: /search-drawer-query/,
    });
    await step("type “dog bed”", "The suggestion count, from inside the dialog", {
      act: () => typeChecked("dog bed"),
      expectSpeech: /suggestions? for/i,
    });
    await step("Tab", "“Close, button”", { expectSpeech: /close, button/i });
    await step("Tab", "The first suggestion (a search term, collection or product), link", {
      expectSpeech: /link/i,
    });
    await step("Escape", "Closes; focus returns to the Search link", {
      expectSpeech: /search/i,
      expectFocus: /<a> "Search"/,
    });
  },

  async desktopNav() {
    screen = "Desktop menu (1440px)";
    await goto("/");
    await focusOn("[data-desktop-nav] button[aria-expanded]", "menu disclosure button");
    // Focus alone opens the panel, so the first Enter closes it and the second opens it again.
    await step("Enter", "“collapsed”: focus had opened the panel", {
      expectSpeech: /collapsed/i,
      expectFocus: /categories/,
    });
    await step("Enter", "“expanded”", { expectSpeech: /expanded/i, expectFocus: /categories/ });
    await step("Tab", "The first link in the panel, “Shop all …”", {
      expectSpeech: /link/i,
      expectFocus: /<a> "Shop all/,
    });
    await step("Escape", "“<name> categories, button, collapsed”, never “expanded”", {
      expectSpeech: /button, collapsed/i,
      rejectSpeech: /button, expanded/i,
      expectFocus: /categories/,
    });
  },

  async newsletter() {
    screen = "Newsletter (footer)";
    await goto("/");
    await focusOn("#newsletter-email", "newsletter email field");
    await step("Enter", "“Please enter your email address.”; focus stays in the field", {
      expectSpeech: /enter your email address/i,
      expectFocus: /newsletter-email/,
    });
    await step("type address", "Typing is echoed, with no error read on every key", {
      act: () => typeChecked("nvda.check@example.com"),
      rejectSpeech: /please include|is missing/i,
    });
    newsletterReply = { status: 500, contentType: "text/plain", body: "Internal Server Error" };
    await step("Enter", "Forced failure: “Something went wrong …”, said once", {
      expectSpeech: /^[^|]*(wrong|try again)[^|]*$/i,
    });
    newsletterReply = {
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, subscribed: true }),
    };
    await step("Enter", "Success (answered in the browser): said once", {
      expectSpeech: /^[^|]*Thank you for joining us\.[^|]*$/,
    });
    newsletterReply = null;
  },
};

let stopped = null;
try {
  // Shopify's cookie banner is a dialog that would capture NVDA's navigation, so decline it first.
  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await page.evaluate(() =>
    [...document.querySelectorAll("#shopify-pc__banner button")]
      .find((b) => b.textContent?.trim() === "Decline")
      ?.click(),
  );
  await sleep(800);
  await bringToFront();
  await nvda.start();
  await sleep(4_000);
  for (const [name, run] of Object.entries(flows)) {
    if (ONLY && !ONLY.includes(name)) continue;
    try {
      await run();
    } catch (error) {
      if (error instanceof NotInFront) throw error;
      console.log(`\n!! ${name}: ${error.message}`);
      steps.push({
        n: ++n,
        screen,
        key: "-",
        expected: `the ${name} flow runs`,
        said: [],
        focus: "",
        pass: false,
        error: error.message,
      });
    }
  }
} catch (error) {
  stopped = error.message;
  console.log(`\n!! ${stopped}`);
} finally {
  fs.writeFileSync(`${OUT}.json`, JSON.stringify({ stopped, steps, speech }, null, 2));
  const cell = (value) => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
  const tables = Object.entries(Object.groupBy(steps, (row) => row.screen)).map(([name, rows]) =>
    [
      `### ${name}`,
      "",
      "| Key | Expected | Observed (NVDA's words; focus) | Result |",
      "| --- | --- | --- | --- |",
      ...rows.map(
        (r) =>
          `| ${cell(r.key)} | ${cell(r.expected)} | ${cell(r.said.map((s) => `“${s}”`).join(" ") || r.error || "(nothing)")}; ${cell(r.focus)} | ${r.pass === null ? "–" : r.pass ? "pass" : "**FAIL**"} |`,
      ),
    ].join("\n"),
  );
  fs.writeFileSync(`${OUT}.md`, `${stopped ? `**${stopped}**\n\n` : ""}${tables.join("\n\n")}\n`);
  await nvda.stop().catch(() => {});
  await browser.close().catch(() => {});
  helper.stdin.end();
}
const failed = steps.filter((row) => row.pass === false).length;
console.log(
  stopped
    ? `\n✖ ${stopped}`
    : failed
      ? `\n✖ ${failed} NVDA step(s) failed.`
      : "\n✔ NVDA flows passed.",
);
process.exit(stopped || failed ? 1 : 0);
