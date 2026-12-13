// Tests for lib/collection-page.ts: which image the collection page loads first, and when
// it says filters are active.
import assert from "node:assert/strict";
import test from "node:test";

import {
  hasActiveFilters,
  keepLanderListing,
  landerListingPath,
  landerShowsEveryProduct,
  productGridTakesPriority,
} from "../app/lib/collection-page.ts";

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

test("a lander shows every product only when asked, or when the URL is a listing", () => {
  const shows = (search: string) => landerShowsEveryProduct(new URLSearchParams(search));
  assert.equal(shows(""), false);
  assert.equal(shows("newsletter=subscribed"), false);
  assert.equal(shows("view=other"), false);
  assert.equal(shows("view=all"), true);
  assert.equal(shows("filter.v.availability=1"), true);
  assert.equal(shows("sort_by=price-ascending"), true);
  assert.equal(shows("after=abc"), true);
});

test("a lander's full listing is its own collection with ?view=all, which shows every product", () => {
  const path = landerListingPath("dogs");
  assert.equal(path, "/collections/dogs?view=all");
  assert.equal(landerShowsEveryProduct(new URL(path, "https://example.com").searchParams), true);
});

test("regression: picking the default sort on a lander's listing keeps the listing", () => {
  // Hydrogen drops sort_by for the default sort, which left an empty search: the short view.
  const next = keepLanderListing(new URLSearchParams(""));
  assert.equal(landerShowsEveryProduct(next), true);
  assert.equal(
    keepLanderListing(new URLSearchParams("view=all&sort_by=price-ascending")).toString(),
    "view=all&sort_by=price-ascending",
  );
});
