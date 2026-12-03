import assert from "node:assert/strict";
import test from "node:test";

import { fixedWidthImage, imageAtWidth, imageSrcSet, largestWidth } from "../app/lib/image.ts";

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

// Measured on cdn.shopify.com: an 800 × 800 upload asked for width=960&height=1200&crop=center
// comes back 800 × 800, uncropped; asked for width=720&height=900&crop=center, 720 × 720.
test("never asks for more than the upload has, so the CDN keeps the crop", () => {
  const square = { width: 800, height: 800 };
  // At 4:5 the tallest crop of a square is its full height: 640 wide.
  assert.equal(largestWidth(square, 4 / 5), 640);
  assert.equal(imageAtWidth(CDN, 960, 4 / 5, square), `${CDN}?width=640&height=800&crop=center`);
  assert.equal(
    imageSrcSet(CDN, [360, 540, 720, 960], 4 / 5, square),
    `${CDN}?width=360&height=450&crop=center 360w, ${CDN}?width=540&height=675&crop=center 540w, ${CDN}?width=640&height=800&crop=center 640w`,
  );
  // A landscape upload is limited by its height; the rounded crop height never exceeds it.
  const landscape = { width: 1639, height: 1173 };
  assert.equal(largestWidth(landscape, 4 / 5), 938);
  assert.equal(
    imageAtWidth(CDN, 1200, 4 / 5, landscape),
    `${CDN}?width=938&height=1173&crop=center`,
  );
  assert.equal(largestWidth(landscape, 16 / 9), 1639);
  // Rounding up here would ask for height=1178: one pixel over, and the CDN drops the crop.
  assert.equal(
    imageAtWidth(CDN, 2000, 4 / 5, { width: 1600, height: 1177 }),
    `${CDN}?width=941&height=1176&crop=center`,
  );
  // Without a crop, only the width limits.
  assert.equal(
    imageSrcSet(CDN, [480, 720, 960, 1200], undefined, square),
    `${CDN}?width=480 480w, ${CDN}?width=720 720w, ${CDN}?width=800 800w`,
  );
});

test("the largest crop never asks for more height or width than the upload has", () => {
  for (const aspect of [4 / 5, 1, 16 / 9, 3 / 4, 2.21]) {
    for (let height = 100; height <= 3000; height += 7) {
      for (const width of [height - 333, height, height + 451]) {
        if (width <= 0) continue;
        const largest = largestWidth({ width, height }, aspect);
        assert.ok(largest <= width, `width ${largest} > ${width}`);
        assert.ok(Math.round(largest / aspect) <= height, `${width}x${height} at ${aspect}`);
      }
    }
  }
});

test("an unknown upload size leaves the widths as asked", () => {
  for (const source of [undefined, {}, { width: null, height: null }, { width: 0, height: -1 }]) {
    assert.equal(largestWidth(source, 4 / 5), Infinity);
    assert.equal(
      imageSrcSet(CDN, [360, 720], 4 / 5, source),
      `${CDN}?width=360&height=450&crop=center 360w, ${CDN}?width=720&height=900&crop=center 720w`,
    );
  }
  // Only the known side limits.
  assert.equal(largestWidth({ width: 500 }, 4 / 5), 500);
  assert.equal(largestWidth({ height: 500 }, 4 / 5), 400);
});
