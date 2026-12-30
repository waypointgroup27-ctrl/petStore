import { gql, type StorefrontApi } from "@shopify/hydrogen";
import { Link } from "react-router";

import { useCart, useCartForm } from "~/lib/cart";
import { recordCartChange } from "~/lib/cart-announcements";
import { cartLineName } from "~/lib/cart-line";
import { openCartDrawer } from "~/lib/cart-drawer";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import { isOnSale } from "~/lib/listing-filters";
import { compareMoney, formatPrice } from "~/lib/money";
import { productDescriptor } from "~/lib/product-card-data";

import { BagPlusIcon } from "./Icons";
import { useQuickAdd } from "./QuickAdd";

// Pure, so the browser bundle drops the query text: only loaders use it.
export const PRODUCT_CARD_FRAGMENT = /* @__PURE__ */ gql(`
  fragment ProductCard on Product {
    handle
    title
    productType
    descriptor: metafield(namespace: "pawven", key: "descriptor") {
      value
    }
    featuredImage {
      url
      altText
      width
      height
    }
    images(first: 2) {
      nodes {
        url
        altText
        width
        height
      }
    }
    availableForSale
    variants(first: 2) {
      nodes {
        id
        availableForSale
        selectedOptions {
          value
        }
      }
    }
    priceRange {
      minVariantPrice {
        amount
        currencyCode
      }
      maxVariantPrice {
        amount
        currencyCode
      }
    }
    compareAtPriceRange {
      minVariantPrice {
        amount
        currencyCode
      }
    }
  }
`);

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is used, below
const PRODUCT_CARD_SHAPE_QUERY = /* @__PURE__ */ gql(
  `query ProductCardShape { products(first: 1) { nodes { ...ProductCard } } }`,
  [PRODUCT_CARD_FRAGMENT],
);

export type ProductCardData = StorefrontApi.ResultOf<
  typeof PRODUCT_CARD_SHAPE_QUERY
>["products"]["nodes"][number];

// The image box is 4:5 (`aspect-[4/5]`), so the CDN crops to that shape.
const CARD_ASPECT = 4 / 5;
const CARD_WIDTHS = [360, 540, 720, 960];

type ProductCardProps = {
  product: ProductCardData;
  /** The card is in the first row of a grid: load its image straight away, not lazily. */
  eager?: boolean;
  /** The card's image is the page's LCP image: fetch it at high priority. Implies `eager`. */
  priority?: boolean;
  /** The image's `sizes`: how wide the card is drawn. Defaults to a full-width grid of four. */
  sizes?: string;
};

/**
 * The bag button on a card's photo. Phones only, by the owner's choice: from 48rem it's gone, for
 * the keyboard and screen readers too, and the card's link leads to the product page.
 */
function QuickAdd({ product }: { product: ProductCardData }) {
  const { formProps, register } = useCartForm();
  const openQuickAdd = useQuickAdd();
  const pendingLines = useCart((state) => state.pending.lines);
  const variants = product.variants.nodes;
  const singleVariant = variants.length === 1 ? variants[0] : null;
  const buttonClass =
    "pw-quick-add bg-surface text-on-surface hover:bg-surface-secondary focus-visible:outline-accent absolute end-2 bottom-2 z-10 inline-flex size-12 cursor-pointer items-center justify-center rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[background-color] md:hidden";

  if (!product.availableForSale) return null;

  // Products with options open a sheet to pick size or colour. The link still goes to the product
  // page without JavaScript, or in a new tab.
  if (!singleVariant) {
    return (
      <Link
        to={`/products/${product.handle}`}
        className={buttonClass}
        aria-label={`Choose options for ${product.title}`}
        aria-haspopup="dialog"
        onClick={(event) => openQuickAdd?.(event, product)}
      >
        <BagPlusIcon />
      </Link>
    );
  }

  if (!singleVariant.availableForSale) return null;

  // aria-disabled, never `disabled`: the drawer opens before the add finishes, and closing it
  // returns focus here. A disabled button can't take it, so focus would fall to <body>.
  const busy = pendingLines.size > 0;

  return (
    <form
      {...formProps({
        beforeSubmit: (event) => {
          if (busy) event.preventDefault();
        },
        afterSubmit: () => {
          // The cart drawer announces "<product>, <option> added to your cart." once the add
          // settles, naming the line as the drawer's own messages do.
          recordCartChange({
            kind: "added",
            lineName: cartLineName(
              product.title,
              singleVariant.selectedOptions.map((option) => option.value),
            ),
          });
          openCartDrawer();
        },
      })}
    >
      <input type="hidden" {...register("merchandiseId", { value: singleVariant.id })} />
      <input type="hidden" {...register("quantity", { value: 1 })} />
      <button
        {...register("add")}
        type="submit"
        className={buttonClass}
        aria-label={`Add ${product.title} to cart`}
        aria-disabled={busy || undefined}
      >
        <BagPlusIcon />
      </button>
    </form>
  );
}

export function ProductCard({
  product,
  eager = false,
  priority = false,
  sizes = "(min-width: 64rem) 25vw, 50vw",
}: ProductCardProps) {
  const primaryImage = product.featuredImage ?? product.images.nodes[0] ?? null;
  const hoverImage = product.images.nodes[1] ?? null;
  const price = product.priceRange.minVariantPrice;
  const priceVaries = compareMoney(product.priceRange.maxVariantPrice, price) > 0;
  const compareAt = product.compareAtPriceRange.minVariantPrice;
  const onSale = isOnSale(product);
  const badge = !product.availableForSale ? "Sold out" : onSale ? "Sale" : null;
  const badgeClass = !product.availableForSale ? "badge-soldout" : "badge-sale";
  const descriptor = productDescriptor(product);

  return (
    <article
      className="group card flex flex-col gap-3"
      aria-label={product.title}
      data-testid="product-card"
    >
      <div className="rounded-card bg-surface-secondary relative block aspect-[4/5] overflow-hidden">
        {primaryImage ? (
          <div className="h-full w-full motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.025]">
            <img
              src={imageAtWidth(primaryImage.url, 720, CARD_ASPECT, primaryImage)}
              srcSet={imageSrcSet(primaryImage.url, CARD_WIDTHS, CARD_ASPECT, primaryImage)}
              sizes={sizes}
              alt=""
              className="h-full w-full object-cover"
              loading={eager || priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
            />
          </div>
        ) : null}
        {hoverImage ? (
          // Hidden, so its lazy photo never loads, on a screen that can't hover and with reduced
          // motion, where it never fades in.
          <div className="pointer-events-none absolute inset-0 hidden opacity-0 motion-safe:transition-opacity motion-safe:duration-300 motion-safe:group-hover:opacity-100 motion-safe:[@media(hover:hover)]:block">
            <img
              src={imageAtWidth(hoverImage.url, 720, CARD_ASPECT, hoverImage)}
              srcSet={imageSrcSet(hoverImage.url, CARD_WIDTHS, CARD_ASPECT, hoverImage)}
              sizes={sizes}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          </div>
        ) : null}
        {badge ? (
          <span
            className={`${badgeClass} absolute start-2.5 top-2.5 inline-flex items-center font-medium`}
          >
            {badge}
          </span>
        ) : null}
        <QuickAdd product={product} />
      </div>
      <div className="flex flex-col gap-0.5 text-left">
        <h3 className="text-on-surface text-base leading-snug">
          <Link
            to={`/products/${product.handle}`}
            className="card-link text-on-surface wrap-anywhere no-underline"
            prefetch="intent"
          >
            {product.title}
          </Link>
        </h3>
        {descriptor ? <p className="text-on-surface-secondary text-sm">{descriptor}</p> : null}
        <div className="mt-1 inline-flex flex-wrap items-baseline gap-2 text-base">
          {onSale ? (
            <>
              <span className="text-sale">
                <span className="sr-only">Sale price: </span>
                {formatPrice(price)}
              </span>
              <s className="text-compare text-sm">
                <span className="sr-only">Regular price: </span>
                {formatPrice(compareAt)}
              </s>
            </>
          ) : (
            <span className="text-on-surface">
              <span className="sr-only">Price: </span>
              {priceVaries ? "From " : ""}
              {formatPrice(price)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
