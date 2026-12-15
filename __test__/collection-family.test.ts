import assert from "node:assert/strict";
import test from "node:test";

import { findCollectionFamily, stockedMembers } from "../app/lib/collection-family.ts";

type Img = { url: string };

const own: Img = { url: "own.jpg" };
const productPhoto: Img = { url: "product.jpg" };

const menu = [
  { title: "Shop all", resource: { handle: "all" }, items: [] },
  {
    title: "Dogs",
    resource: { handle: "dogs", productCount: 25, image: own },
    items: [
      {
        title: "Beds & Comfort",
        resource: {
          handle: "dog-beds",
          description: "Beds and blankets.",
          image: own,
          products: { nodes: [] },
          productCount: 4,
        },
      },
      {
        title: "Grooming & Care",
        resource: {
          handle: "dog-grooming",
          image: null,
          products: { nodes: [{ featuredImage: productPhoto }] },
          productCount: 2,
        },
      },
      {
        title: "Travel & Safety",
        resource: { handle: "dog-travel", image: null, products: { nodes: [] }, productCount: 0 },
      },
      // A menu link to a page, not a collection: skipped.
      { title: "Size guide", resource: {} },
    ],
  },
  { title: "About", resource: null, items: [] },
];

test("a parent collection is a lander with every listed sub-collection", () => {
  const family = findCollectionFamily<Img>(menu, "dogs");
  assert.ok(family);
  assert.equal(family.isParent, true);
  assert.equal(family.parentHandle, "dogs");
  assert.deepEqual(
    family.members.map((member) => [member.handle, member.title, member.productCount]),
    [
      ["dog-beds", "Beds & Comfort", 4],
      ["dog-grooming", "Grooming & Care", 2],
      ["dog-travel", "Travel & Safety", 0],
    ],
  );
});

test("the family carries its parent's menu title, product count and photo", () => {
  const family = findCollectionFamily<Img>(menu, "dog-beds");
  assert.deepEqual(family?.parent, { handle: "dogs", title: "Dogs", productCount: 25, image: own });
});

test("a parent whose count is missing has a null count, not zero", () => {
  const family = findCollectionFamily<Img>(
    [{ title: "Cats", resource: { handle: "cats" }, items: menu[1]?.items }],
    "cats",
  );
  assert.equal(family?.parent.productCount, null);
  assert.equal(family?.parent.image, null);
});

test("a sub-collection finds its parent's family", () => {
  const family = findCollectionFamily<Img>(menu, "dog-grooming");
  assert.ok(family);
  assert.equal(family.isParent, false);
  assert.equal(family.parentHandle, "dogs");
});

test("a sub-collection without its own image uses its first product's photo", () => {
  const family = findCollectionFamily<Img>(menu, "dogs");
  assert.equal(family?.members[0]?.image, own);
  assert.equal(family?.members[1]?.image, productPhoto);
  assert.equal(family?.members[2]?.image, null);
});

test("collections outside the menu, or parents with no sub-collections, have no family", () => {
  assert.equal(findCollectionFamily<Img>(menu, "summer-sale"), null);
  assert.equal(findCollectionFamily<Img>(menu, "all"), null);
  assert.equal(findCollectionFamily<Img>(null, "dogs"), null);
});

test("empty sub-collections are hidden, except the page being shown", () => {
  const family = findCollectionFamily<Img>(menu, "dogs");
  assert.ok(family);
  assert.deepEqual(
    stockedMembers(family, "dogs").map((member) => member.handle),
    ["dog-beds", "dog-grooming"],
  );
  assert.deepEqual(
    stockedMembers(family, "dog-travel").map((member) => member.handle),
    ["dog-beds", "dog-grooming", "dog-travel"],
  );
});

test("a sub-collection carries its description, or an empty one", () => {
  const family = findCollectionFamily<Img>(menu, "dogs");
  assert.equal(family?.members[0]?.description, "Beds and blankets.");
  assert.equal(family?.members[1]?.description, "");
});
