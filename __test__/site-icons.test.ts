// Tests for the shop's icons (lib/site-icons.ts, public/site.webmanifest): every address a page or
// the manifest names is a real file of the size it claims.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { SITE_ICON_LINKS, THEME_COLOUR } from "../app/lib/site-icons.ts";

const PUBLIC = new URL("../public/", import.meta.url);

type Manifest = {
  name: string;
  start_url: string;
  theme_color: string;
  background_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};
const manifest = JSON.parse(readFileSync(new URL("site.webmanifest", PUBLIC), "utf8")) as Manifest;

/** The file in `public/` that a site address leads to. */
const publicFile = (address: string) =>
  new URL(new URL(address, "https://shop.example").pathname.slice(1), PUBLIC);

/** A PNG's size, from its header. */
function pngSize(address: string): string {
  const file = readFileSync(publicFile(address));
  assert.equal(file.toString("latin1", 1, 4), "PNG", `${address} is a PNG`);
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

/** The sizes inside an .ico, from its directory. */
function icoSizes(address: string): string[] {
  const file = readFileSync(publicFile(address));
  return Array.from({ length: file.readUInt16LE(4) }, (_, index) => {
    const entry = 6 + index * 16;
    return `${file.readUInt8(entry)}x${file.readUInt8(entry + 1)}`;
  });
}

test("every icon address is a file in public/", () => {
  const addresses = [...SITE_ICON_LINKS, ...manifest.icons.map(({ src }) => ({ href: src }))];
  for (const { href } of addresses) assert.ok(existsSync(publicFile(href)), `${href} is there`);
});

test("each icon is the size its link says", () => {
  for (const { href, sizes } of SITE_ICON_LINKS) {
    if (!sizes) continue;
    if (href.endsWith(".ico")) assert.ok(icoSizes(href).includes(sizes), `${href} has ${sizes}`);
    else assert.equal(pngSize(href), sizes);
  }
  for (const { src, sizes } of manifest.icons) assert.equal(pngSize(src), sizes);
});

test("the manifest opens the homepage under the shop's name, in the icon's colours", () => {
  assert.equal(manifest.name, "Skye & Yogi");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.theme_color, THEME_COLOUR);
  assert.equal(manifest.background_color, THEME_COLOUR);
  assert.ok(manifest.icons.some(({ purpose }) => purpose === "maskable"));
  const svgLink = SITE_ICON_LINKS.find(({ type }) => type === "image/svg+xml");
  assert.ok(svgLink);
  const svg = readFileSync(publicFile(svgLink.href), "utf8");
  assert.ok(svg.includes(THEME_COLOUR), "the icon is drawn on the theme colour");
});
