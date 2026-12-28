import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Resolve the app's `~/*` alias so the module can run under `node --test`.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

// A dynamic import: static imports are linked before this module body registers the hook.
const { metaDescription } = await import("../app/lib/meta-description.ts");

test("a description comes from the search engine listing, then the text, then the HTML", () => {
  const seo = "From the listing";
  const text = "From the text";
  const html = "<p>From the HTML</p>";
  assert.equal(metaDescription({ seo, text, html }), seo);
  assert.equal(metaDescription({ seo: " ", text, html }), text);
  assert.equal(metaDescription({ seo: null, text: "", html }), "From the HTML");
  assert.equal(metaDescription({ seo: null, text: null, html: "" }), null);
  assert.equal(metaDescription({ html: "<p><br></p>\n<p>&nbsp;</p>" }), null);
});

test("a long description stops at a whole word", () => {
  const text = `${"walkies ".repeat(19)}bed, blanket and bowl`;
  assert.equal(metaDescription({ text }), `${"walkies ".repeat(19)}bed…`);
  assert.equal(metaDescription({ text: "a".repeat(160) }), "a".repeat(160));
  assert.equal(metaDescription({ text: "a".repeat(200) }), `${"a".repeat(159)}…`);
  // What's written for search engines in admin isn't cut: they show as much as they have room for.
  assert.equal(metaDescription({ seo: "a ".repeat(100) }), "a ".repeat(100).trim());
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
  for (const [html, expected] of cases) assert.equal(metaDescription({ html }), expected, html);
});

test("merchant HTML full of unclosed tags is read quickly", () => {
  const started = performance.now();
  for (const piece of ["<script>", "<!--", "<a ", "<p", "<"]) {
    metaDescription({ html: piece.repeat(50_000) });
  }
  assert.ok(performance.now() - started < 2000);
});
