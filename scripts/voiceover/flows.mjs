// VoiceOver + WebKit flows over a local storefront (docs/accessibility.md §6.4). Playwright drives
// WebKit, Safari's engine, and answers requests the flows must not send; guidepup drives VoiceOver
// with real keystrokes. Every step records what VoiceOver said: the phrases guidepup captures for
// the key, plus VoiceOver's last phrase polled for a few seconds afterwards, which catches
// live-region speech that no key asked for.
//
// Safety:
// - Local URLs only, so it never runs against the live shop. macOS only.
// - It sends real keystrokes to the Mac, so run it on a CI runner (the "Screen reader (VoiceOver)"
//   workflow), never on a Mac someone is using.
// - Newsletter requests are answered here, so no sign-up reaches the server. Nothing goes near
//   checkout.
//
// Set-up (the workflow does this): copy scripts/voiceover/tools/package.json and package-lock.json
// to a folder outside the repo, then `npm ci`, `npx playwright install webkit` and
// `npx guidepup setup --ci` and `npx guidepup install voiceover` there.
// Run:
//   GUIDEPUP_DIR=<that folder> node scripts/voiceover/flows.mjs http://localhost:5173 <out-prefix>
// Writes <out-prefix>.json (every step and phrase) and <out-prefix>.md (a table per screen).
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { isLocalUrl, stop } from "../a11y-browser.mjs";

const [BASE = "http://localhost:5173", OUT = "voiceover-run"] = process.argv.slice(2);
if (!isLocalUrl(BASE)) stop("Local URLs only.");
if (process.platform !== "darwin") {
  stop("VoiceOver is macOS only. Run the Screen reader (VoiceOver) workflow instead.");
}
if (!process.env.GUIDEPUP_DIR) stop("Set GUIDEPUP_DIR to the folder the tools are installed in.");

const fromTools = createRequire(path.join(process.env.GUIDEPUP_DIR, "package.json"));
const { webkit } = fromTools("playwright");
const { voiceOver, voiceOverKeyCodeCommands } = fromTools("@guidepup/guidepup");
// Reads VoiceOver's last phrase straight from VoiceOver, so speech between keys is heard too.
const { lastSpokenPhrase } = fromTools(
  "@guidepup/guidepup/lib/macOS/VoiceOver/lastSpokenPhrase.js",
);
// Moves VoiceOver into the page's web area (Item Chooser › "web content") and starts interacting.
const { navigateVoiceOverToWebContent } = fromTools(
  "@guidepup/playwright/lib/navigateVoiceOverToWebContent.js",
);
const WEBKIT_APP_ID = "org.webkit.Playwright";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const steps = [];

/**
 * Starts polling VoiceOver's last phrase, from before the key is pressed, so a phrase spoken the
 * moment focus lands ("Add to cart, button") isn't mistaken for the starting point. Returns
 * `stop()`, which resolves to each new phrase once, in order.
 */
async function startListening() {
  const heard = [];
  let last = await lastSpokenPhrase().catch(() => "");
  let running = true;
  const polling = (async () => {
    while (running) {
      await sleep(150);
      const now = await lastSpokenPhrase().catch(() => last);
      if (now && now !== last) heard.push({ t: Date.now(), text: now });
      last = now;
    }
  })();
  return async () => {
    running = false;
    await polling;
    return heard;
  };
}

/**
 * Starts recording every change to the page's live regions (role=status, role=alert, aria-live),
 * with the time, so the report can line up what the page announced with what VoiceOver said.
 */
async function startLiveLog(page) {
  await page.evaluate(() => {
    window.__liveWrites = [];
    window.__liveObserver?.disconnect();
    const regions = '[role="status"], [role="alert"], [aria-live]';
    window.__liveObserver = new MutationObserver((mutations) => {
      const seen = new Set();
      for (const mutation of mutations) {
        const node =
          mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
        // A region whose text changed, and any region inserted whole (an error alert).
        const candidates = [node?.closest(regions)];
        for (const added of mutation.addedNodes)
          if (added.nodeType === 1)
            candidates.push(
              ...(added.matches(regions) ? [added] : []),
              ...added.querySelectorAll(regions),
            );
        for (const region of candidates) {
          if (!region || seen.has(region)) continue;
          seen.add(region);
          window.__liveWrites.push({
            t: Date.now(),
            text: region.textContent.replace(/\s+/g, " ").trim() || "(emptied)",
            where: region.closest("dialog")?.id || "page",
          });
        }
      }
    });
    window.__liveObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}

/** VoiceOver's usage hints ("You are currently on a button. To click…") say nothing about the page. */
const isHint = (phrase) => /^you are currently on /i.test(phrase);

/** What the page shows that a step should have changed: the open dialog, and live-region text. */
async function pageState(page) {
  return page.evaluate(() => {
    const dialog = document.querySelector("dialog[open]")?.id || "none";
    const live = [...document.querySelectorAll('[role="status"], [role="alert"]')]
      .map((el) => el.textContent.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 3);
    return `dialog: ${dialog}${live.length ? `; live: ${live.join(" / ")}` : ""}`;
  });
}

/** What has keyboard focus, as "role/tag: name". */
async function focusOf(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "body";
    const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50);
    return `${el.getAttribute("role") || el.tagName.toLowerCase()}: ${name}`;
  });
}

/**
 * Runs `act` (a key or command), then listens for `listenMs`, and records what VoiceOver said and
 * where focus is. `expected` is a description; `heard` is checked with `check(text)` on the
 * lower-cased phrases joined together.
 */
async function step(page, screen, key, expected, act, check, listenMs = 2500) {
  await voiceOver.clearSpokenPhraseLog();
  await startLiveLog(page).catch(() => {});
  const stopListening = await startListening();
  const started = Date.now();
  let error = "";
  try {
    await act();
  } catch (cause) {
    error = String(cause?.message ?? cause).split("\n")[0];
  }
  await sleep(listenMs);
  const later = await stopListening();
  const captured = await voiceOver.spokenPhraseLog().catch(() => []);
  const writes = await page.evaluate(() => window.__liveWrites ?? []).catch(() => []);
  // VoiceOver's phrases and the page's live-region writes, in time order, from the key.
  const timeline = [
    ...later.map((p) => ({ t: p.t, line: `VoiceOver: ${p.text}` })),
    ...writes.map((w) => ({ t: w.t, line: `page (${w.where}): ${w.text}` })),
  ]
    .sort((a, b) => a.t - b.t)
    .map((entry) => `+${((entry.t - started) / 1000).toFixed(1)}s ${entry.line}`);
  const phrases = [];
  for (const phrase of [...captured, ...later.map((p) => p.text)]) {
    const tidy = String(phrase).replace(/\s+/g, " ").trim();
    if (tidy && !phrases.includes(tidy)) phrases.push(tidy);
  }
  const text = phrases
    .filter((phrase) => !isHint(phrase))
    .join(" | ")
    .toLowerCase();
  const focus = await focusOf(page).catch(() => "unknown");
  const state = await pageState(page).catch(() => "unknown");
  const pass = !error && check(text);
  steps.push({ screen, key, expected, phrases, focus, state, timeline, pass, error });
  console.log(`${pass ? "✔" : "✖"} [${screen}] ${key}: ${expected}`);
  console.log(`    heard: ${phrases.join(" | ") || "(nothing)"}`);
  console.log(`    focus: ${focus}; ${state}${error ? `\n    error: ${error}` : ""}`);
  if (timeline.length) console.log(`    timeline:\n      ${timeline.join("\n      ")}`);
  return text;
}

const has =
  (...words) =>
  (text) =>
    words.every((word) => text.includes(word.toLowerCase()));

/** Opens `pathname` and moves VoiceOver into the page, ready for keys. */
async function openPage(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: "load", timeout: 90_000 });
  await sleep(1200);
  // Shopify's cookie banner is third-party; take it away so it doesn't sit over the page.
  await page.evaluate(() => document.getElementById("shopify-pc__banner")?.remove());
  await navigateVoiceOverToWebContent({
    voiceOver,
    page,
    applicationId: WEBKIT_APP_ID,
    capture: "initial",
  });
}

/** Moves keyboard focus to `selector` (VoiceOver's cursor follows it) and returns what was said. */
async function focusOn(page, screen, selector, expected, check) {
  return step(page, screen, "Focus", expected, () => page.focus(selector), check);
}

async function productAndCart(context) {
  const page = await context.newPage();
  await page.goto(`${BASE}/collections/all`, { waitUntil: "load", timeout: 90_000 });
  const productPath = await page.$eval(
    "main a[href*='/products/']",
    (a) => a.getAttribute("href").split("?")[0],
  );
  const title = await (async () => {
    await openPage(page, productPath);
    return (await page.textContent("main h1")).trim();
  })();
  const screen = "Product page and cart";
  const titleStart = title.slice(0, 24).toLowerCase();

  await step(
    page,
    screen,
    "VO+Cmd+H",
    `the first heading is the product name, level 1 ("${title.slice(0, 40)}…")`,
    () => voiceOver.perform(voiceOverKeyCodeCommands.findNextHeading),
    (text) => text.includes(titleStart) && text.includes("heading"),
  );
  await focusOn(
    page,
    screen,
    "#product-add-to-cart",
    'Add to cart is read as a button: "Add to cart, button"',
    has("add to cart", "button"),
  );
  await step(
    page,
    screen,
    "VO+Space",
    'the cart dialog opens and "<product> added to your cart." is spoken',
    () => voiceOver.act(),
    (text) => text.includes("cart") && text.includes("added to your cart"),
    8000,
  );
  await focusOn(
    page,
    screen,
    'dialog[open] button[aria-label^="Increase quantity"]',
    "the Increase button names its line",
    has("increase quantity"),
  );
  await step(
    page,
    screen,
    "VO+Space",
    'the new quantity is spoken: "…, quantity 2. Estimated total …"',
    () => voiceOver.act(),
    has("quantity 2"),
    8000,
  );
  await focusOn(
    page,
    screen,
    'dialog[open] button[aria-label^="Remove"]',
    "the Remove button names its line",
    has("remove"),
  );
  await step(
    page,
    screen,
    "VO+Space",
    'the removal is spoken: "… removed. Your cart is empty."',
    () => voiceOver.act(),
    has("removed"),
    8000,
  );
  await step(
    page,
    screen,
    "Escape",
    "the dialog closes and focus is back on Add to cart",
    () => voiceOver.press("Escape"),
    has("add to cart"),
  );
  // If Escape didn't close the cart under VoiceOver, send it from the browser instead, to tell
  // the page not handling Escape apart from VoiceOver not passing it on.
  if (await page.evaluate(() => document.querySelector("dialog[open]") !== null)) {
    await step(
      page,
      screen,
      "Escape (from the browser)",
      "diagnostic: the same Escape sent by Playwright closes the cart",
      () => page.keyboard.press("Escape"),
      has("add to cart"),
    );
  }
  await page.close();
}

async function menuAndSearch(context) {
  const page = await context.newPage();
  // Below 1280px the header has the Menu button.
  await page.setViewportSize({ width: 1024, height: 800 });
  await openPage(page, "/");
  const screen = "Menu and search (1024px)";
  await focusOn(
    page,
    screen,
    "[data-testid=nav-trigger]",
    "Menu is read as a collapsed button",
    has("menu", "button"),
  );
  await step(
    page,
    screen,
    "VO+Space",
    "the Menu dialog opens with focus inside it",
    () => voiceOver.act(),
    (text) => text.includes("menu") && (text.includes("dialog") || text.includes("close")),
    3000,
  );
  await step(
    page,
    screen,
    "Escape",
    "the dialog closes and focus is back on Menu",
    () => voiceOver.press("Escape"),
    has("menu"),
  );
  await focusOn(
    page,
    screen,
    'header a[aria-label="Search"]',
    'Search is read as a link: "Search, link"',
    has("search"),
  );
  await step(
    page,
    screen,
    "VO+Space",
    "the search dialog opens with focus in the search field",
    () => voiceOver.act(),
    has("search"),
    3000,
  );
  await step(
    page,
    screen,
    "type bed",
    'the number of suggestions is announced ("N suggestions for "bed"")',
    () => voiceOver.type("bed"),
    has("suggestion"),
    5000,
  );
  await step(
    page,
    screen,
    "Escape",
    "the dialog closes and focus is back on Search",
    () => voiceOver.press("Escape"),
    has("search"),
  );
  await page.close();
}

/**
 * Diagnostic: which ways of updating a polite live region inside an open modal dialog does
 * VoiceOver with WebKit speak? The cart's messages (lib/live-announcer.ts: an empty span appended,
 * then textContent replaced) were written on time but not spoken, while React's text updates in the
 * search dialog were. Five regions go into the open Menu dialog; each is updated a different way.
 */
async function liveRegionVariants(context) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1024, height: 800 });
  await openPage(page, "/");
  const screen = "Live region variants (diagnostic)";
  await page.focus("[data-testid=nav-trigger]");
  await sleep(800);
  await step(
    page,
    screen,
    "VO+Space",
    "the Menu dialog opens (the test regions go inside it)",
    () => voiceOver.act(),
    has("menu"),
  );
  await page.evaluate(() => {
    const dialog = document.querySelector("dialog[open]");
    for (const id of ["a", "b", "c", "d", "e"]) {
      const region = document.createElement("div");
      region.id = `lr-${id}`;
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      region.setAttribute("aria-atomic", "true");
      region.className = "sr-only";
      // c is updated through an existing text node, as React does.
      if (id === "c") region.append(document.createTextNode(""));
      dialog.append(region);
    }
  });
  await sleep(2000);
  const variants = [
    [
      "A: as lib/live-announcer.ts (empty span, then textContent)",
      "Alpha",
      async () => {
        await page.evaluate(() =>
          document.getElementById("lr-a").append(document.createElement("span")),
        );
        await sleep(250);
        await page.evaluate(() => {
          document.getElementById("lr-a").textContent = "Alpha announcement, primed then replaced.";
        });
      },
    ],
    [
      "B: textContent only",
      "Bravo",
      () =>
        page.evaluate(() => {
          document.getElementById("lr-b").textContent = "Bravo announcement, text content only.";
        }),
    ],
    [
      "C: an existing text node's data (React's way)",
      "Charlie",
      () =>
        page.evaluate(() => {
          document.getElementById("lr-c").firstChild.data = "Charlie announcement, text node data.";
        }),
    ],
    [
      "D: replaceChildren with a new text node",
      "Delta",
      () =>
        page.evaluate(() =>
          document
            .getElementById("lr-d")
            .replaceChildren(document.createTextNode("Delta announcement, replaced children.")),
        ),
    ],
    [
      "E: a new span appended",
      "Echo",
      () =>
        page.evaluate(() => {
          const span = document.createElement("span");
          span.textContent = "Echo announcement, appended span.";
          document.getElementById("lr-e").append(span);
        }),
    ],
  ];
  for (const [name, word, act] of variants)
    await step(
      page,
      screen,
      name,
      `VoiceOver speaks "${word} announcement…"`,
      act,
      has(word),
      4000,
    );
  await page.close();
}

async function newsletter(context) {
  const page = await context.newPage();
  // Answer every sign-up here, so nothing reaches the server.
  await page.route("**/api/newsletter**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, message: "Thanks for signing up." }),
    }),
  );
  await openPage(page, "/");
  const screen = "Newsletter";
  await focusOn(
    page,
    screen,
    "footer input[type=email]",
    "the email field is read with its label",
    has("email"),
  );
  await step(
    page,
    screen,
    "Enter (empty)",
    'the error is spoken: "Please enter your email address."',
    () => voiceOver.press("Enter"),
    has("enter your email address"),
    3000,
  );
  await step(
    page,
    screen,
    "type, Enter",
    'the answer is spoken: "Thanks for signing up."',
    async () => {
      await voiceOver.type("someone@example.com");
      await voiceOver.press("Enter");
    },
    has("thanks for signing up"),
    5000,
  );
  await page.close();
}

const browser = await webkit.launch({ headless: false });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await voiceOver.start({ capture: "initial" });
try {
  for (const flow of [productAndCart, menuAndSearch, newsletter, liveRegionVariants]) {
    try {
      await flow(context);
    } catch (cause) {
      const error = String(cause?.message ?? cause).split("\n")[0];
      steps.push({
        screen: flow.name,
        key: "-",
        expected: "the flow runs",
        phrases: [],
        focus: "",
        pass: false,
        error,
      });
      console.log(`✖ [${flow.name}] stopped: ${error}`);
    }
  }
} finally {
  await voiceOver.stop().catch(() => {});
  await browser.close();
}

fs.writeFileSync(`${OUT}.json`, JSON.stringify({ base: BASE, steps }, null, 2));
const cell = (value) => String(value).replace(/\|/g, "\\|").replace(/\n/g, " ");
const lines = [
  "# VoiceOver run",
  "",
  `WebKit (Playwright) with VoiceOver on macOS, against ${BASE}.`,
  "",
];
for (const screen of [...new Set(steps.map((s) => s.screen))]) {
  lines.push(
    `## ${screen}`,
    "",
    "| Key | Expected | Heard | Focus and page | Result |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const s of steps.filter((x) => x.screen === screen))
    lines.push(
      `| ${cell(s.key)} | ${cell(s.expected)} | ${cell(s.phrases.join(" / ") || "(nothing)")}${s.error ? ` (error: ${cell(s.error)})` : ""} | ${cell(s.focus)}; ${cell(s.state ?? "")} | ${s.pass ? "pass" : "FAIL"} |`,
    );
  lines.push("");
}
const failed = steps.filter((s) => !s.pass).length;
lines.push(
  failed ? `**${failed} of ${steps.length} checks failed.**` : `All ${steps.length} checks passed.`,
);
fs.writeFileSync(`${OUT}.md`, lines.join("\n") + "\n");
console.log(
  failed
    ? `\n✖ ${failed} of ${steps.length} checks failed.`
    : `\n✔ All ${steps.length} checks passed.`,
);
process.exit(failed ? 1 : 0);
