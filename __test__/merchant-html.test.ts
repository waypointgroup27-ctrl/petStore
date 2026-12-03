import assert from "node:assert/strict";
import test from "node:test";

import { tidyMerchantHtml } from "../app/lib/merchant-html.ts";

test("keeps images the CSP allows", () => {
  const allowed = [
    '<img src="https://cdn.shopify.com/s/files/1/0/files/a.jpg?v=1" alt="A bed">',
    '<img src="//cdn.shopify.com/s/files/a.jpg" alt="">',
    '<img src="/icons/icon-x.svg" alt="">',
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="">',
    "<img src='https://CDN.Shopify.com/a.jpg' alt=''>",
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
    '<img src="https://oss.teemdrop.com/b.jpg" usemap="#_sdmap_1">',
    "<img src=https://example.com/c.jpg>",
    '<img src="http://cdn.shopify.com/d.jpg">',
    '<img src="https://cdn.shopify.com.evil.example/e.jpg">',
    '<img src="https://cdn.shopify.com/f.jpg" srcset="https://example.com/f.jpg 2x">',
    "<p>Machine wash at 30°.</p>",
  ].join("");

  assert.equal(
    tidyMerchantHtml(html),
    "<p>Soft and washable.</p><p> </p>     <p>Machine wash at 30°.</p>",
  );
});

test("removes the line break after each removed image, so no blank column is left", () => {
  const html = [
    "<p>Packing list</p><div>",
    '<img src="https://oss.teemdrop.com/1.jpg"> <br>',
    '<img src="https://oss.teemdrop.com/2.jpg"><br/>',
    '<img src="https://oss.teemdrop.com/3.jpg">',
    "</div>",
  ].join("\n");

  assert.doesNotMatch(tidyMerchantHtml(html), /<img|<br/);
  assert.match(tidyMerchantHtml(html), /^<p>Packing list<\/p><div>\s*<\/div>$/);
});

test("is empty when nothing visible is left, so the page can hide the section", () => {
  const html = '<p> <img src="https://cf.cjdropshipping.com/a.jpg"> &nbsp;</p>';

  assert.equal(tidyMerchantHtml(html), "");
  assert.equal(tidyMerchantHtml(""), "");
  assert.equal(tidyMerchantHtml("<p>Text only</p>"), "<p>Text only</p>");
});

test("an apostrophe in an unquoted value doesn't swallow the text after the image", () => {
  const html =
    "<img alt=Bob's src=\"https://oss.teemdrop.com/a.jpg\"><p>Your dog's favourite bed.</p><p>Washable.</p>";

  assert.equal(tidyMerchantHtml(html), " <p>Your dog's favourite bed.</p><p>Washable.</p>");
});

test("an attribute value containing > doesn't end the tag early", () => {
  const html = '<img title="2 > 1" src="https://oss.teemdrop.com/a.jpg"><p>After</p>';

  assert.equal(tidyMerchantHtml(html), " <p>After</p>");
});

test("reads src as an attribute, not from inside another attribute's value", () => {
  const html = '<img alt="see src=/a.jpg" src="https://oss.teemdrop.com/a.jpg"><p>After</p>';

  assert.equal(tidyMerchantHtml(html), " <p>After</p>");
});

test("removing a tag never joins the text around it into new markup", () => {
  const html = '<p>Hi</p><scr<img src="https://oss.teemdrop.com/a.jpg">ipt>alert(1)</script>';

  assert.doesNotMatch(tidyMerchantHtml(html), /<script/i);
});

test("a link whose only content was a removed image goes too, so no nameless link is left", () => {
  const html =
    '<p>See <a href="https://oss.teemdrop.com/big.jpg"><img src="https://oss.teemdrop.com/a.jpg"></a> above.</p><a id="top"></a>';

  assert.equal(tidyMerchantHtml(html), '<p>See   above.</p><a id="top"></a>');
});

test("text that only mentions an image is left alone", () => {
  const html = "<p>Use the &lt;img&gt; tag. Image src: https://oss.teemdrop.com</p>";

  assert.equal(tidyMerchantHtml(html), html);
});
