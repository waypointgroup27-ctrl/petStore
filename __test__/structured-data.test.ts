// What the site tells search engines about a product (lib/structured-data.ts).
import assert from "node:assert/strict";
import test from "node:test";

import "./helpers/app-modules.ts";
import { searchProduct as product, searchVariant as variant } from "./helpers/search-product.ts";

const { gtin, productJsonLd, productTypes, sizeAndColour, variantName } =
  await import("../app/lib/structured-data.ts");

const ORIGIN = "https://shop.example";

/** As a search engine reads it: `undefined` values are left out. */
const jsonLd = (...[item, description = null]: [ReturnType<typeof product>, (string | null)?]) =>
  JSON.parse(JSON.stringify(productJsonLd(ORIGIN, item, description)));

test("a product with nothing to choose is one Product at its plain address", () => {
  const only = variant(1, { Title: "Default Title" }, { sku: "BED-1", barcode: "5060750529232" });
  const item = product({ brand: { value: "Ralph & Co" }, type: { value: '["Beds"]' } }, [only]);
  assert.deepEqual(jsonLd(item, "A bed."), {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Dog Bed",
    description: "A bed.",
    brand: { "@type": "Brand", name: "Ralph & Co" },
    category: "Beds",
    image: ["https://cdn.example/1.jpg"],
    url: `${ORIGIN}/products/dog-bed`,
    sku: "BED-1",
    gtin: "5060750529232",
    offers: {
      "@type": "Offer",
      url: `${ORIGIN}/products/dog-bed`,
      price: "9.5",
      priceCurrency: "GBP",
      availability: "https://schema.org/InStock",
    },
  });
});

test("a product with sizes is a group, with each size's own name, address, price and stock", () => {
  // Regression: only the selected size's price was given, whatever the others cost.
  const large = { price: { amount: "12.0", currencyCode: "GBP" }, availableForSale: false };
  const group = jsonLd(
    product({}, [variant(1, { Size: "Small" }), variant(2, { Size: "Large" }, large)]),
  );
  assert.equal(group["@type"], "ProductGroup");
  assert.equal(group.productGroupID, "7");
  assert.deepEqual(group.variesBy, ["https://schema.org/size"]);
  assert.equal(group.offers, undefined);
  assert.deepEqual(group.hasVariant[1], {
    "@type": "Product",
    name: "Dog Bed, Large",
    image: "https://cdn.example/1.jpg",
    size: "Large",
    sku: "2",
    offers: {
      "@type": "Offer",
      url: `${ORIGIN}/products/dog-bed?Size=Large`,
      price: "12.0",
      priceCurrency: "GBP",
      availability: "https://schema.org/OutOfStock",
    },
  });
});

test("no brand, photo, barcode or description is made up, and no variant means no data", () => {
  const spaced = variant(1, { Title: "Default Title" }, { sku: "CJY 1", barcode: "BED-1" });
  const bare = jsonLd(product({ images: { nodes: [] }, productType: "4" }, [spaced]));
  for (const name of ["brand", "image", "gtin", "description", "category", "size", "color"]) {
    assert.equal(name in bare, false, name);
  }
  assert.equal(bare.sku, "1", "Shopify's own number, because Google refuses a code with a space");
  assert.equal(productJsonLd(ORIGIN, product({}, []), null), null);
});

test("a variant's name leaves out the supplier's notes, unless two would read the same", () => {
  const noted = [
    variant(1, { Size: "Small: Pug | Dachshund", Colour: "Red" }),
    variant(2, { Size: "XL: Labrador", Colour: "Red" }),
  ];
  assert.equal(variantName(product({}, noted), noted[0]), "Dog Bed, Small");
  const alike = [variant(1, { Size: "Dog: 5kg" }), variant(2, { Size: "Dog: 9kg" })];
  assert.equal(variantName(product({}, alike), alike[1]), "Dog Bed, Dog: 9kg");
});

test("a colour needs the product's Colour field, because suppliers call other things a colour", () => {
  const rolls = variant(1, { Color: "10 rolls of bag" });
  assert.deepEqual(sizeAndColour(product({}, [rolls]), rolls), {});
  const colour = { value: '["Red","Blue","Grey","Black"]' };
  const red = variant(1, { Color: "Bright red", format: "50x40cm" });
  assert.deepEqual(sizeAndColour(product({ colour }, [red]), red), {
    size: "50x40cm",
    color: "Bright red",
  });
  const plain = variant(1, { Title: "Default Title" });
  assert.deepEqual(sizeAndColour(product({ colour }, [plain]), plain), { color: "Red/Blue/Grey" });
  const styles = [variant(1, { Style: "Red tartan" }), variant(2, { Style: "Blue check" })];
  assert.deepEqual(sizeAndColour(product({ colour }, styles), styles[0]), {}, "which one is it?");
});

test("a size is a size, whatever the supplier called the option", () => {
  // Regression: these names left the size out of what Google is told.
  const untitled = [
    variant(1, { Title: "Medium: Pug | Dachshund" }),
    variant(2, { Title: "XL: Labrador" }),
  ];
  const colour = { value: '["Brown","Blue"]' };
  assert.deepEqual(sizeAndColour(product({ colour }, untitled), untitled[0]), {
    size: "Medium",
    color: "Brown/Blue",
  });
  const sofa = variant(1, { "Accessory size": "L", Color: "Grey" });
  assert.deepEqual(sizeAndColour(product({ colour }, [sofa]), sofa), { size: "L", color: "Grey" });
});

test("only a barcode whose check digit is right counts", () => {
  for (const code of ["5060750529232", "619091590767", "0601570252952", "96385074"]) {
    assert.equal(gtin(code), code);
  }
  for (const code of ["5060750529233", "sku-1", "0000000000000", "123", "", null]) {
    assert.equal(gtin(code), null, String(code));
  }
});

test("a product's type is the shop's own, else the supplier's when it has words", () => {
  assert.deepEqual(productTypes(product({ type: { value: '["Leads","Collars"]' } })), [
    "Leads",
    "Collars",
  ]);
  assert.deepEqual(productTypes(product()), ["Nest Bed"]);
  assert.deepEqual(productTypes(product({ productType: "0" })), []);
});
