import assert from "node:assert/strict";
import test from "node:test";

import { addHeadingAnchors } from "../app/lib/heading-anchors.ts";

const policy = [
  "<p>Intro.</p>",
  "<h2>Information we collect</h2><p>…</p>",
  '<h2 class="big">How we use <strong>your</strong> information</h2><p>…</p>',
  "<h2>Cookies &amp; tracking</h2><p>…</p>",
].join("");

test("adds an id to each h2 and lists them in order", () => {
  const { html, headings } = addHeadingAnchors(policy);
  assert.deepEqual(headings, [
    { id: "section-information-we-collect", text: "Information we collect" },
    { id: "section-how-we-use-your-information", text: "How we use your information" },
    { id: "section-cookies-tracking", text: "Cookies & tracking" },
  ]);
  assert.match(html, /<h2 id="section-information-we-collect">Information we collect<\/h2>/);
  assert.match(html, /<h2 id="section-how-we-use-your-information" class="big">/);
});

test("repeated headings get distinct ids", () => {
  const { headings } = addHeadingAnchors("<h2>Contact</h2><h2>Contact</h2><h2>Contact</h2>");
  assert.deepEqual(
    headings.map((heading) => heading.id),
    ["section-contact", "section-contact-2", "section-contact-3"],
  );
});

test("no contents when there are too few headings", () => {
  const html = "<h2>One</h2><h2>Two</h2>";
  assert.deepEqual(addHeadingAnchors(html), { html, headings: [] });
  assert.equal(addHeadingAnchors(html, 2).headings.length, 2);
});

test("leaves HTML it can't read with certainty untouched", () => {
  const cases = [
    `<!-- <h2>Hidden</h2> -->${policy}`,
    `<script>"<h2>"</script>${policy}`,
    `<h2 id="mine">Own id</h2>${policy}`,
    `<h2 title='a>b'>Quoted</h2>${policy}`,
    `<svg><h2>In SVG</h2></svg>${policy}`,
    `<p title="<h2>A</h2><h2>B</h2><h2>C</h2>">x</p>`,
    `<p title='<h2>In a quote</h2>'>x</p>${policy}`,
    `<p title=x<h2>Unquoted</h2>${policy}`,
    `<?x <h2>Bogus comment</h2> ?>${policy}`,
    `<!x <h2>Bogus comment</h2>${policy}`,
    `</ <h2>Bogus comment</h2>${policy}`,
    `${policy}<h2>Never closed`,
  ];
  for (const html of cases) assert.deepEqual(addHeadingAnchors(html), { html, headings: [] });
});

test("headings with no words are skipped", () => {
  const { headings } = addHeadingAnchors(`<h2> <br> </h2>${policy}`);
  assert.equal(headings.length, 3);
});

test("out-of-range character references don't throw", () => {
  const html = `<h2>Big &#9999999; and &#x110000; and &#xD800;</h2>${policy}`;
  const { headings } = addHeadingAnchors(html);
  assert.equal(headings[0]?.text, "Big � and � and �");
});

test("many unclosed headings return quickly", () => {
  const html = `${policy}${"<h2>x".repeat(20_000)}`;
  const started = performance.now();
  assert.deepEqual(addHeadingAnchors(html), { html, headings: [] });
  assert.ok(performance.now() - started < 200);
});
