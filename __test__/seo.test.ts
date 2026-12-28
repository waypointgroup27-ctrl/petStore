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
const { breadcrumbList, pageMeta, productBrand } = await import("../app/lib/seo.ts");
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
    description: { fallback: FALLBACK },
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

function descriptionOf(description: Partial<PageMetaInput["description"]>): unknown {
  return content(metaFor({ description: { fallback: FALLBACK, ...description } }), "description");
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

test("a description comes from the search engine listing, then the text, then the fallback", () => {
  const seo = "From the listing";
  const text = "From the text";
  const html = "<p>From the HTML</p>";
  assert.equal(descriptionOf({ seo, text, html }), seo);
  assert.equal(descriptionOf({ seo: " ", text, html }), text);
  assert.equal(descriptionOf({ seo: null, text: "", html }), "From the HTML");
  assert.equal(descriptionOf({ seo: null, text: null, html: "" }), FALLBACK);
  assert.equal(descriptionOf({ html: "<p><br></p>\n<p>&nbsp;</p>" }), FALLBACK);
});

test("a long description stops at a whole word", () => {
  const text = `${"walkies ".repeat(19)}bed, blanket and bowl`;
  assert.equal(descriptionOf({ text }), `${"walkies ".repeat(19)}bed…`);
  assert.equal(descriptionOf({ text: "a".repeat(160) }), "a".repeat(160));
  assert.equal(descriptionOf({ text: "a".repeat(200) }), `${"a".repeat(159)}…`);
  // What's written for search engines in admin isn't cut: they show as much as they have room for.
  assert.equal(descriptionOf({ seo: "a ".repeat(100) }), "a ".repeat(100).trim());
});

test("merchant HTML becomes plain sentences", () => {
  const cases: [string, string][] = [
    ["<h3>Details</h3><p>Made of oak</p>", "Details. Made of oak"],
    ["<ul><li>Soft</li>\n<li>Washable</li></ul>", "Soft. Washable"],
    ["<p>Is it soft?</p><p>Yes.</p>", "Is it soft? Yes."],
    ["<p>One<br>two <strong>th</strong>ree</p>", "One two three"],
    ["<p>Dogs &amp; cats&nbsp;&lt;3</p>", "Dogs & cats <3"],
    ["<style>p { color: red }</style><script>alert(1)</script><p>Bed</p>", "Bed"],
    ["<!-- <p>Draft</p> --><p>Bed</p>", "Bed"],
    ["Bed<script>alert(1)", "Bed"],
    ["Bed <a href='/x", "Bed"],
  ];
  for (const [html, expected] of cases) assert.equal(descriptionOf({ html }), expected, html);
});

test("merchant HTML full of unclosed tags is read quickly", () => {
  const started = performance.now();
  for (const piece of ["<script>", "<!--", "<a ", "<p", "<"]) {
    descriptionOf({ html: piece.repeat(50_000) });
  }
  assert.ok(performance.now() - started < 2000);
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

test("only a vendor known to be a brand is named as one", () => {
  assert.equal(productBrand("Ralph & Co"), "Ralph & Co");
  assert.equal(productBrand("Chow Bella Ltd"), "Chow Bella");
  for (const vendor of [
    "Michan Direct",
    "Skye & Yogi",
    "Duke and Milo",
    "A new supplier",
    "",
    null,
  ]) {
    assert.equal(productBrand(vendor), null, String(vendor));
  }
});
