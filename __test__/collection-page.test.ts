// Tests for lib/collection-page.ts: the page heading, the category links, and when it says
// filters are active.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { CollectionFamily } from "../app/lib/collection-family.ts";

// Resolve the `~/*` alias, as in root-layout.test.ts.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic import: static imports are linked before this module body registers the hook.
const { categoryLinks, hasActiveFilters, landerHeading } =
  await import("../app/lib/collection-page.ts");

type Img = { url: string };

const family: CollectionFamily<Img> = {
  parentHandle: "dogs",
  parent: { handle: "dogs", title: "Dogs", productCount: 25, image: { url: "dogs.jpg" } },
  isParent: true,
  members: [
    { handle: "dog-walk", title: "Walking", description: "", productCount: 7, image: null },
    { handle: "dog-toys", title: "Toys", description: "", productCount: 0, image: null },
    { handle: "dog-beds", title: "Beds", description: "", productCount: 9, image: null },
  ],
};

test("the heading asks about the pet on Dogs and Cats only", () => {
  assert.equal(landerHeading("dogs", "Dogs"), "What does your dog need?");
  assert.equal(landerHeading("cats", "Cats"), "What does your cat need?");
  assert.equal(landerHeading("home-living", "Home & Living"), "Home & Living");
  // A plural title on another parent isn't mistaken for a pet.
  assert.equal(landerHeading("accessories", "Accessories"), "Accessories");
});

test("category links start with the parent, then its stocked sub-collections in menu order", () => {
  const links = categoryLinks(family, "dogs");
  assert.deepEqual(
    links.map((link) => [link.to, link.title, link.productCount, link.current]),
    [
      ["/collections/dogs", "All dogs", 25, true],
      ["/collections/dog-walk", "Walking", 7, false],
      ["/collections/dog-beds", "Beds", 9, false],
    ],
  );
});

test("without its own photo, All dogs borrows the first stocked category's photo", () => {
  const withoutPhoto: CollectionFamily<Img> = {
    ...family,
    parent: { ...family.parent, image: null },
    members: family.members.map((member, index) =>
      index === 2 ? { ...member, image: { url: "beds.jpg" } } : member,
    ),
  };
  assert.deepEqual(categoryLinks(withoutPhoto, "dogs")[0]?.image, { url: "beds.jpg" });
});

test("an empty sub-collection keeps its own link while it's the page being shown", () => {
  const links = categoryLinks({ ...family, isParent: false }, "dog-toys");
  assert.deepEqual(
    links.map((link) => [link.title, link.current]),
    [
      ["All dogs", false],
      ["Walking", false],
      ["Toys", true],
      ["Beds", false],
    ],
  );
});

test("filters in the URL count as active; sorting and paging don't", () => {
  assert.equal(hasActiveFilters(""), false);
  assert.equal(hasActiveFilters("sort=price-asc&after=abc"), false);
  assert.equal(hasActiveFilters("filter.v.availability=1"), true);
  assert.equal(hasActiveFilters("filter.v.price.gte=10"), true);
  assert.equal(hasActiveFilters("filter.p.tag=dogs-beds"), true);
});
