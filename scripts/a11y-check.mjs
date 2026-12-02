// `npm run a11y`: automated accessibility check against a running storefront.
// Start the app first (`npm run dev`), then run this in a second terminal.
//
// It fails on what a machine can prove: axe-core WCAG 2.2 A/AA violations of
// serious or critical impact, page structure (one h1, no skipped heading levels,
// one <main>, lang, title, alt attributes, named navs), a keyboard sweep that
// needs a visible focus indicator on every tab stop, and 320px reflow. Passing
// it is the floor, not proof: the manual keyboard and screen-reader checks in
// ENGINEERING.md still apply.
//
//   A11Y_BASE_URL  storefront to test (default http://localhost:5173)
//   CHROME_PATH    Chrome, Chromium or Edge binary (auto-detected if unset)
import fs from "node:fs";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";

const BASE = (process.env.A11Y_BASE_URL ?? "http://localhost:5173").replace(/\/$/, "");
const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const DARK_PREVIEW = "scheme%3Dmidnight"; // pawven_design cookie value for a dark scheme

// Known failures we can't fix in this repo. Each needs a reason; remove the entry once fixed.
const KNOWN_FOCUS_ISSUES = [
  { selector: "#shopify-pc__banner", reason: "Shopify's injected cookie banner styles its own buttons" },
];

const CHROME_CANDIDATES = {
  win32: [
    `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
};

function findChrome() {
  const found = process.env.CHROME_PATH ?? (CHROME_CANDIDATES[process.platform] ?? []).find((p) => fs.existsSync(p));
  if (!found) fail("No Chrome, Chromium or Edge found. Set CHROME_PATH to the browser binary.");
  return found;
}

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

try {
  await fetch(BASE, { signal: AbortSignal.timeout(30_000) });
} catch {
  fail(`Nothing is answering at ${BASE}. Start the app with \`npm run dev\` first, or set A11Y_BASE_URL.`);
}

const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true });

async function open(path, width, { dark = false } = {}) {
  const page = await browser.newPage();
  if (dark) await page.setCookie({ name: "pawven_design", value: DARK_PREVIEW, url: BASE });
  const mobile = width < 600;
  await page.setViewport({ width, height: mobile ? 844 : 900, isMobile: mobile, hasTouch: mobile });
  await page.goto(BASE + path, { waitUntil: "load", timeout: 90_000 });
  await new Promise((resolve) => setTimeout(resolve, 1000)); // let hydration and fonts settle
  return page;
}

async function axe(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
    const { violations } = await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
    return violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  });
}

function structure(page) {
  return page.evaluate(() => {
    const visible = (el) => !el.closest("dialog:not([open]), [hidden]");
    const levels = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(visible).map((h) => Number(h.tagName[1]));
    const problems = [];
    const h1s = levels.filter((l) => l === 1).length;
    if (h1s !== 1) problems.push(`${h1s} h1 elements (need exactly 1)`);
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] > levels[i - 1] + 1) problems.push(`heading level skips h${levels[i - 1]} → h${levels[i]}`);
    }
    const mains = document.querySelectorAll("main").length;
    if (mains !== 1) problems.push(`${mains} <main> elements (need exactly 1)`);
    if (!document.documentElement.lang) problems.push("<html> has no lang");
    if (!document.title.trim()) problems.push("empty <title>");
    const noAlt = document.querySelectorAll("img:not([alt])").length;
    if (noAlt) problems.push(`${noAlt} <img> without an alt attribute`);
    const navs = [...document.querySelectorAll("nav")];
    const unnamed = navs.filter((n) => !n.hasAttribute("aria-label") && !n.hasAttribute("aria-labelledby")).length;
    if (navs.length > 1 && unnamed) problems.push(`${unnamed} of ${navs.length} <nav> elements have no accessible name`);
    return [...new Set(problems)];
  });
}

async function keyboardSweep(page, knownSelectors) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  const failures = [];
  const known = [];
  const smallTargets = [];
  let stops = 0;
  for (let i = 0; i < 250; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate((knownSelectors) => {
      const host = document.activeElement;
      if (!host || host === document.body) return null;
      if (host.hasAttribute("data-a11y-seen")) return { cycled: true };
      host.setAttribute("data-a11y-seen", "");
      let inner = host;
      while (inner.shadowRoot?.activeElement) inner = inner.shadowRoot.activeElement;
      const ring = (el) => {
        const cs = getComputedStyle(el);
        const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 && cs.outlineColor !== "rgba(0, 0, 0, 0)";
        return outline || (cs.boxShadow && cs.boxShadow !== "none");
      };
      // Custom checkboxes and swatches draw the ring on a sibling inside their label.
      const label = (host.id && document.querySelector(`label[for="${CSS.escape(host.id)}"]`)) || host.closest("label, li");
      const visible = ring(host) || ring(inner) || (label && (ring(label) || [...label.querySelectorAll("*")].some(ring)));
      const r = host.getBoundingClientRect();
      const name = (host.getAttribute("aria-label") || host.textContent || host.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 50);
      return {
        desc: `<${host.tagName.toLowerCase()}> "${name}"`,
        visible,
        hidden: r.width === 0 || r.height === 0 || host.closest("[aria-hidden='true']") !== null,
        small: (r.width < 24 || r.height < 24) && !host.closest("p, li") && host.tagName !== "INPUT",
        size: `${Math.round(r.width)}×${Math.round(r.height)}`,
        known: knownSelectors.some((s) => host.closest(s)),
      };
    }, knownSelectors);
    if (!stop) continue;
    if (stop.cycled) break;
    stops++;
    if (stop.known && (!stop.visible || stop.hidden)) known.push(stop.desc);
    else if (!stop.visible) failures.push(`no visible focus indicator on ${stop.desc}`);
    else if (stop.hidden) failures.push(`focus lands on a hidden or aria-hidden element ${stop.desc}`);
    if (stop.small) smallTargets.push(`${stop.desc} ${stop.size}`);
  }
  return { stops, failures, known, smallTargets };
}

async function reflowAt320(path) {
  const page = await open(path, 320);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.close();
  return width > 321 ? [`horizontal scroll at 320px (page is ${width}px wide)`] : [];
}

// Find a real product so the check survives catalogue changes.
const probe = await open("/collections/all", 1440);
const productPath = await probe.evaluate(() => document.querySelector("main a[href*='/products/']")?.getAttribute("href")?.split("?")[0]);
await probe.close();

const pages = [
  ["Home", "/", 1440],
  ["Home (mobile)", "/", 390],
  ["Collection", "/collections/all", 1440],
  ["Collection (mobile)", "/collections/all", 390],
  ...(productPath ? [["Product", productPath, 1440], ["Product (mobile)", productPath, 390]] : []),
  ["Search", "/search?q=bed", 1440],
  ["Cart", "/cart", 1440],
  ["About", "/pages/about", 1440],
  ["Not found", "/a11y-check-missing-page", 1440],
  ["Design settings", "/settings", 1440],
  ["Home, dark scheme", "/", 1440, { dark: true }],
  ...(productPath ? [["Product, dark scheme", productPath, 1440, { dark: true }]] : []),
];
const reflowPaths = ["/", "/collections/all", "/cart", ...(productPath ? [productPath] : [])];

let failed = 0;
const report = (label, failures, warnings) => {
  failed += failures.length;
  console.log(`${failures.length ? "✖" : "✔"} ${label}${warnings.length ? ` (${warnings.length} warning${warnings.length > 1 ? "s" : ""})` : ""}`);
  for (const f of failures) console.log(`    FAIL ${f}`);
  for (const w of warnings) console.log(`    warn ${w}`);
};

console.log(`Accessibility check against ${BASE}\n`);
if (!productPath) console.log("warn: no product found on /collections/all, so product pages were skipped\n");
const knownSelectors = KNOWN_FOCUS_ISSUES.map((k) => k.selector);
for (const [label, path, width, options] of pages) {
  const page = await open(path, width, options);
  const violations = await axe(page);
  const structural = await structure(page);
  const keys = await keyboardSweep(page, knownSelectors);
  await page.close();
  const severe = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const minor = violations.filter((v) => !severe.includes(v));
  report(
    `${label} ${path} — ${keys.stops} tab stops`,
    [
      ...severe.map((v) => `axe ${v.impact} ${v.id}: ${v.help} → ${v.targets.join(", ")}`),
      ...structural,
      ...keys.failures,
    ],
    [
      ...minor.map((v) => `axe ${v.impact} ${v.id}: ${v.help} → ${v.targets.join(", ")}`),
      ...keys.smallTargets.map((t) => `target under 24×24px (allowed only if spaced or inline): ${t}`),
      ...keys.known.map((k) => `known issue, not failing: ${k}`),
    ],
  );
}
for (const path of reflowPaths) report(`Reflow at 320px ${path}`, await reflowAt320(path), []);
await browser.close();

console.log(
  failed
    ? `\n✖ ${failed} accessibility failure(s). Fix them before you push.`
    : "\n✔ Automated accessibility checks passed. Now do the manual keyboard and screen-reader checks in ENGINEERING.md.",
);
if (KNOWN_FOCUS_ISSUES.length) {
  console.log(`Known issues allowed (see scripts/a11y-check.mjs): ${KNOWN_FOCUS_ISSUES.map((k) => k.reason).join("; ")}`);
}
process.exit(failed ? 1 : 0);
