// What search engines and link previews read about a page. `pageMeta` builds its title,
// description, canonical link, Open Graph and Twitter tags for the route's `meta` function; the
// rest is the parts of its structured data (components/JsonLd.tsx) that need testing.
//
// The words come from Shopify admin first: the "Search engine listing" on a product, collection or
// page, then its own text (`metaDescription` in lib/meta-description.ts). The fallbacks are in each
// route.
import type { MetaDescriptor } from "react-router";

import { imageAtWidth, largestWidth, type SourceSize } from "~/lib/image";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

/** `matches[0]` in a `meta` function: the root loader's shop name and the origin it was asked on. */
type RootMatch =
  | { loaderData?: { origin?: string; shopInfo?: { name: string } | null } | null }
  | null
  | undefined;

type ShareImage = SourceSize & { url: string; altText?: string | null };

type PageMetaInput = {
  rootMatch: RootMatch;
  /** The page's own name. The shop's name is added to it, unless it's already there. */
  title: string;
  /** A whole title, used as written: the one from admin's search engine listing, say. */
  seoTitle?: string | null;
  /** From `metaDescription` in the loader, else only facts: the page's name and the shop's, say. */
  description: string;
  /**
   * The page's one clean path, from its record's handle, not the requested URL: variants,
   * filters, sorts and `?after=` pages all name it as their canonical page. Leave it out for a page
   * robots.txt keeps crawlers off (routes/robots.ts): it then gets no canonical or sharing tags.
   */
  path?: string;
  /** A picture from the page itself. */
  image?: ShareImage | null;
  type?: "website" | "product";
};

/** Wide enough for the large preview card on every network. */
const SHARE_IMAGE_WIDTH = 1200;

/**
 * The tags for a page that loaded. When its loader threw, the route's `meta` returns `[]` instead:
 * the error boundary renders its own `<title>`, and an error page must not name a canonical page
 * or offer itself for sharing.
 */
export function pageMeta({
  rootMatch,
  title,
  seoTitle,
  description,
  path,
  image,
  type = "website",
}: PageMetaInput): MetaDescriptor[] {
  const shopName = getShopNameFromRootMatch(rootMatch);
  const origin = rootMatch?.loaderData?.origin;
  const fullTitle = tidySpaces(seoTitle);
  const tags: MetaDescriptor[] = [
    { title: fullTitle || formatPageTitle(title, shopName) },
    { name: "description", content: description },
  ];
  if (!path || !origin) return tags;

  const url = absoluteUrl(origin, path);
  return [
    ...tags,
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:site_name", content: shopName },
    { property: "og:locale", content: "en_GB" },
    { property: "og:type", content: type },
    { property: "og:url", content: url },
    { property: "og:title", content: fullTitle || title },
    { property: "og:description", content: description },
    // Twitter (X) reads the title, description and image from the Open Graph tags.
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    ...(image ? imageTags(image) : []),
  ];
}

/**
 * The whole photo, not a crop: each network cuts it to its own shape. A photo with no alt text in
 * admin gets no alt tag, rather than a title that doesn't describe it.
 */
function imageTags(image: ShareImage): MetaDescriptor[] {
  const tags: MetaDescriptor[] = [
    { property: "og:image", content: imageAtWidth(image.url, SHARE_IMAGE_WIDTH, undefined, image) },
  ];
  if (image.width && image.height) {
    const width = Math.min(SHARE_IMAGE_WIDTH, largestWidth(image));
    const height = Math.round((width * image.height) / image.width);
    tags.push(
      { property: "og:image:width", content: String(width) },
      { property: "og:image:height", content: String(height) },
    );
  }
  const alt = tidySpaces(image.altText);
  if (alt) {
    tags.push(
      { property: "og:image:alt", content: alt },
      { name: "twitter:image:alt", content: alt },
    );
  }
  return tags;
}

function tidySpaces(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Dogs and Cats hold products for both pets, so their first product can show the wrong one: a puppy
 * on Cats.
 */
const MIXED_COLLECTIONS = new Set(["dogs", "cats"]);

/**
 * The picture for sharing a collection: its own from admin, else its first product's. Dogs and Cats
 * have none until they have their own.
 */
export function collectionShareImage(
  collection: { handle: string; image?: ShareImage | null },
  firstProductImage: ShareImage | null | undefined,
): ShareImage | null {
  if (collection.image) return collection.image;
  return MIXED_COLLECTIONS.has(collection.handle) ? null : (firstProductImage ?? null);
}

/** `path` on `origin`, with anything a URL can't hold as it is encoded ("™" in a handle, say). */
export function absoluteUrl(origin: string, path: string): string {
  return new URL(path, origin).href;
}

/** One step of a breadcrumb trail. */
export type Breadcrumb = { name: string; path: string };

/** schema.org data for a breadcrumb trail. Home is added as its first step. */
export function breadcrumbList(origin: string, trail: readonly Breadcrumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: absoluteUrl(origin, path),
    })),
  };
}

// The vendors whose products are their own brand, with the brand's name. In admin a product's
// vendor is whoever supplied it, which often isn't who made it. As of 28 December 2026 these are
// left out:
// - "Michan Direct" imports unbranded stock, some of it with another maker's name in the title;
// - "Duke and Milo" is a shop: the collar it supplies is made by Branni;
// - "Skye & Yogi" is only the default on imports that came with no vendor;
// - "Swish Dogs" couldn't be confirmed as the name on the coat.
// It lists who to include, not who to leave out, because a new supplier's stock then has no brand
// until someone has checked. A missing brand is harmless; a wrong one is a false claim (§8).
const BRANDS_BY_VENDOR = new Map([
  ["Bark Products", "Bark Products"],
  ["Chow Bella Ltd", "Chow Bella"],
  ["Country Barn", "Country Barn"],
  ["Hounds of Eden", "Hounds of Eden"],
  ["PupClub Couture", "PupClub Couture"],
  ["Ralph & Co", "Ralph & Co"],
  ["The Artisan Dog CO", "The Artisan Dog Co"],
]);

/** The brand to name in a product's structured data, or `null` when its vendor isn't one. */
export function productBrand(vendor: string | null | undefined): string | null {
  return BRANDS_BY_VENDOR.get(tidySpaces(vendor)) ?? null;
}
