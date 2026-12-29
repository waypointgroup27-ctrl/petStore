// `npm run flows`: the paths a shopper takes that cross several parts of the shop, in a real
// browser against a running app. Start it first (`npm run dev`), then run this in a second terminal.
//
// - Filter, then Load more: the next pages keep the filter, and every match arrives once.
// - Checkout hand-off: a product goes in the cart, and the drawer, the cart page and `/checkout` all
//   lead to Shopify's checkout for that cart. It reads where they lead and never goes there, so it
//   can't place an order.
// - Account page: it opens and says something useful, signed out. Signing in needs HTTPS and a real
//   customer, so `__test__/customer-account.test.ts` covers that instead.
// - Content-Security-Policy: pages send one that only runs scripts carrying this response's nonce,
//   and that lets the newsletter form reach Postbox.
//
//   A11Y_BASE_URL  storefront to test, local URLs only (default http://localhost:5173)
//   CHROME_PATH    Chrome, Chromium or Edge binary (auto-detected if unset)
import assert from "node:assert/strict";

import puppeteer from "puppeteer-core";

import { NEWSLETTER_ENDPOINT } from "../app/lib/newsletter.ts";
import { BASE, isLocalUrl, launchOptions, requireRunningApp, stop } from "./a11y-browser.mjs";

/** Searches to try, widest first: the flow needs one with two pages left after a filter. */
const SEARCHES = ["dog", "cat", "bed"];
const WAIT = { timeout: 20_000 };

// These flows add to a cart, so they run against a local app only.
if (!isLocalUrl(BASE)) {
  stop(
    `${BASE} isn't a local URL. These flows change a cart, so they only run against npm run dev.`,
  );
}
await requireRunningApp();
const browser = await puppeteer.launch(launchOptions());

/** A page in a new session, with an empty cart. */
async function open(path) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const response = await page.goto(BASE + path, { waitUntil: "networkidle0", timeout: 90_000 });
  return { page, response };
}

/** The handles of the products in the grid, in order. */
const productHandles = (page) =>
  page.$$eval("#product-grid a.card-link", (links) =>
    links.map((link) => decodeURIComponent(link.pathname.replace("/products/", ""))),
  );

const loadMoreLink = (page) =>
  page.evaluateHandle(
    () =>
      [...document.querySelectorAll("main a")].find((a) => a.textContent === "Load more") ?? null,
  );

async function filterThenLoadMore() {
  for (const term of SEARCHES) {
    const { page } = await open(`/search?q=${term}`);
    const inStock = await page.$('input[name="filter.v.availability"][value="1"]');
    assert.ok(inStock, "the search page has an In stock filter");
    // How many products the filter says it will leave.
    const expected = await inStock.evaluate((input) =>
      Number.parseInt(document.getElementById(input.getAttribute("aria-describedby")).textContent),
    );
    await inStock.evaluate((input) => input.click());
    await page.waitForFunction(() => location.search.includes("filter.v.availability=1"), WAIT);
    await page.waitForNetworkIdle(WAIT);

    const requests = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/products/")) requests.push(url.searchParams);
    });
    let handles = await productHandles(page);
    let link = await loadMoreLink(page);
    if (!link.asElement()) {
      await page.close();
      continue;
    }
    while (link.asElement()) {
      const before = handles.length;
      await link.click();
      await page.waitForFunction(
        (count) => document.querySelectorAll("#product-grid a.card-link").length > count,
        WAIT,
        before,
      );
      handles = await productHandles(page);
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("href"));
      assert.equal(
        decodeURIComponent(focused ?? ""),
        `/products/${handles[before]}`,
        "focus is on the first new product",
      );
      link = await loadMoreLink(page);
    }
    assert.ok(
      requests.every(
        (params) => params.get("filter.v.availability") === "1" && params.get("after"),
      ),
      "every page asked for keeps the filter",
    );
    assert.equal(new Set(handles).size, handles.length, "no product is listed twice");
    assert.equal(handles.length, expected, "every match is listed");
    assert.equal(await page.$('[data-testid="product-card"] .badge-soldout'), null, "all in stock");
    await page.close();
    return `“${term}”, in stock: ${handles.length} products in ${requests.length + 1} pages`;
  }
  throw new Error(`No search has a second page after a filter. Tried: ${SEARCHES.join(", ")}`);
}

/** A link to Shopify's checkout for one cart, on the shop's own checkout domain. */
function assertCheckout(href, label) {
  const url = new URL(href ?? "about:blank", BASE);
  assert.equal(url.protocol, "https:", `${label} is on https: ${url.origin}`);
  assert.notEqual(url.host, new URL(BASE).host, `${label} leaves this site`);
  assert.match(url.pathname, /^\/(?:cart\/c|checkouts)\//, `${label} is a cart's checkout`);
  return url.host;
}

async function checkoutHandOff() {
  const { page } = await open("/collections/all");
  const paths = await page.$$eval('[data-testid="product-card"]', (cards) =>
    cards
      .filter((card) => !card.querySelector(".badge-soldout"))
      .map((card) => card.querySelector("a.card-link").getAttribute("href")),
  );
  assert.ok(paths.length > 0, "a product is in stock");
  await page.goto(BASE + paths[0], { waitUntil: "networkidle0", timeout: 90_000 });
  const add = await page.evaluateHandle(() =>
    [...document.querySelectorAll("main form button[type=submit]")].find((button) =>
      /add to cart/i.test(button.textContent),
    ),
  );
  assert.ok(add.asElement(), `${paths[0]} has an Add to cart button`);
  await add.click();

  const inDrawer = '#cart-drawer[open] a[href*="://"].button-primary';
  await page.waitForSelector(inDrawer, WAIT);
  await page.waitForNetworkIdle(WAIT);
  const host = assertCheckout(await page.$eval(inDrawer, (a) => a.href), "the drawer's button");

  await page.goto(`${BASE}/cart`, { waitUntil: "networkidle0", timeout: 90_000 });
  const onPage = await page.$eval('main a[href*="://"].button-primary', (a) => a.href);
  assert.equal(assertCheckout(onPage, "the cart page's button"), host);

  // Asked for here, not in the browser, so the redirect isn't followed.
  const cookies = await page.browserContext().cookies();
  const response = await fetch(`${BASE}/checkout`, {
    redirect: "manual",
    headers: { cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; ") },
  });
  assert.ok([302, 303, 307].includes(response.status), `/checkout redirects: ${response.status}`);
  assert.equal(assertCheckout(response.headers.get("location"), "/checkout"), host);
  await page.close();
  return `${paths[0]} → https://${host}`;
}

async function accountSignedOut() {
  const { page, response } = await open("/account");
  assert.equal(response.status(), 200);
  const main = await page.$eval("main", (element) => element.innerText.trim());
  assert.ok(main.length > 20, "the page isn't empty");
  assert.doesNotMatch(main, /undefined|\[object/, "nothing is printed raw");
  await page.close();
  return "opens signed out";
}

async function contentSecurityPolicy() {
  // The homepage twice: the same page must get a new nonce each time it's sent.
  const nonces = new Set();
  for (const path of ["/", "/", "/collections/all", "/cart"]) {
    const response = await fetch(BASE + path);
    const policy = response.headers.get("content-security-policy") ?? "";
    const scripts =
      /script-src ([^;]*)/.exec(policy)?.[1] ?? /default-src ([^;]*)/.exec(policy)?.[1];
    const connect = (/connect-src ([^;]*)/.exec(policy)?.[1] ?? "").split(" ");
    const nonce = /'nonce-([^']+)'/.exec(scripts ?? "")?.[1];
    assert.ok(nonce, `${path} allows scripts by nonce`);
    assert.ok(!nonces.has(nonce), `${path} has a nonce of its own`);
    nonces.add(nonce);
    assert.ok(
      connect.includes(NEWSLETTER_ENDPOINT),
      `${path} lets the newsletter form reach Postbox`,
    );
    assert.ok(
      !connect.includes("*") && !connect.includes("https:"),
      `${path} doesn't let pages send data anywhere`,
    );
    assert.doesNotMatch(scripts, /'unsafe-inline'/, `${path} allows no other inline script`);
    const html = await response.text();
    const inline = [...html.matchAll(/<script\b([^>]*)>/g)].map(([, attributes]) => attributes);
    // Structured data isn't run, so it needs no nonce.
    const runnable = inline.filter((attributes) => !/application\/(?:ld\+)?json/.test(attributes));
    assert.ok(runnable.length > 0, `${path} has scripts`);
    for (const attributes of runnable) {
      assert.ok(attributes.includes(`nonce="${nonce}"`), `${path}: <script${attributes}> has it`);
    }
  }
  return "a new nonce on every script";
}

let failures = 0;
for (const [name, flow] of [
  ["Filter, then Load more", filterThenLoadMore],
  ["Checkout hand-off", checkoutHandOff],
  ["Account page", accountSignedOut],
  ["Content-Security-Policy", contentSecurityPolicy],
]) {
  try {
    console.log(`✔ ${name}: ${await flow()}`);
  } catch (error) {
    failures++;
    console.error(`✖ ${name}: ${error.message}`);
  }
}
await browser.close();
if (failures > 0) stop(`${failures} shop flow(s) failed.`);
console.log("\n✔ Shop flows passed.");
