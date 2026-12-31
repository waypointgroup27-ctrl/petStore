// /google-products.xml (routes/google-products.ts): every product for sale here, in the form Google
// Merchant Center reads once a day for its free listings. Names, prices and stock are what the
// product page says, because Google compares the two.
//
// `excluded_destination` keeps every product out of paid adverts. Paying for clicks is the owner's
// decision, and they haven't made it.
import { gql } from "@shopify/hydrogen";

import { factValues } from "~/lib/listing-filters";
import { complete, escapeXml, everyPage } from "~/lib/sitemap";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";
import {
  gtin,
  idNumber,
  productTypes,
  SEARCH_FACTS_FRAGMENT,
  sizeAndColour,
  variantChoices,
  variantName,
  type SearchProduct,
} from "~/lib/structured-data";
import { variantUrl } from "~/lib/variant-url";

/** Google takes up to ten photos besides the main one. The query asks for that many and one more. */
const MAX_MORE_PHOTOS = 10;

/** Google's limit for a description. */
const MAX_DESCRIPTION = 5000;

const PRODUCT_LIST_QUERY = gql(
  `
    query ProductList($after: String) {
      products(first: 50, after: $after, sortKey: ID) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          ...SearchFacts
          vendor
          summary: metafield(namespace: "pawven", key: "summary") {
            value
          }
          benefits: metafield(namespace: "pawven", key: "benefits") {
            value
          }
          specifications: metafield(namespace: "pawven", key: "specifications") {
            value
          }
          images(first: 11) {
            nodes {
              url
            }
          }
        }
      }
    }
  `,
  [SEARCH_FACTS_FRAGMENT],
);

type Metafield = { value: string } | null;

/** A product as the query above returns it. */
export type ListedProduct = SearchProduct & {
  vendor: string;
  summary: Metafield;
  benefits: Metafield;
  specifications: Metafield;
};

/**
 * What standard UK delivery of one product costs, in pounds, by the vendor in Shopify admin. The
 * suppliers set these through Shopify Collective and can change them without telling us, and some
 * charge less for certain products or larger orders. This is the most each asked for a single
 * product, because Google accepts a price that is too high but not one that is too low. A vendor
 * missing here gets the account's own delivery price, set in Merchant Center.
 *
 * Source: this shop's own checkout rates for a Manchester address, 31 December 2026.
 */
export const DELIVERY_PRICES: ReadonlyMap<string, number> = new Map([
  ["Bark Products", 0],
  ["Best Ideas UK", 2.99],
  ["Country Barn", 0],
  ["Duke and Milo", 3.99],
  ["Great Deal Offers", 0],
  ["Hounds of Eden", 2.99],
  ["Michan Direct", 5.99],
  ["PupClub Couture", 3.95],
  ["Ralph & Co", 0],
  ["Skye & Yogi", 5],
  ["Soho Poms", 5.99],
  ["Swish Dogs", 4.99],
  ["The Artisan Dog CO", 9.99],
]);

/**
 * Every product. Throws if any part can't be read, or if there are none: Google would take a short
 * list to mean that the missing products are gone.
 */
export async function loadProductList(
  storefrontClient: CachedStorefrontClient,
): Promise<ListedProduct[]> {
  const products = await everyPage("", async (after) => {
    const { data, errors } = await storefrontClient.graphql(PRODUCT_LIST_QUERY, {
      variables: { after: after || null },
      cache: CATALOGUE_CACHE,
    });
    const { nodes, pageInfo } = complete(data?.products, errors);
    const next = pageInfo.hasNextPage ? complete(pageInfo.endCursor, undefined) : null;
    return { items: nodes, next };
  });
  if (products.length === 0) throw new Error("The Storefront API sent no products.");
  for (const { handle, variants } of products) {
    if (!variants.pageInfo.hasNextPage) continue;
    // One long product shouldn't keep every other one out of Google.
    console.error(
      `Product list: /products/${handle} has more than ${variants.nodes.length} variants; the rest are left out`,
    );
  }
  return products;
}

/**
 * The summary, benefits and details from the product page as one text. A product without them has
 * only its name: the supplier's own words can make claims that nobody has checked.
 */
function description({ title, summary, benefits, specifications }: ListedProduct): string {
  const sentences = [
    summary?.value ?? "",
    ...factValues(benefits?.value),
    ...(specifications?.value ?? "").split(/\r?\n/),
  ]
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => (/[.!?]$/.test(text) ? text : `${text}.`));
  return (sentences.join(" ") || title).slice(0, MAX_DESCRIPTION);
}

/** An element's name without Google's `g:` prefix, and its text or the elements inside it. */
type Field = readonly [name: string, content: string | null | undefined | readonly Field[]];

/** The rows for one product: one for each variant, or none without a photo, which Google needs. */
function productItems(origin: string, product: ListedProduct): Field[][] {
  const photos = product.images.nodes.map(({ url }) => url);
  const productId = idNumber(product.id);
  const several = product.variants.nodes.length > 1;
  const delivery = DELIVERY_PRICES.get(product.vendor);

  return product.variants.nodes.flatMap((variant): Field[][] => {
    const photo = variant.image?.url ?? photos[0];
    if (!photo) {
      console.error(`Product list: /products/${product.handle} has no photo, so it's left out`);
      return [];
    }
    const { amount, currencyCode } = variant.price;
    const path = several
      ? variantUrl(product, variant.selectedOptions)
      : `/products/${product.handle}`;
    const { size, color } = sizeAndColour(product, variant);
    return [
      [
        // The form Shopify's own Google app uses. Google knows a listing by it, so never change it.
        ["id", `shopify_GB_${productId}_${idNumber(variant.id)}`],
        ["title", variantName(product, variant)],
        ["description", description(product)],
        ["link", new URL(path, origin).href],
        ["image_link", photo],
        ...photos
          .filter((url) => url !== photo)
          .slice(0, MAX_MORE_PHOTOS)
          .map((url): Field => ["additional_image_link", url]),
        ["availability", variant.availableForSale ? "in_stock" : "out_of_stock"],
        ["price", `${Number(amount).toFixed(2)} ${currencyCode}`],
        ["condition", "new"],
        ["brand", product.brand?.value],
        ["gtin", gtin(variant.barcode)],
        ["item_group_id", several ? productId : null],
        ["item_group_title", several ? product.title : null],
        ...variantChoices(product, variant).map(({ name, value }): Field => [
          "variant_option",
          [
            ["name", name],
            ["value", value],
          ],
        ]),
        ["size", size],
        ["color", color],
        ...productTypes(product).map((type): Field => ["product_type", type]),
        ["excluded_destination", "Shopping_ads"],
        ["excluded_destination", "Display_ads"],
        [
          "shipping",
          delivery === undefined
            ? null
            : [
                ["country", "GB"],
                ["price", `${delivery.toFixed(2)} GBP`],
              ],
        ],
      ],
    ];
  });
}

/** Characters XML can't hold, even escaped. */
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;
const xmlText = (text: string) => escapeXml(text.replace(NOT_XML, "").trim());

/** An element, or nothing when it's empty. */
function fieldXml([name, content]: Field): string {
  const inside =
    content && typeof content !== "string"
      ? content.map(fieldXml).join("")
      : xmlText(content ?? "");
  return inside && `<g:${name}>${inside}</g:${name}>`;
}

/** The products as Google's product XML (RSS 2.0 with its `g:` names), with full URLs on `origin`. */
export function productListXml(origin: string, products: readonly ListedProduct[]): string {
  const items = products
    .flatMap((product) => productItems(origin, product))
    .map((fields) => `<item>${fields.map(fieldXml).join("")}</item>\n`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>Products</title>
<link>${escapeXml(origin)}/</link>
<description>Every product for sale</description>
${items.join("")}</channel>
</rss>
`;
}
