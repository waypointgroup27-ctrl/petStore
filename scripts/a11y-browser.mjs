// Shared set-up for the browser scripts (`a11y-check.mjs`, `a11y-keyboard.mjs`, `shop-flows.mjs`): which
// storefront to test, finding Chrome, and stopping with a clear message.
//
//   A11Y_BASE_URL  storefront to test, local URLs only (default http://localhost:5173)
//   CHROME_PATH    Chrome, Chromium or Edge binary (auto-detected if unset)
import fs from "node:fs";

/** The storefront under test, without a trailing slash. */
export const BASE = (process.env.A11Y_BASE_URL ?? "http://localhost:5173").replace(/\/$/, "");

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
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ],
};

/**
 * Whether `url` is a local dev server (http on localhost or 127.0.0.1). The scripts that add to a
 * cart or press keys run only there, so they never touch the live shop.
 */
export function isLocalUrl(url) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);
}

/** Prints the message and exits with a failure. */
export function stop(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

/** The browser binary: `CHROME_PATH`, else the first one installed in a usual place. */
export function findChrome() {
  const found =
    process.env.CHROME_PATH ??
    (CHROME_CANDIDATES[process.platform] ?? []).find((p) => fs.existsSync(p));
  if (!found) stop("No Chrome, Chromium or Edge found. Set CHROME_PATH to the browser binary.");
  return found;
}

/** Stops with instructions unless something answers at `BASE`. */
export async function requireRunningApp() {
  try {
    await fetch(BASE, { signal: AbortSignal.timeout(30_000) });
  } catch {
    stop(
      `Nothing is answering at ${BASE}. Start the app with \`npm run dev\` first, or set A11Y_BASE_URL.`,
    );
  }
}

/** Launch options. CI runners (Ubuntu 24.04) block Chrome's sandbox; it's only needed for untrusted sites. */
export function launchOptions(extra = {}) {
  return {
    executablePath: findChrome(),
    headless: true,
    args: process.env.CI ? ["--no-sandbox"] : [],
    ...extra,
  };
}
