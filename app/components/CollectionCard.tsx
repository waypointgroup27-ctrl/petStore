import { gql, type StorefrontApi } from "@shopify/hydrogen";
import { Link } from "react-router";

import { formatProductCount } from "~/lib/collection-count";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import { CAT_PHOTO, DOG_PHOTO } from "~/lib/placeholder-photos";

// Pure, so the browser bundle drops the query text: only loaders use it.
export const COLLECTION_CARD_FRAGMENT = /* @__PURE__ */ gql(`
  fragment CollectionCard on Collection {
    handle
    title
    image {
      url
      altText
      width
      height
    }
    products(first: 1) {
      nodes {
        featuredImage {
          url
          altText
          width
          height
        }
      }
    }
  }
`);

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is used, below
const COLLECTION_CARD_SHAPE_QUERY = /* @__PURE__ */ gql(
  `query CollectionCardShape { collections(first: 1) { nodes { ...CollectionCard } } }`,
  [COLLECTION_CARD_FRAGMENT],
);

export type CollectionCardData = StorefrontApi.ResultOf<
  typeof COLLECTION_CARD_SHAPE_QUERY
>["collections"]["nodes"][number];

export type CollectionCardProps = {
  collection: CollectionCardData;
  /** From `countProbedProducts` in the loader. */
  productCount: number;
  priority?: boolean;
  useProductImageFallback?: boolean;
  /** The card's drawn width, for `sizes`. Defaults to the /collections grid. */
  sizes?: string;
};

// Cards are 4:5 portrait everywhere, so the CDN crops to that shape.
const CARD_ASPECT = 4 / 5;

// The card's width in the /collections grid: one, two, then three columns inside the page width.
const CARD_SIZES =
  "(min-width: 90rem) 28rem, (min-width: 64rem) 33vw, (min-width: 40rem) 50vw, 100vw";
const CARD_WIDTHS = [360, 540, 720, 960, 1200];

type CardImage = {
  url: string;
  width?: number | null;
  height?: number | null;
  /** Only for a photo bundled with the site, which Shopify's CDN can't resize. */
  srcSet?: string;
};

/**
 * Dogs and Cats hold products for both pets, so the first product's photo can show the wrong one
 * (a puppy on Cats). They use the same stand-ins as the homepage until admin has their own photo.
 */
const PET_PHOTOS: Readonly<Record<string, CardImage>> = { dogs: DOG_PHOTO, cats: CAT_PHOTO };

/** The image a card shows: the collection's own, else its pet's, else its first product's. */
export function collectionCardImage(
  collection: CollectionCardData,
  useProductImageFallback = true,
): CardImage | null {
  const fallbackImage = useProductImageFallback
    ? (PET_PHOTOS[collection.handle] ?? collection.products.nodes[0]?.featuredImage ?? null)
    : null;
  return collection.image ?? fallbackImage;
}

export function CollectionCard({
  collection,
  productCount,
  priority = false,
  useProductImageFallback = true,
  sizes = CARD_SIZES,
}: CollectionCardProps) {
  const image = collectionCardImage(collection, useProductImageFallback);

  return (
    <Link
      to={`/collections/${collection.handle}`}
      className="card group rounded-card focus-visible:outline-accent relative block overflow-hidden no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      // No aria-label: the link takes its name from the title and product count it shows.
      data-testid="collection-card"
    >
      <div className="bg-surface-secondary relative block aspect-[4/5] overflow-hidden">
        {image ? (
          <div className="h-full w-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.04]">
            <img
              src={image.srcSet ? image.url : imageAtWidth(image.url, 720, CARD_ASPECT, image)}
              srcSet={image.srcSet ?? imageSrcSet(image.url, CARD_WIDTHS, CARD_ASPECT, image)}
              sizes={sizes}
              alt=""
              width={image.width ?? undefined}
              height={image.height ?? undefined}
              className="h-full w-full object-cover"
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
            />
          </div>
        ) : null}
      </div>
      <div className="absolute inset-x-0 bottom-0 z-10 grid gap-1 p-3.5 pt-12 text-left text-white sm:p-5 sm:pt-14">
        {/* As tall as the words, so white text keeps 4.5:1 or more on the palest photo at any
            text size: at least 80% black behind every line, fading out above them. */}
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/80 via-[calc(100%-3rem)] to-black/0 sm:via-[calc(100%-3.5rem)]"
        />
        <h3 className="font-heading text-[1.0625rem] leading-tight font-semibold tracking-[-0.01em] sm:text-[1.375rem]">
          {collection.title}
        </h3>
        <p className="text-sm">{formatProductCount(productCount)}</p>
      </div>
    </Link>
  );
}
