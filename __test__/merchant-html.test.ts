import assert from "node:assert/strict";
import test from "node:test";

import { tidyMerchantHtml } from "../app/lib/merchant-html.ts";

const BLOCKED = '<img src="https://oss.teemdrop.com/a.jpg">';

test("keeps images the CSP allows", () => {
  const allowed = [
    '<img src="https://cdn.shopify.com/s/files/1/0/files/a.jpg?v=1" alt="A bed">',
    '<img src="//cdn.shopify.com/s/files/a.jpg" alt="">',
    '<img src="/icons/icon-x.svg" alt="">',
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="">',
    "<IMG SRC='https://CDN.Shopify.com/a.jpg' alt=''>",
    '<img src="https://cdn.shopify.com/a.jpg" srcset="https://cdn.shopify.com/a.jpg?width=400 400w, /b.jpg 800w" alt="">',
    '<p>Pictured: <img alt="no source"></p>',
    '<div><img src="https://cdn.shopify.com/a.jpg" alt="A"><br><img src="https://cdn.shopify.com/b.jpg" alt="B"></div>',
    '<p><a href="/collections/dogs"></a>An empty link, but nothing was removed.</p>',
  ];
  for (const html of allowed) assert.equal(tidyMerchantHtml(html), html);
});

test("removes images on hosts the CSP blocks, as supplier imports bring", () => {
  const html = [
    "<p>Soft and washable.</p>",
    '<p><img style="display: block;" src="https://cf.cjdropshipping.com/a.jpg"></p>',
    '<IMG SRC="https://oss.teemdrop.com/b.jpg" usemap="#_sdmap_1">',
    "<img src=https://example.com/c.jpg>",
    '<img src="http://cdn.shopify.com/d.jpg">',
    '<img src="https://cdn.shopify.com.evil.example/e.jpg">',
    '<img src="https://cdn.shopify.com/f.jpg" srcset="https://example.com/f.jpg 2x">',
    '<img src="https&#58;//oss.teemdrop.com/g.jpg">',
    '<img src="https&colon;&sol;&sol;oss.teemdrop.com/h.jpg">',
    "<p>Machine wash at 30°.</p>",
  ].join("");

  const tidied = tidyMerchantHtml(html);

  assert.doesNotMatch(tidied, /<img/i);
  assert.equal(
    tidied.replace(/ +/g, " "),
    "<p>Soft and washable.</p><p> </p> <p>Machine wash at 30°.</p>",
  );
});

test("removes the line break after each removed image, so no blank column is left", () => {
  const html = `<p>Packing list</p><div>\n${BLOCKED} <br>\n${BLOCKED}<br/>\n${BLOCKED}</br>\n${BLOCKED}\n</div>`;

  const tidied = tidyMerchantHtml(html);

  assert.doesNotMatch(tidied, /<img|<br|<\/br/i);
  assert.match(tidied, /^<p>Packing list<\/p><div>\s*<\/div>$/);
});

test("keeps a line break that follows text, not a removed image", () => {
  assert.equal(tidyMerchantHtml(`${BLOCKED}Text<br>More`), " Text<br>More");
});

test("is empty when nothing visible is left, so the page can hide the section", () => {
  assert.equal(tidyMerchantHtml(`<p> ${BLOCKED} &nbsp;</p>`), "");
  assert.equal(tidyMerchantHtml(`<div>${BLOCKED}<!-- note --><style>p{}</style></div>`), "");
  assert.equal(tidyMerchantHtml(""), "");
  assert.equal(tidyMerchantHtml("<p>Text only</p>"), "<p>Text only</p>");
});

test("reads tags as the browser does", () => {
  // An apostrophe inside an unquoted value doesn't open a quote.
  assert.equal(
    tidyMerchantHtml(
      `<img alt=Bob's src="https://oss.teemdrop.com/a.jpg"><p>Your dog's favourite bed.</p>`,
    ),
    " <p>Your dog's favourite bed.</p>",
  );
  // A quoted value can contain ">".
  assert.equal(
    tidyMerchantHtml('<img title="2 > 1" src="https://oss.teemdrop.com/a.jpg"><p>After</p>'),
    " <p>After</p>",
  );
  // "src=" inside another attribute's value isn't the src.
  assert.equal(
    tidyMerchantHtml('<img alt="see src=/a.jpg" src="https://oss.teemdrop.com/a.jpg"><p>After</p>'),
    " <p>After</p>",
  );
  // An image inside an attribute value isn't a tag.
  const inValue = `<p title="${BLOCKED}">Text</p>`;
  assert.equal(tidyMerchantHtml(inValue), inValue);
});

test("never touches comments or raw-text elements", () => {
  const untouched = [
    `<p>Text</p><!-- ${BLOCKED} -->`,
    `<p>Text</p><!-- a --!> <p>More</p>`,
    `<p>Text</p><style>/* ${BLOCKED} */</style>`,
    `<p>Text</p><textarea>${BLOCKED}</textarea>`,
    `<p>Text</p><TITLE>${BLOCKED}</title >`,
    `<p>Text</p><svg><![CDATA[ > ${BLOCKED} ]]></svg>`,
  ];
  for (const html of untouched) assert.equal(tidyMerchantHtml(html), html);
});

test("stops editing where the string ends inside a tag, as the browser would read it", () => {
  // The unclosed quote makes everything after it part of the alt value: inert text.
  const html = `<p>Text</p>${BLOCKED}<img src="https://oss.teemdrop.com/b.jpg" alt='><script src=https://cdn.shopify.com/s/files/evil.js></script>`;

  assert.equal(tidyMerchantHtml(html), html.replace(BLOCKED, " "));
});

test("removing a tag never joins the text around it into new markup", () => {
  for (const html of [
    `<p>Hi</p><scr${BLOCKED}ipt>alert(1)</script>`,
    `<p>Hi</p><${BLOCKED}script>alert(1)</script>`,
    `<p>Hi</p><a href=/x>${BLOCKED}</a>script>alert(1)`,
  ]) {
    assert.doesNotMatch(tidyMerchantHtml(html), /<script/i);
  }
});

test("a link left with nothing visible goes too, so no nameless link is left", () => {
  // The link's two tags and the image each become a space.
  assert.equal(
    tidyMerchantHtml(`<p>See <a href="https://oss.teemdrop.com/big.jpg">${BLOCKED}</a> above.</p>`),
    "<p>See     above.</p>",
  );
  // Only a non-breaking space, or only empty wrappers, is still nothing to name it by.
  assert.doesNotMatch(tidyMerchantHtml(`<p>A</p><a href="/x">${BLOCKED}&nbsp;</a>`), /<a/);
  assert.doesNotMatch(tidyMerchantHtml(`<p>A</p><a href="/x"><span>${BLOCKED}</span></a>`), /<a/);
  // A link with text, or an anchor without href, stays.
  assert.match(tidyMerchantHtml(`<a href="/x">${BLOCKED}Shop</a>`), /<a href="\/x">/);
  assert.match(tidyMerchantHtml(`<p>A</p><a id="top">${BLOCKED}</a>`), /<a id="top">/);
});

test("edits nothing from the first <svg> or <math> on", () => {
  // In SVG an <img> takes the parser back to HTML, where this <style> is raw text and the
  // <script> inside it is inert. Removing the <img> would leave the parser in SVG, where it isn't.
  for (const html of [
    `<p>Text</p><svg>${BLOCKED}<style><script>alert(1)</script></style></svg>`,
    `<p>Text</p><MATH>${BLOCKED}<br></math>`,
  ]) {
    assert.equal(tidyMerchantHtml(html), html);
  }
  assert.equal(
    tidyMerchantHtml(`<p>Text</p>${BLOCKED}<svg>${BLOCKED}</svg>`),
    `<p>Text</p> <svg>${BLOCKED}</svg>`,
  );
});

test("treats <image> as <img>, as the browser does", () => {
  assert.equal(
    tidyMerchantHtml('<p>Text</p><image src="https://oss.teemdrop.com/a.jpg">'),
    "<p>Text</p> ",
  );
});

test("text that only mentions an image is left alone", () => {
  const html = "<p>Use the &lt;img&gt; tag. Image src: https://oss.teemdrop.com</p>";

  assert.equal(tidyMerchantHtml(html), html);
});

test("takes linear time, even on hostile input", () => {
  const params = Array.from({ length: 2000 }, (_, n) => `p${n}=v`).join("&amp;");
  const hostile = [
    `${BLOCKED}<p><a href="https://x.example/?${params}">Shop</a></p>`,
    `<img ${"='".repeat(50_000)}`,
    `<img ${"= ".repeat(50_000)}`,
    `<img ${"'".repeat(100_000)}`,
    "=".repeat(100_000),
    "<".repeat(100_000),
    `<a href=x>`.repeat(20_000),
    `${BLOCKED}<br>`.repeat(10_000),
    `<style>${"</styl".repeat(20_000)}`,
    `<!--${"--".repeat(50_000)}`,
    `<p>${"&amp;".repeat(50_000)}</p>`,
  ];

  for (const html of hostile) {
    const started = performance.now();
    tidyMerchantHtml(html);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 250, `${elapsed.toFixed(0)} ms on: ${html.slice(0, 40)}…`);
  }
});
