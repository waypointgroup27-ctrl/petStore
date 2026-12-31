// A product as Google's product list and the structured data read it, for their tests.
import type { ListedProduct } from "../../app/lib/product-list.ts";

type Variant = ListedProduct["variants"]["nodes"][number];

export function searchVariant(
  id: number,
  options: Record<string, string>,
  fields: Partial<Variant> = {},
): Variant {
  return {
    id: `gid://shopify/ProductVariant/${id}`,
    sku: null,
    barcode: null,
    availableForSale: true,
    price: { amount: "9.5", currencyCode: "GBP" },
    selectedOptions: Object.entries(options).map(([name, value]) => ({ name, value })),
    image: null,
    ...fields,
  };
}

/** The options are worked out from the variants, as Shopify's are. */
export function searchProduct(
  fields: Partial<ListedProduct> = {},
  variants: Variant[] = [searchVariant(1, { Title: "Default Title" })],
): ListedProduct {
  const values = new Map<string, Set<string>>();
  for (const { name, value } of variants.flatMap(({ selectedOptions }) => selectedOptions)) {
    values.set(name, (values.get(name) ?? new Set()).add(value));
  }
  return {
    id: "gid://shopify/Product/7",
    handle: "dog-bed",
    title: "Dog Bed",
    productType: "Nest Bed",
    vendor: "Somebody",
    brand: null,
    type: null,
    colour: null,
    summary: null,
    benefits: null,
    specifications: null,
    images: { nodes: [{ url: "https://cdn.example/1.jpg" }] },
    options: [...values].map(([name, names]) => ({
      name,
      optionValues: [...names].map((value) => ({ name: value })),
    })),
    variants: { nodes: variants, pageInfo: { hasNextPage: false } },
    ...fields,
  };
}
