// Tests for `lib/summary.ts`: the short product summary under the price and in meta descriptions.
// The examples are from the shop's own supplier descriptions.
import assert from "node:assert/strict";
import test from "node:test";

import { summariseText } from "../app/lib/summary.ts";

test("text that fits is returned whole, with no ellipsis", () => {
  assert.equal(
    summariseText("Details Material: Metal, plastic Suitable for: Dogs, cats", 30),
    "Details Material: Metal, plastic Suitable for: Dogs, cats",
  );
  assert.equal(summariseText("One two three", 3), "One two three");
  assert.equal(summariseText("Soft, warm and washable.", 30), "Soft, warm and washable.");
});

test("text that's cut ends in an ellipsis", () => {
  assert.equal(summariseText("One two three four", 3), "One two three…");
});

test("a cut never leaves punctuation dangling before the ellipsis", () => {
  assert.equal(summariseText("Soft, warm, washable", 2), "Soft, warm…");
  assert.equal(summariseText("Bed, backpack — all in one", 3), "Bed, backpack…");
  assert.equal(summariseText("Beds & blankets", 2), "Beds…");
  assert.equal(summariseText("Built to last. Made in Yorkshire", 3), "Built to last…");
  assert.equal(summariseText("Wait for it… here it is", 3), "Wait for it…");
  // A closing bracket or quote belongs to the words before it.
  assert.equal(summariseText("Dogs (up to 15kg) love it", 4), "Dogs (up to 15kg)…");
});

test("sentences that lost the break between them get a space back", () => {
  assert.equal(
    summariseText("🐾 Your dog's bed — all in one.The BarkPack folds up.", 30),
    "🐾 Your dog's bed — all in one. The BarkPack folds up.",
  );
  assert.equal(
    summariseText("Will it fit my dog?Bed size: 90cm", 30),
    "Will it fit my dog? Bed size: 90cm",
  );
  assert.equal(
    summariseText("Choose the right size.CARE: wipe clean", 30),
    "Choose the right size. CARE: wipe clean",
  );
  assert.equal(
    summariseText("Handmade in the UK.Made to last", 30),
    "Handmade in the UK. Made to last",
  );
  assert.equal(
    summariseText("Dogs up to 15kg.✅ Money-back guarantee", 30),
    "Dogs up to 15kg. ✅ Money-back guarantee",
  );
  assert.equal(summariseText("Wash cool (30°C).Dry flat", 30), "Wash cool (30°C). Dry flat");
  assert.equal(summariseText("“Our best yet.”The new range", 30), "“Our best yet.” The new range");
});

test("the space it puts back counts towards the word limit", () => {
  assert.equal(summariseText("All in one.The BarkPack folds", 4), "All in one. The…");
});

test("numbers, initials and addresses keep their full stops", () => {
  for (const text of [
    "A 1.5L bowl, 3.2L tank and 2.5cm lead",
    "Size 11.8x6.8x5.5CM",
    "Made in the U.S.A",
    "Read more at www.Example.Com/Dogs.Html today",
    "See https://Example.Com/Beds?Size=L.Large first",
    "Write to Hello@Example.Com",
    "Find us at skyeandyogi.com",
    "Ages 5+ e.g. puppies",
    "BarkPack and PupClub",
  ]) {
    assert.equal(summariseText(text, 30), text);
  }
});

test("spaces, tabs and line breaks become one space", () => {
  assert.equal(summariseText("  Soft\u00a0and\n\n warm\t bed ", 30), "Soft and warm bed");
});

test("nothing in, nothing out", () => {
  assert.equal(summariseText("", 30), "");
  assert.equal(summariseText(" \n ", 30), "");
});
