// `npm run usage`: checks that everything a shopper can use has a name to be counted under
// (docs/usage.md). It opens one page of every kind on a phone and a desktop, opens each menu and panel,
// puts a product in the bag, and fails if it finds:
//   - a control the names table (app/lib/usage-names.ts) doesn't cover, which would be counted as
//     "unnamed-button";
//   - a page counted as "/other".
// It also lists names in the table that matched nothing: often a component that was renamed.
//
//   npm run dev            in one terminal
//   npm run usage          in another; add `-- --list` to print every name found
//
// Copied from WaypointGroup/shared. Change it there, then run sync.mjs.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

import puppeteer from "puppeteer-core";

import { USAGE_NAMES } from "../app/lib/usage-names.ts";
import { pagePattern } from "../app/lib/usage/names.ts";
import { BASE, isLocalUrl, launchOptions, requireRunningApp, stop } from "./a11y-browser.mjs";

const LIST = process.argv.includes("--list");
const SCREENS = {
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900 },
};
/** Pages a link may not lead to. The last two are a search that finds nothing and a missing page. */
const ALWAYS = [
  "/collections",
  "/cart",
  "/search?q=set",
  "/search?q=dog",
  "/search?q=zzqqxx",
  "/not-a-page",
];
/** The missing page is not a kind of page to count apart. */
const MAY_BE_OTHER = ["/not-a-page"];
const NOT_PAGES = /^\/(account\/|api\/|checkout|cart\/)|\.\w+$/;

// It puts something in a bag, so it never runs against the live shop.
if (!isLocalUrl(BASE)) stop(`${BASE} isn't a local URL. Run this against npm run dev.`);
await requireRunningApp();

// The page runs the shop's real naming code, so this can't disagree with the tracker.
const source = stripTypeScriptTypes(
  readFileSync(new URL("../app/lib/usage/names.ts", import.meta.url), "utf8"),
);
const NAMES_MODULE = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;

/** Every control on the page now: its name, and enough to find it by. */
const readControls = (page) =>
  page.evaluate(
    async (address, table) => {
      const { CONTROL_SELECTOR, nameOf } = await import(address);
      return [...document.querySelectorAll(CONTROL_SELECTOR)].map((control) => {
        const name = nameOf(control, table, location.origin);
        if (!name.includes(".unnamed-")) return { name };
        const words = (control.getAttribute("aria-label") ?? control.textContent ?? "").trim();
        const tag = control.cloneNode(false).outerHTML.replace(/ class="[^"]*"/, "");
        return { name, what: `“${words.slice(0, 60)}” ${tag.slice(0, 200)}` };
      });
    },
    NAMES_MODULE,
    USAGE_NAMES,
  );

/** Which of the table's own names matched something, so a name that never does can be reported. */
const readMatches = (page) =>
  page.evaluate(
    ({ areas, controls }) =>
      [...areas, ...controls]
        .filter(([, selector]) => document.querySelector(selector))
        .map(([name, selector]) => `${name} ${selector}`),
    USAGE_NAMES,
  );

const readLinks = (page) =>
  page.$$eval("a[href]", (links) =>
    links.filter((link) => link.origin === location.origin).map((link) => link.pathname),
  );

const found = new Map(); // page → names
const unnamed = new Map(); // name and tag → where
const others = new Set();
const matched = new Set();

async function record(page, where) {
  const path = new URL(page.url()).pathname;
  const pattern = pagePattern(path, USAGE_NAMES);
  if (pattern === "/other" && !MAY_BE_OTHER.includes(path)) others.add(path);
  const names = found.get(pattern) ?? new Set();
  found.set(pattern, names);
  for (const { name, what } of await readControls(page)) {
    names.add(name);
    if (what && !unnamed.has(what)) unnamed.set(what, `${name} on ${path} (${where})`);
  }
  for (const each of await readMatches(page)) matched.add(each);
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Opens what is closed (menus, panels, folding sections), one at a time, and looks inside each. */
async function openEverything(page, address, where) {
  const openers = 'button[aria-haspopup], button[aria-expanded="false"], a[aria-haspopup]';
  const count = await page.$$eval(openers, (all) => all.length);
  for (let index = 0; index < Math.min(count, 12); index++) {
    const pressed = await page.evaluate(
      (selector, at) => {
        const opener = document.querySelectorAll(selector)[at];
        if (!opener?.checkVisibility()) return false;
        opener.click();
        return true;
      },
      openers,
      index,
    );
    if (!pressed) continue;
    await pause(700);
    if (new URL(page.url()).pathname !== new URL(address, BASE).pathname) {
      await page.goto(BASE + address, { waitUntil: "networkidle2", timeout: 90_000 });
      continue;
    }
    await record(page, where);
    await page.keyboard.press("Escape");
    await pause(300);
  }
}

/** Presses the first control with this name that can be seen. */
const press = (page, wanted) =>
  page.evaluate(
    async (address, table, name) => {
      const { CONTROL_SELECTOR, nameOf } = await import(address);
      const control = [...document.querySelectorAll(CONTROL_SELECTOR)].find(
        (each) =>
          nameOf(each, table, location.origin) === name &&
          each.checkVisibility() &&
          !each.disabled &&
          each.getAttribute("aria-disabled") !== "true",
      );
      control?.click();
      return Boolean(control);
    },
    NAMES_MODULE,
    USAGE_NAMES,
    wanted,
  );

const browser = await puppeteer.launch(launchOptions());
try {
  for (const [where, viewport] of Object.entries(SCREENS)) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    // The naming code is added by this script, which the shop's security policy rightly refuses.
    await page.setBypassCSP(true);
    await page.setViewport(viewport);
    const queue = ["/", ...ALWAYS];
    const kinds = new Set();
    // A few products, because only one with choices shows them, and a sold-out one can't be added.
    const allowed = (path) => (path.includes("/products/") ? 3 : 1);
    const visits = new Map();
    while (queue.length > 0) {
      const address = queue.shift();
      const path = new URL(address, BASE).pathname;
      const kind = ALWAYS.includes(address) ? address : pagePattern(path, USAGE_NAMES);
      const times = visits.get(kind) ?? 0;
      if (kind !== "/other" && times >= allowed(path)) continue;
      visits.set(kind, times + 1);
      if (kind === "/other" && kinds.has(path)) continue;
      kinds.add(path);
      await page.goto(BASE + address, { waitUntil: "networkidle2", timeout: 90_000 });
      await pause(1500);
      await record(page, where);
      for (const link of await readLinks(page)) if (!NOT_PAGES.test(link)) queue.push(link);
      await openEverything(page, address, where);
      // Some products need a size chosen before they can be added.
      const isProduct = path.includes("/products/");
      let added = isProduct && (await press(page, "product.add-to-bag"));
      if (isProduct && !added && (await press(page, "product.option"))) {
        await pause(1500);
        added = await press(page, "product.add-to-bag");
      }
      if (added) {
        await pause(2500);
        await record(page, where);
        await page.goto(`${BASE}/cart`, { waitUntil: "networkidle2", timeout: 90_000 });
        await record(page, where);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}

if (LIST) {
  for (const [page, names] of [...found].sort()) {
    console.log(`\n${page}`);
    for (const name of [...names].sort()) console.log(`  ${name}`);
  }
  console.log("");
}
const all = new Set([...found.values()].flatMap((names) => [...names]));
console.log(`${found.size} kinds of page, ${all.size} names.`);

const unused = [...USAGE_NAMES.areas, ...USAGE_NAMES.controls]
  .map(([name, selector]) => `${name} ${selector}`)
  .filter((each) => !matched.has(each));
if (unused.length > 0) {
  console.log(`\nIn the table, but matched nothing this time (renamed, or not showing today):`);
  for (const each of unused) console.log(`  ${each}`);
}
if (!all.has("bag.checkout")) {
  console.log("\nNo product went in the bag, so what is inside a full bag wasn't checked.");
}
for (const path of others) {
  console.error(`✖ ${path} is counted as "/other". Add it to pages in usage-names.ts.`);
}
for (const [what, place] of unnamed) console.error(`✖ ${place}\n    ${what}`);
if (others.size + unnamed.size > 0) {
  console.error(`\n✖ ${unnamed.size} controls without a name, ${others.size} pages not known.`);
  process.exit(1);
}
console.log("\n✔ Everything a shopper can use has a name.");
