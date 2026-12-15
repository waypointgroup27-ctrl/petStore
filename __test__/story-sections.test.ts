// Tests for lib/story-sections.ts: how the About page body splits into an intro and sections.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Resolve the `~/*` alias, as in root-layout.test.ts.
const APP_ROOT = new URL("../app/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("~/")) return nextResolve(specifier, context);
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, APP_ROOT).href, context);
  },
});

const { splitStorySections } = await import("../app/lib/story-sections.ts");

test("the About body splits into its intro and one section per heading", () => {
  const story = splitStorySections(
    "<p>At Skye &amp; Yogi, we believe.</p><h2>For dogs &amp; cats</h2><p>Walking gear.</p><h2>What we look for</h2><p>Useful first.</p><ul><li>Easy</li></ul>",
  );
  assert.deepEqual(story, {
    intro: "<p>At Skye &amp; Yogi, we believe.</p>",
    sections: [
      { id: "section-for-dogs-cats", heading: "For dogs & cats", html: "<p>Walking gear.</p>" },
      {
        id: "section-what-we-look-for",
        heading: "What we look for",
        html: "<p>Useful first.</p><ul><li>Easy</li></ul>",
      },
    ],
  });
});

test("a body that starts with a heading has an empty intro", () => {
  const story = splitStorySections("<h2>One</h2><p>Text.<br>More.</p>");
  assert.equal(story?.intro, "");
  assert.equal(story?.sections[0]?.html, "<p>Text.<br>More.</p>");
});

test("no headings, no split", () => {
  assert.equal(splitStorySections("<p>Just a paragraph.</p>"), null);
});

test("a heading inside another element isn't split on, so no tag is left open", () => {
  assert.equal(splitStorySections("<div><p>Intro</p><h2>Inside</h2><p>Text</p></div>"), null);
});
