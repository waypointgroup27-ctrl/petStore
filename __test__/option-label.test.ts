// What shoppers see above a product's choices (lib/option-label.ts).
import assert from "node:assert/strict";
import test from "node:test";

import { optionLabel } from "../app/lib/option-label.ts";

const values = (...names: string[]) => names.map((name) => ({ name }));

test("an option its supplier never named is a size when every value is one", () => {
  // Regression: these beds said "Title: Medium".
  assert.equal(
    optionLabel("Title", values("Medium: Pug | French Bulldog", "Large: Staffie", "XL: Labrador")),
    "Size",
  );
  for (const size of ["XS", "XXXS", "2XL", "S", "XSmall", "Extra Small", "Extra-large", "medium"]) {
    assert.equal(optionLabel("Title", values(size)), "Size", size);
  }
});

test("an option its supplier never named isn't called a size on a guess", () => {
  for (const names of [
    ["Red", "Blue"],
    ["Small", "Blue"],
    ["Medium Blue"],
    ["S-hook"],
    ["Mint"],
    ["Default Title"],
    [],
  ]) {
    assert.equal(optionLabel("Title", values(...names)), "Option", names.join());
  }
});

test("a supplier's odd or American name is put right", () => {
  assert.equal(optionLabel("Accessory size", values("M", "L")), "Size");
  assert.equal(optionLabel("Color", values("Grey")), "Colour");
  assert.equal(optionLabel("COLOR", values("Grey")), "Colour");
  assert.equal(optionLabel("Trim color", values("Grey")), "Trim colour");
});

test("any other name is left as it is", () => {
  for (const name of ["Size", "Colour", "Pack Size", "Choose Your Fit", "Colorado"]) {
    assert.equal(optionLabel(name, values("One")), name);
  }
});
