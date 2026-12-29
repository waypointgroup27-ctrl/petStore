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
const { textFromHtml } = await import("../app/lib/html-text.ts");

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
  for (const [html, expected] of cases) assert.equal(textFromHtml(html), expected, html);
});

test("merchant HTML full of unclosed tags is read quickly", () => {
  const started = performance.now();
  for (const piece of ["<script>", "<!--", "<a ", "<p", "<"]) {
    textFromHtml(piece.repeat(50_000));
  }
  assert.ok(performance.now() - started < 2000);
});
