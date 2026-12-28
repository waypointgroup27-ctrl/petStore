// Quick add for products with options (`components/QuickAddSheet.tsx`): where the options come
// from, checking that answer, and finding the variant the shopper's choices point to. Titles,
// options and prices are the product's own in Shopify admin.
import type { MoneyV2 } from "@shopify/hydrogen";

import { isImage, isMoney, isRecord } from "~/lib/product-card-data";

export type QuickAddPhoto = {
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
};

export type QuickAddVariant = {
  id: string;
  availableForSale: boolean;
  price: MoneyV2;
  selectedOptions: { name: string; value: string }[];
  /** The URL of its photo, which is one of the product's `photos`. */
  photo: string | null;
};

export type QuickAddOptions = {
  options: { name: string; optionValues: { name: string }[] }[];
  variants: QuickAddVariant[];
  photos: QuickAddPhoto[];
};

/** The shopper's choice for each option, by option name. */
export type QuickAddChoices = Readonly<Record<string, string>>;

/** The sheet's element id. */
export const QUICK_ADD_SHEET_ID = "quick-add-sheet";

/** The resource route with one product's options (`routes/api.quick-add.ts`). */
export function quickAddEndpoint(handle: string): string {
  return `/api/quick-add/${encodeURIComponent(handle)}`;
}

function isListOf(value: unknown, check: (item: Record<string, unknown>) => boolean): boolean {
  return Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
}

function isQuickAddOptions(value: unknown): value is QuickAddOptions {
  return (
    isRecord(value) &&
    isListOf(
      value.options,
      (option) =>
        typeof option.name === "string" &&
        isListOf(option.optionValues, ({ name }) => typeof name === "string"),
    ) &&
    isListOf(
      value.variants,
      (variant) =>
        typeof variant.id === "string" &&
        typeof variant.availableForSale === "boolean" &&
        isMoney(variant.price) &&
        (variant.photo === null || typeof variant.photo === "string") &&
        isListOf(
          variant.selectedOptions,
          ({ name, value: choice }) => typeof name === "string" && typeof choice === "string",
        ),
    ) &&
    isListOf(value.photos, isImage)
  );
}

/**
 * Whether a handle from the URL could be a product's. Looser than a-z, 0-9 and hyphens, because
 * suppliers' titles put characters such as "™" in handles.
 */
export function isProductHandle(handle: string): boolean {
  return /^[^\s/\\?#"'<>]{1,255}$/u.test(handle);
}

/** The product as the endpoint's query returns it. */
type QuickAddProduct = {
  options: QuickAddOptions["options"];
  images: { nodes: QuickAddPhoto[] };
  variants: {
    pageInfo: { hasNextPage: boolean };
    nodes: (Omit<QuickAddVariant, "photo"> & { image: QuickAddPhoto | null })[];
  };
};

/**
 * The endpoint's answer for a product. With some variants missing, an option could wrongly look
 * unavailable, so then it lists none, and the sheet sends the shopper to the product page.
 * A variant's photo can be past the first few of the product's, so it's added when it's missing.
 */
export function quickAddAnswer({ options, images, variants }: QuickAddProduct): QuickAddOptions {
  if (variants.pageInfo.hasNextPage) return { options: [], variants: [], photos: [] };
  const photos = new Map(images.nodes.map((image) => [image.url, image]));
  for (const { image } of variants.nodes) if (image) photos.set(image.url, image);
  return {
    options,
    variants: variants.nodes.map(({ image, ...variant }) => ({
      ...variant,
      photo: image?.url ?? null,
    })),
    photos: [...photos.values()],
  };
}

/** The endpoint's JSON, checked, or `null` when it isn't a product someone can choose from. */
export function readQuickAddOptions(value: unknown): QuickAddOptions | null {
  return isQuickAddOptions(value) && value.variants.length > 0 ? value : null;
}

/** The variant that matches every choice, or `null` when the shop doesn't make it. */
export function findVariant(
  variants: readonly QuickAddVariant[],
  choices: QuickAddChoices,
): QuickAddVariant | null {
  return (
    variants.find((variant) =>
      variant.selectedOptions.every(({ name, value }) => choices[name] === value),
    ) ?? null
  );
}

/** What's chosen when the sheet opens: the first variant in stock, as on the product page. */
export function initialChoices(variants: readonly QuickAddVariant[]): QuickAddChoices {
  const variant = variants.find((candidate) => candidate.availableForSale) ?? variants[0];
  return Object.fromEntries(
    (variant?.selectedOptions ?? []).map(({ name, value }) => [name, value]),
  );
}
