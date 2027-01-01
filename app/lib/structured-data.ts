// What the site tells search engines about a product in schema.org terms (JSON-LD, drawn by
// components/JsonLd.tsx), with every size's price and stock. Google's product list
// (lib/product-list.ts) names and describes variants with the same functions, because Google
// compares the two. Loaders call these, so none of it is in the browser's JavaScript. The shop's own
// data and breadcrumbs, which components build, are in lib/seo.ts.
//
// It states only what Shopify admin has. There are no ratings, reviews, returns or delivery times:
// none of them is ours to state.
import { gql } from "@shopify/hydrogen";

import { factValues } from "~/lib/listing-filters";
import { optionLabel } from "~/lib/option-label";
import { readableLabel } from "~/lib/product-card-data";
import { absoluteUrl } from "~/lib/seo";
import { variantUrl } from "~/lib/variant-url";

const CONTEXT = "https://schema.org";

/** The product's facts that search engines read. The `custom` fields are the shop's filters too. */
export const SEARCH_FACTS_FRAGMENT = /* @__PURE__ */ gql(`
  fragment SearchFacts on Product {
    id
    handle
    title
    productType
    brand: metafield(namespace: "custom", key: "brand") {
      value
    }
    type: metafield(namespace: "custom", key: "type") {
      value
    }
    colour: metafield(namespace: "custom", key: "colour") {
      value
    }
    options {
      name
      optionValues {
        name
      }
    }
    variants(first: 50) {
      nodes {
        id
        sku
        barcode
        availableForSale
        price {
          amount
          currencyCode
        }
        selectedOptions {
          name
          value
        }
        image {
          url
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`);

type Metafield = { value: string } | null;

export type SearchVariant = {
  id: string;
  sku: string | null;
  barcode: string | null;
  availableForSale: boolean;
  price: { amount: string; currencyCode: string };
  selectedOptions: readonly { name: string; value: string }[];
  image: { url: string } | null;
};

/** A product as `SEARCH_FACTS_FRAGMENT` returns it, with its photos. */
export type SearchProduct = {
  id: string;
  handle: string;
  title: string;
  productType: string;
  brand: Metafield;
  type: Metafield;
  colour: Metafield;
  images: { nodes: readonly { url: string }[] };
  options: readonly { name: string; optionValues: readonly { name: string }[] }[];
  variants: { nodes: readonly SearchVariant[]; pageInfo: { hasNextPage: boolean } };
};

/** The number at the end of a Storefront API ID (`gid://shopify/Product/1`). */
export const idNumber = (id: string) => id.split("/").at(-1) ?? id;

/** What it is ("Beds"): the shop's own Type, else the supplier's when it has words. */
export function productTypes({ type, productType }: SearchProduct): string[] {
  const types = factValues(type?.value);
  if (types.length > 0) return types;
  const supplierType = readableLabel(productType);
  return supplierType ? [supplierType] : [];
}

/**
 * An option's value without the supplier's notes after a colon ("Small: Pug | Dachshund" and
 * "S:65*52*18cm"), unless another value would then read the same.
 */
function shortValue({ options }: SearchProduct, name: string, value: string): string {
  const start = (text: string) => text.split(":")[0].trim();
  const values = options.find((option) => option.name === name)?.optionValues ?? [];
  const alike = values.filter((other) => start(other.name) === start(value));
  return start(value) && alike.length <= 1 ? start(value) : value.trim();
}

/** The name shoppers see for a product's option. `name` is the supplier's. */
function labelOf({ options }: SearchProduct, name: string): string {
  return optionLabel(name, options.find((option) => option.name === name)?.optionValues ?? []);
}

/**
 * What was chosen for each option that gives a choice: those with two or more values. Each has the
 * option's name as shoppers see it.
 */
export function variantChoices(product: SearchProduct, variant: SearchVariant) {
  const choices = new Set(
    product.options.filter((option) => option.optionValues.length > 1).map(({ name }) => name),
  );
  return variant.selectedOptions
    .filter(({ name }) => choices.has(name))
    .map(({ name, value }) => ({
      name: labelOf(product, name),
      value: shortValue(product, name, value),
    }));
}

/** One variant's name: the product's, then what was chosen ("Tweed Dog Bed, Small"). */
export function variantName(product: SearchProduct, variant: SearchVariant): string {
  return [product.title, ...variantChoices(product, variant).map(({ value }) => value)].join(", ");
}

/** What the option for size and the one for colour are called, by the names shoppers see. */
const SIZE_OPTIONS = new Set(["size", "format", "choose your fit"]);
const COLOUR_OPTIONS = new Set(["colour"]);

/** The most colours Google takes for one item. */
const MAX_COLOURS = 3;

const isOneOf = (names: ReadonlySet<string>, name: string) => names.has(name.trim().toLowerCase());

/**
 * A variant's size and colour. Some suppliers call any choice a colour ("Color: 10 rolls of bag"),
 * so there's a colour only when the product's Colour field in admin is filled in. Without an option
 * for it, that field is the colour, unless it lists several and the variant may be just one of them
 * ("Style: Red Tartan").
 */
export function sizeAndColour(
  product: SearchProduct,
  variant: SearchVariant,
): { size?: string; color?: string } {
  const chosen = (names: ReadonlySet<string>) => {
    const option = variant.selectedOptions.find(({ name }) =>
      isOneOf(names, labelOf(product, name)),
    );
    return option && shortValue(product, option.name, option.value);
  };
  const colours = factValues(product.colour?.value);
  const allOfThem =
    colours.length === 1 ||
    variantChoices(product, variant).every(({ name }) => isOneOf(SIZE_OPTIONS, name));
  const size = chosen(SIZE_OPTIONS);
  const colour =
    colours.length > 0
      ? (chosen(COLOUR_OPTIONS) ?? (allOfThem ? colours.slice(0, MAX_COLOURS).join("/") : ""))
      : "";
  return { ...(size && { size }), ...(colour && { color: colour }) };
}

/**
 * The barcode when it's a real one (a GTIN), else null. Suppliers can type anything in that field,
 * and Google turns away a product whose code is wrong. The last digit is a check on the others:
 * from the right, they count three times and once in turn, and all of it adds up to a multiple of
 * ten.
 */
export function gtin(barcode: string | null | undefined): string | null {
  const code = barcode?.trim() ?? "";
  if (!/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return null;
  const sum = [...code]
    .reverse()
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return sum % 10 === 0 ? code : null;
}

/**
 * A product: one `Product` with its offer, or, when there's a choice to make, a `ProductGroup` with
 * a `Product` for each variant, so a search result can show the price and stock of each size. Null
 * for a product with no variant to give a price.
 */
export function productJsonLd(
  origin: string,
  product: SearchProduct,
  description: string | null,
): Record<string, unknown> | null {
  const variants = product.variants.nodes;
  if (variants.length === 0) return null;
  const url = absoluteUrl(origin, `/products/${product.handle}`);
  const photos = product.images.nodes.map((image) => image.url);
  const brand = product.brand?.value.trim();

  const about = {
    name: product.title,
    description: description || undefined,
    brand: brand ? { "@type": "Brand", name: brand } : undefined,
    category: productTypes(product)[0],
    image: photos.length > 0 ? photos : undefined,
    url,
  };
  const details = (variant: SearchVariant, variantAddress: string) => ({
    ...sizeAndColour(product, variant),
    // Google wants a code for each variant and refuses one with a space in it, as a few of the
    // suppliers' have. Shopify's own number for the variant stands in.
    sku: variant.sku && !/\s/.test(variant.sku) ? variant.sku : idNumber(variant.id),
    gtin: gtin(variant.barcode) ?? undefined,
    offers: {
      "@type": "Offer",
      url: variantAddress,
      price: variant.price.amount,
      priceCurrency: variant.price.currencyCode,
      availability: `${CONTEXT}/${variant.availableForSale ? "InStock" : "OutOfStock"}`,
    },
  });

  if (variants.length === 1) {
    return { "@context": CONTEXT, "@type": "Product", ...about, ...details(variants[0], url) };
  }

  const facts = variants.map((variant) => sizeAndColour(product, variant));
  const variesBy = (["size", "color"] as const)
    .filter((fact) => new Set(facts.map((each) => each[fact])).size > 1)
    .map((fact) => `${CONTEXT}/${fact}`);
  return {
    "@context": CONTEXT,
    "@type": "ProductGroup",
    ...about,
    productGroupID: idNumber(product.id),
    variesBy: variesBy.length > 0 ? variesBy : undefined,
    hasVariant: variants.map((variant) => ({
      "@type": "Product",
      name: variantName(product, variant),
      image: variant.image?.url ?? photos[0],
      ...details(variant, absoluteUrl(origin, variantUrl(product, variant.selectedOptions))),
    })),
  };
}
