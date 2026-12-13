// Tests for lib/collection-page.ts: which image the collection page loads first, and when
// it says filters are active.
import assert from "node:assert/strict";
import test from "node:test";

import { hasActiveFilters, productGridTakesPriority } from "../app/lib/collection-page.ts";

test("on a lander the first product card takes priority only when the first tile has no photo", () => {
  assert.equal(
    productGridTakesPriority({
      isLander: true,
      firstTileHasImage: true,
      collectionHasImage: false,
    }),
    false,
  );
  assert.equal(
    productGridTakesPriority({
      isLander: true,
      firstTileHasImage: false,
      collectionHasImage: false,
    }),
    true,
  );
});

test("regression: a lander's own collection photo isn't shown, so it never blocks the card", () => {
  // Dogs with an image in admin and an empty first tile used to give the page no
  // high-priority image at all.
  assert.equal(
    productGridTakesPriority({
      isLander: true,
      firstTileHasImage: false,
      collectionHasImage: true,
    }),
    true,
  );
});

test("on any other collection page the card takes priority only when the collection has no photo", () => {
  assert.equal(
    productGridTakesPriority({
      isLander: false,
      firstTileHasImage: false,
      collectionHasImage: true,
    }),
    false,
  );
  assert.equal(
    productGridTakesPriority({
      isLander: false,
      firstTileHasImage: false,
      collectionHasImage: false,
    }),
    true,
  );
});

test("filters in the URL count as active; sorting and paging don't", () => {
  assert.equal(hasActiveFilters(""), false);
  assert.equal(hasActiveFilters("sort=price-asc&after=abc"), false);
  assert.equal(hasActiveFilters("filter.v.availability=1"), true);
  assert.equal(hasActiveFilters("filter.v.price.gte=10"), true);
  assert.equal(hasActiveFilters("filter.p.tag=dogs-beds"), true);
});
