// Tests for `lib/design.ts`: matching admin, form and cookie values to known design options,
// the preview cookie, and the fallbacks for missing or tampered values.
import assert from "node:assert/strict";
import test from "node:test";

import {
  BODY_FONTS,
  clearDesignCookie,
  DESIGN_COOKIE,
  DESIGN_OPTIONS,
  designFromCookie,
  designFromForm,
  FALLBACK_DESIGN,
  fontFamilies,
  HEADING_FONTS,
  mergeDesign,
  optionLabel,
  resolveDesign,
  schemeTone,
  serializeDesignCookie,
  type DesignField,
  type DesignSettings,
} from "../app/lib/design.ts";

const FIELDS: readonly DesignField[] = ["scheme", "logoFont", "headingFont", "bodyFont", "hero"];

/** Store defaults that differ from FALLBACK_DESIGN in every field, so a test can tell them apart. */
const STORE_DEFAULTS: DesignSettings = {
  scheme: "sage",
  logoFont: "fraunces",
  headingFont: "lora",
  bodyFont: "inter",
  hero: "arch",
};

/** Merges one raw value, as admin, a form or a cookie would supply it, into `base`. */
function withField(field: DesignField, raw: unknown, base = STORE_DEFAULTS) {
  return mergeDesign(base, (read) => (read === field ? raw : undefined));
}

/** A Cookie request header holding `params`, encoded the way serializeDesignCookie writes them. */
function previewCookie(params: Record<string, string> | string[][]) {
  return `${DESIGN_COOKIE}=${encodeURIComponent(new URLSearchParams(params).toString())}`;
}

/** The Cookie header a browser sends back after it receives this Set-Cookie value. */
function sentBack(setCookie: string) {
  return setCookie.split(";")[0];
}

function attributes(setCookie: string) {
  return setCookie
    .split(";")
    .slice(1)
    .map((attribute) => attribute.trim());
}

test("offers options for exactly the five design fields", () => {
  assert.deepEqual(Object.keys(DESIGN_OPTIONS), FIELDS);
});

test("falls back to clay, Plus Jakarta Sans, DM Sans, Figtree and the split hero", () => {
  assert.deepEqual(FALLBACK_DESIGN, {
    scheme: "clay",
    logoFont: "plus-jakarta-sans",
    headingFont: "dm-sans",
    bodyFont: "figtree",
    hero: "split",
  });
  // Each fallback value is a real option: merging it replaces the (different) store default.
  for (const field of FIELDS) {
    assert.equal(withField(field, FALLBACK_DESIGN[field])[field], FALLBACK_DESIGN[field], field);
  }
});

test("accepts every option by its id and by its admin label", () => {
  // README: an option's id is its label in lowercase with hyphens, and admin stores the label.
  for (const field of FIELDS) {
    const options: readonly { id: string; label: string }[] = DESIGN_OPTIONS[field];
    for (const { id, label } of options) {
      assert.equal(withField(field, id)[field], id, `${field} id ${id}`);
      assert.equal(withField(field, label)[field], id, `${field} label ${label}`);
    }
  }
});

test("matches labels whatever their case, spacing and surrounding punctuation", () => {
  assert.equal(withField("scheme", "  WARM natural ").scheme, "warm-natural");
  assert.equal(withField("scheme", "“Noir”").scheme, "noir");
  assert.equal(withField("hero", "Shop By Pet").hero, "shop-by-pet");
  assert.equal(withField("hero", " two DOORS ").hero, "two-doors");
  assert.equal(withField("bodyFont", "source sans 3.").bodyFont, "source-sans-3");
});

test("keeps the base value for unknown, empty and non-string values", () => {
  for (const raw of [
    "neon",
    "clay-2",
    "",
    "   ",
    "<script>",
    "__proto__",
    "constructor",
    "toString",
    42,
    true,
    null,
    undefined,
    ["noir"],
    { id: "noir" },
    new File(["noir"], "noir"),
  ]) {
    assert.deepEqual(withField("scheme", raw), STORE_DEFAULTS, String(raw));
  }
});

test("accepts values up to 64 characters and ignores longer ones", () => {
  assert.equal(withField("scheme", "noir".padEnd(64)).scheme, "noir");
  assert.equal(withField("scheme", "noir".padEnd(65)).scheme, STORE_DEFAULTS.scheme);
  assert.equal(withField("scheme", "n".repeat(100_000)).scheme, STORE_DEFAULTS.scheme);
});

test("refuses an option that belongs to a different field", () => {
  const crossed: Record<DesignField, string> = {
    scheme: "split",
    logoFont: "lora",
    headingFont: "inter",
    bodyFont: "epilogue",
    hero: "clay",
  };
  assert.deepEqual(
    mergeDesign(STORE_DEFAULTS, (field) => crossed[field]),
    STORE_DEFAULTS,
  );
});

test("never changes the base it merges into, which is shared across requests", () => {
  // Frozen, so writing to it would throw (modules run in strict mode).
  const base = Object.freeze({ ...STORE_DEFAULTS });
  const merged = mergeDesign(base, (field) => FALLBACK_DESIGN[field]);

  assert.deepEqual(merged, FALLBACK_DESIGN);
  assert.deepEqual(base, STORE_DEFAULTS);

  withField("scheme", "noir", FALLBACK_DESIGN);
  assert.equal(FALLBACK_DESIGN.scheme, "clay");
});

test("a submitted form sets the fields it holds and keeps the base for the rest", () => {
  const form = new FormData();
  form.set("scheme", "noir");
  form.set("hero", "Full-bleed");
  form.set("headingFont", "not-a-font");
  form.set("bodyFont", new File(["inter"], "inter"));
  form.set("redirectTo", "/settings");

  assert.deepEqual(designFromForm(form, STORE_DEFAULTS), {
    ...STORE_DEFAULTS,
    scheme: "noir",
    hero: "full-bleed",
  });
});

test("ignores keys outside the five fields, including prototype keys", () => {
  // Entries, not an object literal: `{ __proto__: … }` would set a prototype, not a key.
  const hostile = [
    ["__proto__", "polluted"],
    ["constructor", "noir"],
    ["polluted", "yes"],
  ];
  const form = new FormData();
  for (const [key, value] of hostile) form.append(key, value);
  const fromForm = designFromForm(form, STORE_DEFAULTS);
  const fromCookie = designFromCookie(
    previewCookie([...hostile, ["scheme", "noir"]]),
    STORE_DEFAULTS,
  );

  assert.deepEqual(fromForm, STORE_DEFAULTS);
  assert.deepEqual(fromCookie, { ...STORE_DEFAULTS, scheme: "noir" });
  assert.ok(fromCookie);
  for (const result of [fromForm, fromCookie]) {
    assert.deepEqual(Object.keys(result), FIELDS);
    assert.equal(Object.getPrototypeOf(result), Object.prototype);
  }
  assert.equal("polluted" in {}, false);
});

test("a preview cookie reads back as the settings it was written from", () => {
  for (const field of FIELDS) {
    const options: readonly { id: string }[] = DESIGN_OPTIONS[field];
    for (const { id } of options) {
      const settings = withField(field, id, FALLBACK_DESIGN);
      const cookie = sentBack(serializeDesignCookie(settings, true));
      assert.deepEqual(designFromCookie(cookie, STORE_DEFAULTS), settings, `${field} ${id}`);
    }
  }
});

test("writes a site-wide, one-year, SameSite=Lax, HttpOnly cookie that is Secure only over HTTPS", () => {
  const secure = serializeDesignCookie(FALLBACK_DESIGN, true);
  const insecure = serializeDesignCookie(FALLBACK_DESIGN, false);

  assert.ok(secure.startsWith(`${DESIGN_COOKIE}=`));
  for (const setCookie of [secure, insecure]) {
    for (const attribute of ["Path=/", "Max-Age=31536000", "SameSite=Lax", "HttpOnly"]) {
      assert.ok(attributes(setCookie).includes(attribute), `${attribute} in ${setCookie}`);
    }
  }
  assert.ok(attributes(secure).includes("Secure"));
  assert.ok(!attributes(insecure).includes("Secure"));
});

test("clearing the cookie expires it on the same path, and the empty value isn't a preview", () => {
  for (const secure of [true, false]) {
    const cleared = clearDesignCookie(secure);
    assert.equal(sentBack(cleared), `${DESIGN_COOKIE}=`);
    assert.ok(attributes(cleared).includes("Max-Age=0"));
    assert.ok(attributes(cleared).includes("Path=/"));
    assert.ok(attributes(cleared).includes("HttpOnly"));
    assert.equal(attributes(cleared).includes("Secure"), secure);
    assert.equal(resolveDesign(STORE_DEFAULTS, sentBack(cleared)).previewing, false);
  }
});

test("without a preview cookie, a request renders the store defaults", () => {
  for (const header of [null, "", "cart=abc; _shopify_y=123", `${DESIGN_COOKIE}=`, DESIGN_COOKIE]) {
    assert.deepEqual(
      resolveDesign(STORE_DEFAULTS, header),
      { current: STORE_DEFAULTS, storeDefaults: STORE_DEFAULTS, previewing: false },
      String(header),
    );
  }
});

test("a preview overrides only the fields it sets; the rest come from the store defaults", () => {
  assert.deepEqual(resolveDesign(STORE_DEFAULTS, previewCookie({ scheme: "noir" })), {
    current: { ...STORE_DEFAULTS, scheme: "noir" },
    storeDefaults: STORE_DEFAULTS,
    previewing: true,
  });
});

test("finds the preview cookie among others, with or without spaces", () => {
  const cookie = previewCookie({ hero: "editorial" });
  for (const header of [`a=1; ${cookie}; b=2`, `a=1;${cookie}`, `${cookie};b=2`]) {
    assert.equal(resolveDesign(STORE_DEFAULTS, header).current.hero, "editorial", header);
  }
});

test("reads the whole cookie value even when it holds unencoded '=' and '&'", () => {
  assert.deepEqual(designFromCookie(`${DESIGN_COOKIE}=scheme=noir&hero=arch`, FALLBACK_DESIGN), {
    ...FALLBACK_DESIGN,
    scheme: "noir",
    hero: "arch",
  });
});

test("ignores cookies whose names only resemble the preview cookie", () => {
  const value = previewCookie({ scheme: "noir" }).slice(DESIGN_COOKIE.length);
  for (const name of [`x${DESIGN_COOKIE}`, `${DESIGN_COOKIE}_old`, DESIGN_COOKIE.toUpperCase()]) {
    assert.equal(resolveDesign(STORE_DEFAULTS, `${name}${value}`).previewing, false, name);
  }
});

test("a cookie that can't be decoded is ignored instead of throwing", () => {
  for (const value of ["%", "%E0%A4%A", "scheme%3Dnoir%"]) {
    const header = `${DESIGN_COOKIE}=${value}`;
    assert.equal(designFromCookie(header, STORE_DEFAULTS), null, value);
    assert.equal(resolveDesign(STORE_DEFAULTS, header).previewing, false, value);
  }
});

test("a tampered cookie renders the store defaults but stays a preview, so it can be reset", () => {
  for (const header of [
    `${DESIGN_COOKIE}=garbage`,
    previewCookie({ scheme: "<script>", hero: "x".repeat(10_000), logoFont: "" }),
    `${DESIGN_COOKIE}=${"a".repeat(100_000)}`,
  ]) {
    assert.deepEqual(
      resolveDesign(STORE_DEFAULTS, header),
      { current: STORE_DEFAULTS, storeDefaults: STORE_DEFAULTS, previewing: true },
      header.slice(0, 40),
    );
  }
});

test("names an option by its label", () => {
  assert.equal(optionLabel("scheme", "warm-natural"), "Warm Natural");
  assert.equal(optionLabel("hero", "shop-by-pet"), "Shop by pet");
  assert.equal(optionLabel("bodyFont", "source-sans-3"), "Source Sans 3");
});

test("reports a dark tone for dark schemes and a light tone for light ones", () => {
  assert.equal(schemeTone(FALLBACK_DESIGN.scheme), "light");
  assert.equal(schemeTone("warm-natural"), "light");
  assert.equal(schemeTone("midnight"), "dark");
  assert.equal(schemeTone("noir"), "dark");
});

test("gives the fallback design's heading and body font stacks", () => {
  assert.deepEqual(fontFamilies(FALLBACK_DESIGN), {
    heading: '"DM Sans Variable", ui-sans-serif, system-ui, sans-serif',
    body: '"Figtree Variable", ui-sans-serif, system-ui, sans-serif',
  });
});

test("each font's stack starts with its own web font and ends in a matching generic family", () => {
  for (const font of HEADING_FONTS) {
    const { heading } = fontFamilies(withField("headingFont", font.id));
    assert.ok(heading.startsWith(`"${font.label} Variable", `), heading);
    assert.ok(heading.endsWith(font.group === "serif" ? ", serif" : ", sans-serif"), heading);
  }
  for (const font of BODY_FONTS) {
    const { body } = fontFamilies(withField("bodyFont", font.id));
    assert.ok(body.startsWith(`"${font.label} Variable", `), body);
    assert.ok(body.endsWith(font.group === "serif" ? ", serif" : ", sans-serif"), body);
  }
});
