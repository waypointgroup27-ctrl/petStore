import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { MetaDescriptor } from "react-router";

// Resolve the app's `~/*` alias so the module can run under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// Dynamic imports: static imports are linked before this module body registers the hook.
const { breadcrumbList, collectionShareImage, pageMeta, shopJsonLd } =
  await import("../app/lib/seo.ts");
const { formatPageTitle } = await import("../app/lib/storefront-shop.ts");

const SHOP = "Skye & Yogi";
const rootMatch = { loaderData: { origin: "https://shop.example", shopInfo: { name: SHOP } } };
const FALLBACK = "Contact Skye & Yogi.";

type PageMetaInput = Parameters<typeof pageMeta>[0];

/** The tags for a page, with only what a test cares about filled in. */
function metaFor(input: Partial<PageMetaInput>) {
  return pageMeta({
    rootMatch,
    title: "Contact",
    description: FALLBACK,
    path: "/pages/contact",
    ...input,
  });
}

/** The content of the tag called `name`, whichever attribute names it. */
function content(tags: MetaDescriptor[], name: string): unknown {
  const found = tags.filter(
    (tag) => ("name" in tag && tag.name === name) || ("property" in tag && tag.property === name),
  );
  assert.ok(found.length <= 1, `${name} is there ${found.length} times`);
  const [tag] = found;
  return tag && "content" in tag ? tag.content : undefined;
}

const title = (tags: MetaDescriptor[]) =>
  tags.flatMap((tag) => ("title" in tag ? [tag.title] : []));
const canonical = (tags: MetaDescriptor[]) =>
  tags.flatMap((tag) => ("rel" in tag && tag.rel === "canonical" ? [tag.href] : []));

test("a page gets a title, description, canonical link and sharing tags", () => {
  assert.deepEqual(metaFor({}), [
    { title: "Contact · Skye & Yogi" },
    { name: "description", content: FALLBACK },
    { tagName: "link", rel: "canonical", href: "https://shop.example/pages/contact" },
    { property: "og:site_name", content: SHOP },
    { property: "og:locale", content: "en_GB" },
    { property: "og:type", content: "website" },
    { property: "og:url", content: "https://shop.example/pages/contact" },
    { property: "og:title", content: "Contact" },
    { property: "og:description", content: FALLBACK },
    { name: "twitter:card", content: "summary" },
  ]);
});

test("a page with no path of its own gets no canonical link or sharing tags", () => {
  assert.deepEqual(metaFor({ path: undefined }), [
    { title: "Contact · Skye & Yogi" },
    { name: "description", content: FALLBACK },
  ]);
});

test("a page still has its title and description when the root loader's data is missing", () => {
  assert.deepEqual(metaFor({ rootMatch: null }), [
    { title: "Contact · Store" },
    { name: "description", content: FALLBACK },
  ]);
});

test("a canonical link encodes what a URL can't hold", () => {
  assert.deepEqual(canonical(metaFor({ path: "/products/supaw-strong-lite™" })), [
    "https://shop.example/products/supaw-strong-lite%E2%84%A2",
  ]);
});

test("a title names the shop once", () => {
  assert.equal(formatPageTitle("Dogs", SHOP), "Dogs · Skye & Yogi");
  assert.equal(formatPageTitle("About Skye & Yogi", SHOP), "About Skye & Yogi");
  assert.equal(formatPageTitle("About SKYE & YOGI", SHOP), "About SKYE & YOGI");
});

test("the title written in admin's search engine listing is used as it is", () => {
  const tags = metaFor({ seoTitle: " Get in touch " });
  assert.deepEqual(title(tags), ["Get in touch"]);
  assert.equal(content(tags, "og:title"), "Get in touch");
  assert.deepEqual(title(metaFor({ seoTitle: "" })), ["Contact · Skye & Yogi"]);
});

test("the sharing image is the whole photo, with its real size and alt text", () => {
  const url = "https://cdn.shopify.com/s/files/1/bed.jpg?v=1";
  const tags = metaFor({ image: { url, width: 3000, height: 1500, altText: "A tweed bed" } });

  const image = content(tags, "og:image");
  assert.ok(typeof image === "string");
  const { searchParams } = new URL(image);
  assert.equal(searchParams.get("width"), "1200");
  assert.equal(searchParams.get("crop"), null);
  assert.equal(content(tags, "og:image:width"), "1200");
  assert.equal(content(tags, "og:image:height"), "600");
  assert.equal(content(tags, "og:image:alt"), "A tweed bed");
  assert.equal(content(tags, "twitter:image:alt"), "A tweed bed");
  assert.equal(content(tags, "twitter:card"), "summary_large_image");
});

test("a small photo isn't described as larger than it is", () => {
  const url = "https://cdn.shopify.com/s/files/1/bed.jpg?v=1";
  const tags = metaFor({ image: { url, width: 928, height: 1152, altText: null } });

  assert.equal(content(tags, "og:image:width"), "928");
  assert.equal(content(tags, "og:image:height"), "1152");
  assert.equal(content(tags, "og:image:alt"), undefined, "no made-up alt text");
});

test("a photo of unknown size gets no size tags", () => {
  const tags = metaFor({ image: { url: "https://cdn.shopify.com/s/files/1/bed.jpg" } });
  assert.ok(content(tags, "og:image"));
  assert.equal(content(tags, "og:image:width"), undefined);
  assert.equal(content(tags, "og:image:height"), undefined);
});

test("a collection shares its own picture, else its first product's", () => {
  const own = { url: "https://cdn.shopify.com/s/files/1/beds.jpg" };
  const product = { url: "https://cdn.shopify.com/s/files/1/bed.jpg" };
  assert.equal(collectionShareImage({ handle: "dog-beds", image: own }, product), own);
  assert.equal(collectionShareImage({ handle: "dog-beds", image: null }, product), product);
  assert.equal(collectionShareImage({ handle: "dog-beds", image: null }, undefined), null);
});

test("Dogs and Cats never share a product's photo, which can show the other pet", () => {
  const own = { url: "https://cdn.shopify.com/s/files/1/cats.jpg" };
  const puppy = { url: "https://cdn.shopify.com/s/files/1/puppy.jpg" };
  for (const handle of ["dogs", "cats"]) {
    assert.equal(collectionShareImage({ handle, image: null }, puppy), null);
    assert.equal(collectionShareImage({ handle, image: own }, puppy), own);
  }
});

test("a breadcrumb trail starts at Home and has full addresses", () => {
  const list = breadcrumbList("https://shop.example", [
    { name: "Dogs", path: "/collections/dogs" },
  ]);
  assert.deepEqual(list.itemListElement, [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://shop.example/" },
    {
      "@type": "ListItem",
      position: 2,
      name: "Dogs",
      item: "https://shop.example/collections/dogs",
    },
  ]);
});

test("the shop gives its name, address and logo", () => {
  const graph = shopJsonLd("https://shop.example", SHOP)["@graph"];
  const about = { name: SHOP, url: "https://shop.example/" };
  assert.deepEqual(graph, [
    { "@type": "WebSite", ...about },
    {
      "@type": "OnlineStore",
      ...about,
      logo: "https://shop.example/brand/skye-and-yogi-logo-colour.svg",
    },
  ]);
});
