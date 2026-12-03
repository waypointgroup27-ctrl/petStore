import { gql, type StorefrontApi } from "@shopify/hydrogen";
import { Link } from "react-router";

import { formatProductCount } from "~/lib/collection-count";
import { imageAtWidth, imageSrcSet } from "~/lib/image";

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
};

// The card's width in the /collections grid: one, two, then three columns inside the page width.
const CARD_SIZES =
  "(min-width: 90rem) 28rem, (min-width: 64rem) 33vw, (min-width: 40rem) 50vw, 100vw";
const CARD_WIDTHS = [360, 540, 720, 960, 1200];

/** The image a card shows: the collection's own, else its first product's, else none. */
export function collectionCardImage(
  collection: CollectionCardData,
  useProductImageFallback = true,
): { url: string; width?: number | null; height?: number | null } | null {
  const fallbackImage = useProductImageFallback
    ? (collection.products.nodes[0]?.featuredImage ?? null)
    : null;
  return collection.image ?? fallbackImage;
}

export function CollectionCard({
  collection,
  productCount,
  priority = false,
  useProductImageFallback = true,
}: CollectionCardProps) {
  const image = collectionCardImage(collection, useProductImageFallback);

  return (
    <Link
      to={`/collections/${collection.handle}`}
      className="card group rounded-card focus-visible:outline-accent relative block overflow-hidden no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      // No aria-label: the link takes its name from the title and product count it shows.
      data-testid="collection-card"
    >
      <div className="bg-surface-secondary relative block aspect-square overflow-hidden">
        {image ? (
          <div className="h-full w-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.04]">
            <img
              src={imageAtWidth(image.url, 720, 1, image)}
              srcSet={imageSrcSet(image.url, CARD_WIDTHS, 1, image)}
              sizes={CARD_SIZES}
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
      <div className="overlay-dark pointer-events-none absolute inset-0" />
      <div className="text-interactive-text absolute inset-x-0 bottom-0 z-10 p-4 text-left">
        <h3 className="type-body-lg font-medium">{collection.title}</h3>
        <p className="type-body-sm mt-0.5 opacity-80">{formatProductCount(productCount)}</p>
      </div>
    </Link>
  );
}
