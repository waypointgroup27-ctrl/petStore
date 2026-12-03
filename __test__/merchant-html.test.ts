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
    '<image src="https://cdn.shopify.com/a.jpg">',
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
    '<image src="https://oss.teemdrop.com/i.jpg">',
    "<p>Machine wash at 30°.</p>",
  ].join("");

  const tidied = tidyMerchantHtml(html);

  assert.doesNotMatch(tidied, /<im/i);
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
  assert.equal(tidyMerchantHtml(`<div>${BLOCKED}<!-- note --></div>`), "");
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
  // An image inside an attribute value or a comment isn't a tag.
  for (const html of [
    `<p title="${BLOCKED}">Text</p>`,
    `<p>Text</p><!-- ${BLOCKED} -->`,
    `<p>Text</p><!-- a --!> <p>More</p>`,
    `<p>Text</p><!-- ${BLOCKED} --!>`,
  ]) {
    assert.equal(tidyMerchantHtml(html), html);
  }
});

test("returns HTML with a parser-switching element as written", () => {
  for (const html of [
    `<p>Text</p>${BLOCKED}<style>/* ${BLOCKED} */</style>`,
    `<p>Text</p>${BLOCKED}<TEXTAREA>${BLOCKED}</textarea>`,
    `<p>Text</p>${BLOCKED}<svg>${BLOCKED}<style><script>alert(1)</script></style></svg>`,
    `<p>Text</p>${BLOCKED}<math>${BLOCKED}<br></math>`,
    `<xmp>Machine washable, 60 x 45 cm</xmp>${BLOCKED}`,
    `<plaintext>Machine washable${BLOCKED}`,
    // Found by review: CDATA outside SVG ends at the first ">", so this <svg> is real.
    `<p>Text</p><![CDATA[><svg>]]>${BLOCKED}<style><p><script src=https://cdn.shopify.com/s/files/evil.js></script></style>`,
    // Found by review: "<!--<script>" inside a script changes where the script ends.
    `<p>Text</p><script><!--<script></script><img src="https://oss.teemdrop.com/a.jpg" alt="<script>"></script><script src=https://cdn.shopify.com/s/files/evil.js></script>`,
  ]) {
    assert.equal(tidyMerchantHtml(html), html);
  }
});

test("stops editing where the string ends inside a tag, as the browser would read it", () => {
  // The unclosed quote makes everything after it part of the alt value: inert text.
  const html = `<p>Text</p>${BLOCKED}<img src="https://oss.teemdrop.com/b.jpg" alt='><img src=x onerror=alert(1)>`;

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
  for (const html of [
    // Only a non-breaking space, or only an empty wrapper, is still nothing to name it by.
    `<p>A</p><a href="/x">${BLOCKED}&nbsp;</a>`,
    `<p>A</p><a href="/x"><span>${BLOCKED}</span></a>`,
    // Never closed: the browser ends it with its parent.
    `<p>A</p><a href="/x">${BLOCKED}`,
  ]) {
    assert.doesNotMatch(tidyMerchantHtml(html), /<a/);
  }
  // The browser ends a link where the next one starts.
  assert.equal(
    tidyMerchantHtml(`<a href="/one">${BLOCKED}<a href="/two">Two</a>`),
    '  <a href="/two">Two</a>',
  );
  // A link with text, a name of its own, or no href stays.
  assert.match(tidyMerchantHtml(`<a href="/x">${BLOCKED}Shop</a>`), /<a href="\/x">/);
  assert.match(
    tidyMerchantHtml(`<p>A</p><a href="/x" aria-label="Size guide">${BLOCKED}</a>`),
    /<a href="\/x" aria-label="Size guide">/,
  );
  assert.match(tidyMerchantHtml(`<p>A</p><a id="top">${BLOCKED}</a>`), /<a id="top">/);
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
    `<!--${"--".repeat(50_000)}`,
    // Found by review: each comment searched to the end for the ending it didn't use.
    "<!--a-->".repeat(25_000),
    "<!--a--!>".repeat(25_000),
    `<!${">".repeat(100_000)}`,
    `<p>${"&amp;".repeat(50_000)}</p>`,
  ];

  for (const html of hostile) {
    const started = performance.now();
    tidyMerchantHtml(html);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 250, `${elapsed.toFixed(0)} ms on: ${html.slice(0, 40)}…`);
  }
});
