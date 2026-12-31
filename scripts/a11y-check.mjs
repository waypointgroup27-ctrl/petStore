// `npm run a11y`: automated accessibility check against a running storefront.
// Start the app first (`npm run dev`), then run this in a second terminal.
//
// It fails on what a machine can prove:
// - axe-core WCAG 2.2 A/AA violations of serious or critical impact (best-practice rules only warn)
// - page structure: one h1, no skipped heading levels, one <main>, lang, title, alt attributes, named navs
// - a keyboard sweep: every tab stop must look different when focused (outline, shadow, border,
//   colour or background on a visible element), compared with the same element unfocused
// - no horizontal scroll at 320px
// - target size (house rule, docs/accessibility.md §2.2): every pointer target has a 44×44 CSS px
//   square that lands on it (48×48 for icon-only buttons), found by hit-testing, so padding,
//   labels and stretched ::after areas count. Links inside a sentence are exempt (2.5.5).
// - large text (docs/accessibility.md §2.4): with the browser's default font size at 24px (390px
//   wide) and 32px (768px and 1440px wide), with the WCAG 1.4.12 text-spacing overrides, and at
//   200% zoom, nothing scrolls sideways
// - text size (house rule, docs/accessibility.md §2.3): no visible text, input or badge is under
//   12px (0.75rem) at the browser's default font size
// - every page linked from the header, footer, /collections and /collections/all, at 390px and
//   1440px: target sizes and text sizes, so a new collection or product can't slip through
// `npm run a11y` then runs `a11y-keyboard.mjs`: keyboard paths, focus and announcements.
// Passing it is the floor, not proof: the manual keyboard and screen-reader checks in
// ENGINEERING.md §6 still apply.
//
//   A11Y_BASE_URL  storefront to test, local URLs only (default http://localhost:5173)
//   CHROME_PATH    Chrome, Chromium or Edge binary (auto-detected if unset)
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

import { BASE, isLocalUrl, launchOptions, requireRunningApp, stop } from "./a11y-browser.mjs";

const axeSource = fs.readFileSync(
  createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  "utf8",
);
const MAX_TAB_STOPS = 250;
const MIN_TEXT_PX = 12;

// Tab stops allowed to have no focus indicator, for now. Each needs a reason and a fix; remove it once fixed.
// Entries look like { selector: "#id", reason: "What it is. Fix: how" }.
const KNOWN_NO_FOCUS_RING = [];

// The cart views add a product to a cart, so this runs against a local app only.
if (!isLocalUrl(BASE)) {
  stop(
    `${BASE} isn't a local URL. These checks add to a cart, so they only run against npm run dev.`,
  );
}
await requireRunningApp();
const browser = await puppeteer.launch(launchOptions());

async function open(path, width) {
  const page = await browser.newPage();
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
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: tags },
      // 2.5.3 Label in Name: axe marks this rule experimental, so tags alone don't run it.
      rules: { "label-content-name-mismatch": { enabled: true } },
    });
    return violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      wcag: v.tags.some((t) => /^wcag\d/.test(t)),
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
    }));
  });
}

function structure(page) {
  return page.evaluate(() => {
    // checkVisibility() is false for display:none (closed dialogs, [hidden]) but true for visually
    // hidden headings, which screen readers still announce.
    const levels = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
      .filter((h) => h.checkVisibility())
      .map((h) => Number(h.tagName[1]));
    const problems = [];
    const h1s = levels.filter((l) => l === 1).length;
    if (h1s !== 1) problems.push(`${h1s} h1 elements (need exactly 1)`);
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] > levels[i - 1] + 1)
        problems.push(`heading level skips h${levels[i - 1]} → h${levels[i]}`);
    }
    const mains = document.querySelectorAll("main").length;
    if (mains !== 1) problems.push(`${mains} <main> elements (need exactly 1)`);
    if (!document.documentElement.lang) problems.push("<html> has no lang");
    if (!document.title.trim()) problems.push("empty <title>");
    const noAlt = document.querySelectorAll("img:not([alt])").length;
    if (noAlt) problems.push(`${noAlt} <img> without an alt attribute`);
    const navs = [...document.querySelectorAll("nav")];
    const unnamed = navs.filter(
      (n) => !n.hasAttribute("aria-label") && !n.hasAttribute("aria-labelledby"),
    ).length;
    if (navs.length > 1 && unnamed)
      problems.push(`${unnamed} of ${navs.length} <nav> elements have no accessible name`);
    return [...new Set(problems)];
  });
}

// Runs in the page after each Tab press. First it settles the previous stop: did any visible
// element around it look different while it had focus than it does now? Then it records the
// new stop's look so the next call can compare.
function inspectTabStop(knownSelectors) {
  const state = window.__a11ySweep;
  // Only what is actually painted counts: an outline-offset change with no outline drawn is invisible.
  const painted = (style, width, color) =>
    style !== "none" && style !== "hidden" && parseFloat(width) > 0 && color !== "rgba(0, 0, 0, 0)";
  const look = (el) => {
    const cs = getComputedStyle(el);
    const outline = painted(cs.outlineStyle, cs.outlineWidth, cs.outlineColor)
      ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} ${cs.outlineOffset}`
      : "none";
    const borders = ["Top", "Right", "Bottom", "Left"].map((side) => {
      const [style, width, color] = [
        cs[`border${side}Style`],
        cs[`border${side}Width`],
        cs[`border${side}Color`],
      ];
      return painted(style, width, color) ? `${style} ${width} ${color}` : "none";
    });
    // A stretched link (the product card) draws its ring on ::after, round the whole card.
    const pseudo = ["::before", "::after"].map((part) => {
      const ps = getComputedStyle(el, part);
      return painted(ps.outlineStyle, ps.outlineWidth, ps.outlineColor)
        ? `${part} ${ps.outlineStyle} ${ps.outlineWidth} ${ps.outlineColor}`
        : "none";
    });
    return [
      outline,
      ...pseudo,
      cs.boxShadow,
      ...borders,
      cs.backgroundColor,
      cs.color,
      cs.textDecorationLine,
    ].join("|");
  };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width > 1 &&
      r.height > 1 &&
      cs.visibility !== "hidden" &&
      Number(cs.opacity) > 0 &&
      cs.clipPath === "none" &&
      cs.clip === "auto"
    );
  };
  for (const animation of document.getAnimations()) {
    try {
      animation.finish(); // measure end states, not mid-transition
    } catch {
      // infinite animations can't finish; they don't affect focus styles
    }
  }

  let previousRing = null; // null: couldn't tell (the element left the page)
  if (state.pending) {
    const live = state.pending.filter(([el]) => el.isConnected);
    if (live.length)
      previousRing = live.some(
        ([el, focusedLook, wasShown]) => wasShown && look(el) !== focusedLook,
      );
    state.pending = null;
  }

  const host = document.activeElement;
  if (!host || host === document.body) return { previousRing, stop: null };
  let inner = host;
  while (inner.shadowRoot?.activeElement) inner = inner.shadowRoot.activeElement;
  if (state.seen.has(inner)) return { previousRing, stop: { cycled: true } };
  state.seen.add(inner);

  // The indicator may be drawn on the element, inside its shadow root, on its label (custom
  // checkboxes, swatches) or on a wrapper (focus-within).
  const label =
    (host.id && document.querySelector(`label[for="${CSS.escape(host.id)}"]`)) ||
    host.closest("label, li");
  const around = new Set([host, inner, host.parentElement, host.parentElement?.parentElement]);
  if (label)
    for (const el of [label, ...[...label.querySelectorAll("*")].slice(0, 40)]) around.add(el);
  state.pending = [...around].filter(Boolean).map((el) => [el, look(el), shown(el)]);

  const r = host.getBoundingClientRect();
  const labelledBy = (host.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .map((id) => (id ? (document.getElementById(id)?.textContent ?? "") : ""))
    .join(" ");
  const name = (
    host.getAttribute("aria-label") ||
    labelledBy.trim() ||
    host.labels?.[0]?.textContent ||
    host.textContent ||
    host.getAttribute("placeholder") ||
    ""
  )
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 50);
  return {
    previousRing,
    stop: {
      desc: `<${host.tagName.toLowerCase()}${host.id ? `#${host.id}` : ""}> "${name}"`,
      hidden: r.width === 0 || r.height === 0 || host.closest("[aria-hidden='true']") !== null,
      small: (r.width < 24 || r.height < 24) && !host.closest("p, li") && host.tagName !== "INPUT",
      size: `${Math.round(r.width)}×${Math.round(r.height)}`,
      known: knownSelectors.find((s) => host.closest(s)) ?? null,
    },
  };
}

const usedKnownSelectors = new Set();

async function keyboardSweep(page) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
    window.__a11ySweep = { seen: new WeakSet(), pending: null };
  });
  const result = { stops: 0, failures: [], warnings: [] };
  let pending = null;
  let cycled = false;
  const knownSelectors = KNOWN_NO_FOCUS_RING.map((k) => k.selector);
  for (let i = 0; i < MAX_TAB_STOPS + 1 && !cycled; i++) {
    await page.keyboard.press("Tab");
    const { previousRing, stop: tabStop } = await page.evaluate(inspectTabStop, knownSelectors);
    if (pending) {
      if (previousRing === null)
        result.warnings.push(
          `couldn't confirm a focus indicator on ${pending.desc} (it left the page)`,
        );
      else if (!previousRing && pending.known) {
        usedKnownSelectors.add(pending.known);
        result.warnings.push(`known issue, not failing: no focus indicator on ${pending.desc}`);
      } else if (!previousRing)
        result.failures.push(`no visible focus indicator on ${pending.desc}`);
      pending = null;
    }
    if (!tabStop) continue;
    if (tabStop.cycled) cycled = true;
    else {
      result.stops++;
      if (tabStop.hidden)
        result.failures.push(`focus lands on a hidden or aria-hidden element ${tabStop.desc}`);
      if (tabStop.small)
        result.warnings.push(
          `target under 24×24px (allowed only if spaced or inline): ${tabStop.desc} ${tabStop.size}`,
        );
      pending = tabStop;
    }
  }
  if (!cycled)
    result.warnings.push(
      `stopped after ${MAX_TAB_STOPS} tab stops without wrapping round; later stops weren't checked`,
    );
  if (result.stops === 0) result.failures.push("no keyboard tab stops at all");
  return result;
}

/**
 * In the page: every visible pointer target must contain a 44×44 square (48×48 if it's an icon-only
 * button) whose points all hit the target, its labels, or its descendants. Hit-testing rather than
 * box sizes means padding, <label> and positioned ::after areas count, as they do for a finger.
 */
function measureTargets(scopeSelector) {
  const scope = scopeSelector ? document.querySelector(scopeSelector) : document;
  if (!scope) return [`no element matches ${scopeSelector}`];
  const selector =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])';
  const letters = (el) => {
    let text = "";
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) text += child.textContent;
        else if (child.nodeType === 1 && !child.matches(".sr-only")) walk(child);
      }
    };
    walk(el);
    return /\p{L}/u.test(text);
  };
  const inSentence = (el) =>
    el.tagName === "A" &&
    getComputedStyle(el).display === "inline" &&
    [...(el.parentElement?.childNodes ?? [])].some(
      (n) => n !== el && n.nodeType === 3 && n.textContent.trim().length > 1,
    );
  // Shopify's cookie banner overlays the page until it's answered; measure what's underneath.
  const banner = document.getElementById("shopify-pc__banner");
  const bannerDisplay = banner?.style.display ?? "";
  if (banner) banner.style.display = "none";
  const failures = new Map();
  const startX = window.scrollX;
  const startY = window.scrollY;
  for (const el of scope.querySelectorAll(selector)) {
    // Shopify's cookie banner is third-party; app.css sizes its buttons, but it isn't ours to fail on.
    if (el.closest('[inert], [hidden], [aria-hidden="true"], #shopify-pc__banner')) continue;
    if (!scopeSelector && el.closest("dialog:not([open])")) continue;
    // Inside a closed <details> (except its summary) content is skipped, though it may still have a box.
    const details = el.closest("details:not([open])");
    if (details && el !== details.querySelector(":scope > summary")) continue;
    if (el.matches(":disabled") || inSentence(el)) continue;
    // A visually hidden checkbox or radio is tapped through its label, so measure the label.
    let subject = el;
    let rect = el.getBoundingClientRect();
    if ((rect.width <= 1 || rect.height <= 1) && el.labels?.length) {
      subject = el.labels[0];
      rect = subject.getBoundingClientRect();
    }
    const style = getComputedStyle(subject);
    if (rect.width <= 1 || rect.height <= 1 || style.visibility === "hidden") continue;
    subject.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    rect = subject.getBoundingClientRect();
    const iconOnly = !letters(subject) && subject.querySelector("img, svg") !== null;
    const need = iconOnly ? 48 : 44;
    const hits = (target) =>
      target !== null &&
      (el.contains(target) ||
        subject.contains(target) ||
        [...(el.labels ?? [])].some((label) => label === target || label.contains(target)));
    // A slider is pressed on its thumb, which sits as far along the track as its value.
    const along = el.matches('input[type="range"]')
      ? (el.valueAsNumber - Number(el.min)) / (Number(el.max) - Number(el.min))
      : 0.5;
    const thumb = el.matches('input[type="range"]') ? need : 0;
    const cx = rect.left + thumb / 2 + (rect.width - thumb) * along;
    const cy = rect.top + rect.height / 2;
    // Inset 1px: boxes snap to whole pixels, so the last pixel of a target can belong to a
    // neighbour that touches it. Anything covering more than about 1px of the square still fails.
    const half = need / 2 - 1;
    let ok = true;
    // What a missed sample landed on instead, so a failure says what's in the way.
    let missed = "";
    // A 5×5 grid over the square, minus its four corners, which a small border-radius trims.
    for (let i = 0; i <= 4 && ok; i++) {
      for (let j = 0; j <= 4 && ok; j++) {
        const corner = (i === 0 || i === 4) && (j === 0 || j === 4);
        if (corner) continue;
        const x = cx - half + (i * 2 * half) / 4;
        const y = cy - half + (j * 2 * half) / 4;
        const found = document.elementFromPoint(x, y);
        ok = hits(found);
        if (!ok) {
          const what = found
            ? `${found.tagName.toLowerCase()}${found.id ? `#${found.id}` : ""}${[...found.classList]
                .slice(0, 2)
                .map((c) => `.${c}`)
                .join("")}`
            : "nothing (outside the viewport)";
          missed = `; at (${Math.round(x - rect.left)}, ${Math.round(y - rect.top)}) it hit ${what}`;
        }
      }
    }
    if (!ok) {
      const name = (
        subject.getAttribute("aria-label") ||
        el.textContent ||
        el.getAttribute("name") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40);
      const key = `${el.tagName.toLowerCase()} "${name}" is ${Math.round(rect.width)}×${Math.round(rect.height)}, needs ${need}×${need}${missed}`;
      failures.set(key, (failures.get(key) ?? 0) + 1);
    }
  }
  window.scrollTo({ left: startX, top: startY, behavior: "instant" });
  if (banner) banner.style.display = bannerDisplay;
  return [...failures].map(
    ([key, count]) => `target size: ${key}${count > 1 ? ` (×${count})` : ""}`,
  );
}

/**
 * In the page: visible text, and the text in visible form fields, smaller than `minPx`. Visually
 * hidden text (`.sr-only`) isn't seen, so it doesn't count; text hidden by opacity does.
 * Shopify's cookie banner is third-party and skipped.
 */
function measureTextSizes(scopeSelector, minPx, minFieldPx = 16) {
  const scope = scopeSelector ? document.querySelector(scopeSelector) : document.body;
  if (!scope) return [`no element matches ${scopeSelector}`];
  const small = new Map();
  const note = (el, text, size, floor = minPx) => {
    const name = text.replace(/\s+/g, " ").trim().slice(0, 40);
    const key = `${el.tagName.toLowerCase()} "${name}" is ${size}px, under ${floor}px`;
    small.set(key, (small.get(key) ?? 0) + 1);
  };
  const skip = "script, style, noscript, template, .sr-only, #shopify-pc__banner";
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el || el.closest(skip)) continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < minPx) note(el, node.textContent, size);
  }
  const fields = scope.querySelectorAll(
    'input:not([type="hidden"], [type="checkbox"], [type="radio"]), select, textarea',
  );
  for (const el of fields) {
    if (el.closest(skip) || !el.checkVisibility({ visibilityProperty: true })) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    // iOS Safari zooms in on a field under 16px and stays zoomed in after it closes.
    if (size < minFieldPx) note(el, el.value || el.placeholder || el.name, size, minFieldPx);
  }
  return [...small].map(([key, count]) => `text size: ${key}${count > 1 ? ` (×${count})` : ""}`);
}

// The browser's own default font size, as a reader would set it (Chrome Settings › Appearance).
// `html { font-size }` is not the same: rem media queries ignore it.
async function largeTextBrowser(fontSize) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "a11y-font-"));
  profileDirs.push(dir);
  fs.mkdirSync(path.join(dir, "Default"));
  fs.writeFileSync(
    path.join(dir, "Default", "Preferences"),
    JSON.stringify({ webkit: { webprefs: { default_font_size: fontSize } } }),
  );
  return puppeteer.launch(launchOptions({ userDataDir: dir }));
}

const profileDirs = [];

const TEXT_SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`;

/** Sideways scroll with the given browser, width and optional stylesheet; Shopify's banner is hidden. */
async function sidewaysScroll(fromBrowser, pagePath, width, { css = "", fontSize = 16 } = {}) {
  const page = await fromBrowser.newPage();
  const mobile = width < 600;
  await page.setViewport({ width, height: mobile ? 844 : 900, isMobile: mobile, hasTouch: mobile });
  await page.goto(BASE + pagePath, { waitUntil: "load", timeout: 90_000 });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await page.addStyleTag({ content: `#shopify-pc__banner { display: none !important; } ${css}` });
  const result = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > vw + 1)
      .filter((el) => {
        for (let n = el.parentElement; n && n !== document.body; n = n.parentElement)
          if (/auto|scroll|hidden|clip/.test(getComputedStyle(n).overflowX)) return false;
        return true;
      })
      .slice(0, 3)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")}`,
      );
    return {
      scrollWidth: document.documentElement.scrollWidth,
      vw,
      wide,
      rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
    };
  });
  await page.close();
  // Fail loudly if the browser ignored the font-size setting, rather than test nothing.
  if (result.rootPx !== fontSize)
    return [
      `the browser ignored the default font size: root is ${result.rootPx}px, not ${fontSize}px`,
    ];
  return result.scrollWidth > result.vw + 1
    ? [
        `horizontal scroll (page is ${result.scrollWidth}px wide in ${result.vw}px): ${result.wide.join(", ")}`,
      ]
    : [];
}

async function reflowAt320(path) {
  const page = await open(path, 320);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.close();
  return width > 321 ? [`horizontal scroll at 320px (page is ${width}px wide)`] : [];
}

/** Opens something (a drawer, a menu) and measures the targets inside it; null if it didn't open. */
async function measureOpened(page, opener, scope) {
  await page.evaluate(opener);
  // Wait for it to open (the cart drawer opens once the add has finished), then for its slide-in
  // to end: a drawer still moving has part of its controls off screen.
  const opened = await page.waitForSelector(scope, { timeout: 15_000 }).catch(() => null);
  if (!opened) return null;
  await page.evaluate(
    (s) =>
      Promise.race([
        Promise.all(
          document
            .querySelector(s)
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => {})),
        ),
        // An endless animation (a spinner) never finishes, so don't wait past this.
        new Promise((resolve) => setTimeout(resolve, 3_000)),
      ]),
    scope,
  );
  await new Promise((resolve) => setTimeout(resolve, 200));
  const found = [
    ...(await page.evaluate(measureTargets, scope)),
    ...(await page.evaluate(measureTextSizes, scope, MIN_TEXT_PX)),
  ];
  await page.keyboard.press("Escape");
  await new Promise((resolve) => setTimeout(resolve, 400));
  return found;
}

const clickFirstVisible = (selector) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getBoundingClientRect().width > 0)?.click()`;

/** Drawers and menus to open on a page view, as [name, script that opens it, scope to measure]. */
function openables(pagePath, width) {
  const phone = width < 600;
  const list = [];
  if (phone && pagePath === "/") {
    list.push(["menu drawer", clickFirstVisible("[data-testid=nav-trigger]"), "dialog[open]"]);
    list.push([
      "search drawer",
      clickFirstVisible('header a[aria-label="Search"]'),
      "dialog[open]",
    ]);
    // Last, because Escape doesn't close them: the keyboard sweep then covers their links too.
    list.push([
      "footer link groups",
      'document.querySelectorAll("footer details").forEach((group) => { group.open = true; })',
      "footer",
    ]);
  }
  if (phone && pagePath === "/collections/all")
    list.push([
      "filter drawer",
      clickFirstVisible('main button[command="show-modal"]'),
      "dialog[open]",
    ]);
  if (phone && pagePath === "/collections/all")
    list.push([
      "quick add sheet",
      clickFirstVisible("main a.pw-quick-add"),
      "dialog[open] fieldset",
    ]);
  if (!phone && pagePath === "/collections/all")
    list.push([
      "desktop menu panel",
      clickFirstVisible("header nav button[aria-expanded]"),
      "header li[data-open]",
    ]);
  // Adding to the cart also leaves a line for the cart views that follow.
  if (phone && productPath && pagePath === productPath)
    list.push([
      "cart drawer with a line",
      `[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Add to cart")?.click()`,
      "dialog[open]",
    ]);
  return list;
}

let failed = 0;
function report(label, failures, warnings) {
  failed += failures.length;
  const note = warnings.length
    ? ` (${warnings.length} warning${warnings.length > 1 ? "s" : ""})`
    : "";
  console.log(`${failures.length ? "✖" : "✔"} ${label}${note}`);
  for (const f of failures) console.log(`    FAIL ${f}`);
  for (const w of warnings) console.log(`    warn ${w}`);
}

console.log(`Accessibility check against ${BASE}\n`);

// Find a real product so the check survives catalogue changes.
const probe = await open("/collections/all", 1440);
const productPath = await probe.evaluate(
  () => document.querySelector("main a[href*='/products/']")?.getAttribute("href")?.split("?")[0],
);
await probe.close();
if (!productPath)
  report(
    "Find a product to test",
    ["no product link on /collections/all, so product pages can't be checked"],
    [],
  );

const product = (entries) => (productPath ? entries : []);
// There only where usage counting is set up (docs/usage.md).
const usagePages = (await fetch(`${BASE}/usage-statistics`)).ok
  ? [
      ["Usage statistics", "/usage-statistics", 1440],
      ["Usage statistics (mobile)", "/usage-statistics", 390],
    ]
  : [];
const pages = [
  ["Home", "/", 1440],
  ["Home (mobile)", "/", 390],
  ["Collection", "/collections/all", 1440],
  ["Collection (mobile)", "/collections/all", 390],
  ["Collections", "/collections", 1440],
  ["Collections (mobile)", "/collections", 390],
  ...product([
    ["Product", productPath, 1440],
    ["Product (mobile)", productPath, 390],
  ]),
  ["Search", "/search?q=bed", 1440],
  ["Cart", "/cart", 1440],
  ["About", "/pages/about", 1440],
  ["About (mobile)", "/pages/about", 390],
  ["Cart (mobile)", "/cart", 390],
  ["Not found", "/a11y-check-missing-page", 1440],
  ["Not found (mobile)", "/a11y-check-missing-page", 390],
  ["Dogs", "/collections/dogs", 1440],
  ["Dogs (mobile)", "/collections/dogs", 390],
  ["Dog beds", "/collections/dog-beds-comfort", 1440],
  ["Dog beds (mobile)", "/collections/dog-beds-comfort", 390],
  ["Privacy policy", "/policies/privacy-policy", 1440],
  ["Accessibility statement", "/pages/accessibility", 1440],
  ["Accessibility statement (mobile)", "/pages/accessibility", 390],
  ...usagePages,
];

for (const [label, path, width] of pages) {
  const page = await open(path, width);
  const violations = await axe(page);
  const structural = await structure(page);
  const targets = [
    ...(await page.evaluate(measureTargets)),
    ...(await page.evaluate(measureTextSizes, null, MIN_TEXT_PX)),
  ];
  const extraWarnings = [];
  for (const [name, opener, scope] of openables(path, width)) {
    const found = await measureOpened(page, opener, scope);
    if (found === null) extraWarnings.push(`couldn't open the ${name} to measure it`);
    else targets.push(...found.map((f) => `${name}: ${f}`));
  }
  const keys = await keyboardSweep(page);
  await page.close();
  const failing = violations.filter(
    (v) => v.wcag && (v.impact === "serious" || v.impact === "critical"),
  );
  const describe = (v) => `axe ${v.impact} ${v.id}: ${v.help} → ${v.targets.join(", ")}`;
  report(
    `${label} ${path}: ${keys.stops} tab stops`,
    [...failing.map(describe), ...structural, ...targets, ...keys.failures],
    [
      ...violations.filter((v) => !failing.includes(v)).map(describe),
      ...keys.warnings,
      ...extraWarnings,
    ],
  );
}
for (const path of ["/", "/collections/all", "/collections", "/cart", ...product([productPath])]) {
  report(`Reflow at 320px ${path}`, await reflowAt320(path), []);
}

// Every page the site links to, so each product and collection is measured, not just one of each.
const linked = new Set();
for (const start of ["/", "/collections", "/collections/all"]) {
  const page = await open(start, 1440);
  const hrefs = await page.$$eval("a[href]", (links) => links.map((a) => a.getAttribute("href")));
  await page.close();
  for (const href of hrefs)
    if (/^\/(collections|products|pages|policies)\//.test(href ?? ""))
      linked.add(href.split(/[?#]/)[0]);
}
for (const path of [...linked].sort()) {
  const failures = [];
  const warnings = [];
  for (const width of [390, 1440]) {
    const page = await open(path, width);
    const found = [
      ...(await page.evaluate(measureTargets)),
      ...(await page.evaluate(measureTextSizes, null, MIN_TEXT_PX)),
    ];
    // A gallery photo with no alt text in Shopify admin falls back to the product title
    // (routes/product.tsx). That's store data, so it warns rather than fails; write the alt text
    // in admin (the onboard-imported-products skill, step 5).
    if (width === 1440 && path.startsWith("/products/")) {
      const missing = await page.evaluate(() => {
        const title = document.querySelector("main h1")?.textContent?.trim();
        // No title (an error page): nothing to compare against.
        if (!title) return 0;
        return [...document.querySelectorAll('main [aria-roledescription="slide"] img')].filter(
          (img) => img.getAttribute("alt")?.trim() === title,
        ).length;
      });
      if (missing)
        warnings.push(
          `${missing} gallery photo(s) have no alt text in Shopify admin, so they fall back to the product title`,
        );
    }
    await page.close();
    failures.push(...found.map((f) => `${width}px: ${f}`));
  }
  report(`Targets and text size ${path} (390px, 1440px)`, failures, warnings);
}
const robustPaths = [
  "/",
  "/collections/all",
  "/collections/dogs",
  "/collections/dog-beds-comfort",
  ...product([productPath]),
  "/cart",
  "/search?q=bed",
  "/policies/privacy-policy",
  "/not-a-page",
];
for (const [fontSize, widths] of [
  [24, [390]],
  [32, [768, 1440]],
]) {
  const big = await largeTextBrowser(fontSize);
  for (const width of widths)
    for (const p of robustPaths)
      report(
        `Default font ${fontSize}px at ${width}px ${p}`,
        await sidewaysScroll(big, p, width, { fontSize }),
        [],
      );
  await big.close();
}
for (const width of [390, 1440])
  for (const p of robustPaths)
    report(
      `Text spacing (1.4.12) at ${width}px ${p}`,
      await sidewaysScroll(browser, p, width, { css: TEXT_SPACING }),
      [],
    );
// 200% zoom in a 1440px window lays the page out 720 CSS px wide (1.4.4, 1.4.10).
for (const p of robustPaths)
  report(`Zoom 200% (a 1440px window, 720px) ${p}`, await sidewaysScroll(browser, p, 720), []);
await browser.close();
for (const dir of profileDirs) fs.rmSync(dir, { recursive: true, force: true });

for (const known of KNOWN_NO_FOCUS_RING) {
  if (usedKnownSelectors.has(known.selector)) console.log(`\nKnown issue allowed: ${known.reason}`);
  else
    console.log(
      `\nwarn: KNOWN_NO_FOCUS_RING entry ${known.selector} matched nothing. If it's fixed, remove it from scripts/a11y-check.mjs`,
    );
}
console.log(
  failed
    ? `\n✖ ${failed} accessibility failure(s). Fix them before you push.`
    : "\n✔ Automated accessibility checks passed. Now do the manual keyboard and screen-reader checks in ENGINEERING.md §6.",
);
process.exit(failed ? 1 : 0);
