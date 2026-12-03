import assert from "node:assert/strict";
import test from "node:test";

import { fixedWidthImage, imageAtWidth, imageSrcSet } from "../app/lib/image.ts";

const CDN = "https://cdn.shopify.com/s/files/1/0001/files/bed.jpg";

test("imageAtWidth adds the width to a URL with or without a query string", () => {
  assert.equal(imageAtWidth(CDN, 400), `${CDN}?width=400`);
  assert.equal(imageAtWidth(`${CDN}?v=17`, 400), `${CDN}?v=17&width=400`);
});

test("an aspect crops to the box's shape, as object-cover shows it", () => {
  assert.equal(imageAtWidth(CDN, 360, 4 / 5), `${CDN}?width=360&height=450&crop=center`);
  assert.equal(imageAtWidth(CDN, 1024, 16 / 9), `${CDN}?width=1024&height=576&crop=center`);
  assert.equal(
    imageSrcSet(`${CDN}?v=17`, [360, 720], 1),
    `${CDN}?v=17&width=360&height=360&crop=center 360w, ${CDN}?v=17&width=720&height=720&crop=center 720w`,
  );
});

test("fixedWidthImage asks for the drawn size and twice it, never the original", () => {
  assert.deepEqual(fixedWidthImage(`${CDN}?v=17`, 80, 1), {
    src: `${CDN}?v=17&width=80&height=80&crop=center`,
    srcSet: `${CDN}?v=17&width=80&height=80&crop=center 1x, ${CDN}?v=17&width=160&height=160&crop=center 2x`,
  });
  assert.deepEqual(fixedWidthImage(CDN, 48), {
    src: `${CDN}?width=48`,
    srcSet: `${CDN}?width=48 1x, ${CDN}?width=96 2x`,
  });
});
