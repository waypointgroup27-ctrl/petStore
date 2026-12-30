// Tests for `lib/menu.ts`: turning Storefront API menu URLs into link targets, and finding
// where a page sits in the main menu.
import assert from "node:assert/strict";
import test from "node:test";

import {
  findMenuBranch,
  isSaleLink,
  menuShortcuts,
  NEW_ARRIVALS_PATH,
  normalizeMenu,
  toLinkTarget,
  withNewArrivals,
  withoutEmptyCollections,
  type NavItem,
} from "../app/lib/menu.ts";

/** The shop's primary domain, lowercased as root-layout.ts passes it. */
const SHOP_HOSTS = ["pawven.example"];
const HOME = { to: "/", external: false };

test("turns links on a myshopify.com domain into root-relative paths, with query and fragment", () => {
  assert.deepEqual(
    toLinkTarget("https://example.myshopify.com/collections/dogs?sort=price#top", SHOP_HOSTS),
    { to: "/collections/dogs?sort=price#top", external: false },
  );
});

test("turns links on the primary domain into root-relative paths, whatever the host's case", () => {
  assert.deepEqual(toLinkTarget("https://PAWVEN.example/pages/about", SHOP_HOSTS), {
    to: "/pages/about",
    external: false,
  });
  assert.deepEqual(toLinkTarget("https://pawven.example", SHOP_HOSTS), HOME);
});

test("keeps root-relative paths as they are", () => {
  assert.deepEqual(toLinkTarget("/collections/cats?page=2", SHOP_HOSTS), {
    to: "/collections/cats?page=2",
    external: false,
  });
});

test("keeps links to other sites absolute and marks them external", () => {
  for (const url of ["https://www.instagram.com/pawven", "http://pawven.example.org/"]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), { to: url, external: true });
  }
});

test("doesn't mistake look-alike hosts for the shop", () => {
  for (const url of [
    "https://pawven.example.evil.example/collections/dogs",
    "https://evil.example/pawven.example",
    "https://pawven.example@evil.example/",
    "https://evil.example/?next=https://pawven.example/",
    "https://evilmyshopify.com/collections/dogs",
    "https://example.myshopify.com.evil.example/",
  ]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), { to: url, external: true }, url);
  }
});

test("never returns a path that the browser would read as another site", () => {
  // Regression: these used to come back unchanged as internal links.
  for (const url of ["//evil.example/x", "/\\evil.example/x", "/\t/evil.example/x"]) {
    assert.deepEqual(
      toLinkTarget(url, SHOP_HOSTS),
      { to: "https://evil.example/x", external: true },
      JSON.stringify(url),
    );
  }
  for (const url of ["/.//evil.example/x", "https://pawven.example//evil.example/x"]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), HOME, url);
  }
});

test("treats a protocol-relative link to the shop as an internal path", () => {
  assert.deepEqual(toLinkTarget("//pawven.example/pages/about", SHOP_HOSTS), {
    to: "/pages/about",
    external: false,
  });
});

test("sends script, data and other non-web URLs to the home page", () => {
  for (const url of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "ftp://pawven.example/file",
  ]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), HOME, url);
  }
});

test("keeps mailto and tel links as external links", () => {
  for (const url of ["mailto:hello@pawven.example", "tel:+441234567890"]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), { to: url, external: true });
  }
});

test("falls back to the home page for a missing, empty or unparseable URL", () => {
  for (const url of [null, undefined, "", "not a url", "https://", "http://["]) {
    assert.deepEqual(toLinkTarget(url, SHOP_HOSTS), HOME, String(url));
  }
});

test("normalises every level of a nested menu, keeping order, ids and titles", () => {
  const menu = normalizeMenu(
    [
      {
        id: "dogs",
        title: "Dogs",
        url: "https://pawven.example/collections/dogs",
        items: [
          {
            id: "dogs-walking",
            title: "Walking",
            url: "https://example.myshopify.com/collections/dogs-walking",
            items: [
              {
                id: "dogs-leads",
                title: "Leads",
                url: "/collections/dogs-leads",
                items: null,
              },
            ],
          },
        ],
      },
      { id: "journal", title: "Journal", url: "https://journal.example/" },
    ],
    SHOP_HOSTS,
  );

  assert.deepEqual(menu, [
    {
      id: "dogs",
      title: "Dogs",
      to: "/collections/dogs",
      external: false,
      items: [
        {
          id: "dogs-walking",
          title: "Walking",
          to: "/collections/dogs-walking",
          external: false,
          items: [
            {
              id: "dogs-leads",
              title: "Leads",
              to: "/collections/dogs-leads",
              external: false,
              items: [],
            },
          ],
        },
      ],
    },
    { id: "journal", title: "Journal", to: "https://journal.example/", external: true, items: [] },
  ]);
});

test("treats a missing menu as empty and a menu item without a URL as the home page", () => {
  assert.deepEqual(normalizeMenu(null, SHOP_HOSTS), []);
  assert.deepEqual(normalizeMenu(undefined, SHOP_HOSTS), []);
  assert.deepEqual(normalizeMenu([], SHOP_HOSTS), []);
  assert.deepEqual(normalizeMenu([{ id: "x", title: "Shop", url: null }], SHOP_HOSTS), [
    { id: "x", title: "Shop", ...HOME, items: [] },
  ]);
});

function navItem(to: string, items: NavItem[] = []): NavItem {
  return { id: to, title: to, to, external: false, items };
}

const DOGS_LEADS = navItem("/collections/dogs-leads");
const DOGS_WALKING = navItem("/collections/dogs-walking", [DOGS_LEADS]);
const DOGS = navItem("/collections/dogs", [DOGS_WALKING]);
const CATS = navItem("/collections/cats", [navItem("/collections/cats-beds")]);
const MAIN_MENU = [DOGS, CATS];

test("finds a top-level menu item by its own path", () => {
  assert.deepEqual(findMenuBranch(MAIN_MENU, "/collections/cats"), {
    parent: CATS,
    isParent: true,
  });
});

test("finds the top-level menu item that a child path sits under", () => {
  assert.deepEqual(findMenuBranch(MAIN_MENU, "/collections/dogs-walking"), {
    parent: DOGS,
    isParent: false,
  });
  assert.deepEqual(findMenuBranch(MAIN_MENU, "/collections/cats-beds"), {
    parent: CATS,
    isParent: false,
  });
});

test("finds nothing for paths outside the top two levels or not in the menu", () => {
  for (const path of [
    DOGS_LEADS.to,
    "/collections/dog",
    "/collections/dogs/",
    "/collections/dogs?sort=price",
    "",
  ]) {
    assert.equal(findMenuBranch(MAIN_MENU, path), null, path);
  }
  assert.equal(findMenuBranch([], "/collections/dogs"), null);
});

/** A top-level menu item with no sub-menu. */
function topLevel(title: string, to: string): NavItem {
  return { id: to, title, to, external: false, items: [] };
}

test("adds New Arrivals just before About", () => {
  const menu = [topLevel("Dogs", "/collections/dogs"), topLevel("About", "/pages/about")];
  assert.deepEqual(
    withNewArrivals(menu, true).map((item) => [item.title, item.to]),
    [
      ["Dogs", "/collections/dogs"],
      ["New Arrivals", NEW_ARRIVALS_PATH],
      ["About", "/pages/about"],
    ],
  );
});

test("adds New Arrivals last when the menu has no About link", () => {
  const titles = withNewArrivals([topLevel("Dogs", "/collections/dogs")], true).map(
    (item) => item.title,
  );
  assert.deepEqual(titles, ["Dogs", "New Arrivals"]);
});

test("leaves an empty menu, or one that already links to New Arrivals, alone", () => {
  assert.deepEqual(withNewArrivals([], true), []);
  const menu = [topLevel("Just in", NEW_ARRIVALS_PATH), topLevel("About", "/pages/about")];
  assert.deepEqual(withNewArrivals(menu, true), menu);
});

test("hides New Arrivals while its collection is empty, in the menu and the search shortcuts", () => {
  const menu = withNewArrivals([topLevel("Dogs", "/collections/dogs")], false);
  assert.deepEqual(
    withoutEmptyCollections(menu).map((item) => item.title),
    ["Dogs"],
  );
  assert.deepEqual(
    menuShortcuts(menu).map((item) => item.title),
    ["Dogs"],
  );
});

test("hides links to collections with no products, and keeps everything else", () => {
  const collection = (count: number) => ({ products: { nodes: Array(count).fill({ id: "1" }) } });
  const url = (handle: string) => `https://shop.myshopify.com/collections/${handle}`;
  const menu = normalizeMenu(
    [
      { id: "all", title: "Shop All", url: url("all"), resource: null },
      {
        id: "cats",
        title: "Cats",
        url: url("cats"),
        resource: collection(1),
        items: [
          { id: "toys", title: "Toys", url: url("toys"), resource: collection(1) },
          { id: "litter", title: "Litter", url: url("litter"), resource: collection(0) },
        ],
      },
      // Empty itself, but its sub-menu still leads somewhere.
      {
        id: "home",
        title: "Home",
        url: url("home"),
        resource: collection(0),
        items: [{ id: "beds", title: "Beds", url: url("beds"), resource: collection(1) }],
      },
      { id: "sale", title: "Sale", url: url("sale"), resource: collection(0) },
      { id: "about", title: "About", url: "https://shop.myshopify.com/pages/about", resource: {} },
    ],
    [],
  );

  const shown = withoutEmptyCollections(menu);
  assert.deepEqual(
    shown.map(({ title, items }) => [title, items.map((item) => item.title)]),
    [
      ["Shop All", []],
      ["Cats", ["Toys"]],
      ["Home", ["Beds"]],
      ["About", []],
    ],
  );
  // The full menu is untouched, so an empty collection's page still knows it belongs to Cats.
  assert.equal(findMenuBranch(menu, "/collections/litter")?.parent.title, "Cats");
});

test("isSaleLink: only links to a sale collection", () => {
  for (const to of ["/collections/dog-sale", "/collections/cat-sale", "/collections/sale"])
    assert.equal(isSaleLink({ to }), true, to);
  for (const to of ["/collections/dogs", "/collections/wholesale", "/pages/sale", "/products/sale"])
    assert.equal(isSaleLink({ to }), false, to);
});
