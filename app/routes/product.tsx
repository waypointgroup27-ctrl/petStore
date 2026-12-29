import {
  AnalyticsEvent,
  buildProductSelectionSearchParams,
  canAddToCart,
  getSelectedProductOptions,
  gql,
  type SelectedOption,
} from "@shopify/hydrogen";
import { ShopPayButton } from "@shopify/hydrogen/react";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate, useRouteLoaderData } from "react-router";

import { CheckIcon, MinusIcon, PlusIcon } from "~/components/Icons";
import { JsonLd } from "~/components/JsonLd";
import { ListPosition } from "~/components/ListPosition";
import { ProductCarousel } from "~/components/ProductCarousel";
import { ProductCard, PRODUCT_CARD_FRAGMENT, type ProductCardData } from "~/components/ProductCard";
import { CheckoutTurnedOff } from "~/components/StagingNotices";
import { variantSelectedMessage } from "~/lib/announcements";
import { fixedWidthImage, imageAtWidth, imageSrcSet } from "~/lib/image";
import { announce } from "~/lib/live-announcer";
import { tidyMerchantHtml } from "~/lib/merchant-html";
import { useCart } from "~/lib/cart";
import { cartChangeMessage, failedSince } from "~/lib/cart-announcements";
import { openCartDrawer } from "~/lib/cart-drawer";
import {
  cartLineName,
  cartNetworkMessage,
  cartWarningMessage,
  isPlaceholderOption,
  isUnavailableLine,
} from "~/lib/cart-line";
import { metaDescription } from "~/lib/meta-description";
import { missingRecordResponse } from "~/lib/missing-record";
import { formatPrice, salePercent } from "~/lib/money";
import { withoutNewsletterOutcome } from "~/lib/newsletter";
import { deliveryAndReturns } from "~/lib/policy";
import { ProductProvider, useProductForm } from "~/lib/product";
import { productDescriptor, readableLabel, readProductCards } from "~/lib/product-card-data";
import { clampQuantity, MAX_QUANTITY, MIN_QUANTITY, quantityFromText } from "~/lib/quantity";
import { RECENTLY_VIEWED_ENDPOINT } from "~/lib/recently-viewed";
import { absoluteUrl, pageMeta, productBrand } from "~/lib/seo";
import { useIsStaging } from "~/lib/staging";
import { storefrontClientContext } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";
import { summariseHtml } from "~/lib/summary";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/product";

const PRODUCT_VARIANT_FRAGMENT = gql(`
  fragment ProductVariantFields on ProductVariant {
    id
    title
    availableForSale
    # Off until the storefront's token has the unauthenticated_read_product_inventory scope.
    # Without it the field fails with ACCESS_DENIED, and Hydrogen never caches a result
    # with errors, so no product page could be cached.
    quantityAvailable @include(if: false)
    selectedOptions {
      name
      value
    }
    price {
      amount
      currencyCode
    }
    compareAtPrice {
      amount
      currencyCode
    }
    image {
      id
      url
      altText
      width
      height
    }
    product {
      title
      handle
    }
    sku
  }
`);

const PRODUCT_QUERY = gql(
  `
    query ProductPage($handle: String!, $selectedOptions: [SelectedOptionInput!]!) {
      product(handle: $handle) {
        id
        handle
        title
        vendor
        productType
        description
        descriptionHtml
        seo {
          title
          description
        }
        descriptor: metafield(namespace: "pawven", key: "descriptor") {
          value
        }
        summary: metafield(namespace: "pawven", key: "summary") {
          value
        }
        benefits: metafield(namespace: "pawven", key: "benefits") {
          value
        }
        specifications: metafield(namespace: "pawven", key: "specifications") {
          value
        }
        faqs: metafield(namespace: "pawven", key: "faqs") {
          references(first: 12) {
            nodes {
              ... on Metaobject {
                id
                question: field(key: "question") {
                  value
                }
                answer: field(key: "answer") {
                  value
                }
              }
            }
          }
        }
        requiresSellingPlan
        encodedVariantExistence
        encodedVariantAvailability
        featuredImage {
          id
          url
          altText
          width
          height
        }
        images(first: 8) {
          nodes {
            id
            url
            altText
            width
            height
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
        options {
          name
          optionValues {
            name
            firstSelectableVariant {
              ...ProductVariantFields
            }
            swatch {
              color
              image {
                previewImage {
                  url
                }
              }
            }
          }
        }
        selectedOrFirstAvailableVariant(
          selectedOptions: $selectedOptions
          ignoreUnknownOptions: true
          caseInsensitiveMatch: true
        ) {
          ...ProductVariantFields
        }
        adjacentVariants(
          selectedOptions: $selectedOptions
          ignoreUnknownOptions: true
          caseInsensitiveMatch: true
        ) {
          ...ProductVariantFields
        }
      }
      recommendations: productRecommendations(productHandle: $handle) {
        ...ProductCard
      }
    }
  `,
  [PRODUCT_VARIANT_FRAGMENT, PRODUCT_CARD_FRAGMENT],
);

// Each gallery slide is a square box (`aspect-square`), so the CDN crops to that shape.
const GALLERY_ASPECT = 1;
const GALLERY_WIDTHS = [480, 720, 960, 1200, 1600];

function parseList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function parseSpecifications(
  value: string | null | undefined,
): { label: string | null; value: string }[] {
  return (value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const index = line.indexOf(":");
      if (index <= 0) return { label: null, value: line };
      return { label: line.slice(0, index).trim(), value: line.slice(index + 1).trim() };
    });
}

export function meta({ data, error, matches }: Route.MetaArgs) {
  const product = data?.product;
  // On an error the ErrorBoundary renders its own <title>.
  if (error || !product) return [];
  const descriptor = productDescriptor(product);
  return pageMeta({
    rootMatch: matches[0],
    path: `/products/${product.handle}`,
    type: "product",
    title: descriptor ? `${product.title} – ${descriptor}` : product.title,
    seoTitle: product.seo?.title,
    description:
      data.description ?? `Shop ${product.title} at ${getShopNameFromRootMatch(matches[0])}.`,
    image: product.featuredImage,
  });
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const handle = params.handle;
  if (!handle) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  const selectedOptions = getSelectedProductOptions({
    searchParams: new URL(request.url).searchParams,
  });
  const { data, errors } = await storefrontClient.graphql(PRODUCT_QUERY, {
    variables: { handle, selectedOptions },
    cache: CATALOGUE_CACHE,
  });

  if (!data?.product) throw missingRecordResponse("Product", errors);

  const product = {
    ...data.product,
    descriptionHtml: tidyMerchantHtml(data.product.descriptionHtml),
  };

  return {
    product,
    description: metaDescription({
      seo: product.seo?.description,
      text: product.summary?.value,
      // Not `description`: Shopify's plain text runs a heading into the words after it.
      html: product.descriptionHtml,
    }),
    origin: new URL(request.url).origin,
    details: {
      summary: product.summary?.value?.trim() || summariseHtml(product.descriptionHtml, 30),
      benefits: parseList(product.benefits?.value),
      specifications: parseSpecifications(product.specifications?.value),
      faqs: (product.faqs?.references?.nodes ?? []).flatMap((node) =>
        "id" in node && node.question?.value && node.answer?.value
          ? [{ id: node.id, question: node.question.value, answer: node.answer.value }]
          : [],
      ),
    },
    relatedProducts: (data.recommendations ?? [])
      .filter((candidate) => candidate.handle !== product.handle)
      .slice(0, 10),
  };
}

type ProductData = Route.ComponentProps["loaderData"]["product"];
type ProductVariant = NonNullable<ProductData["selectedOrFirstAvailableVariant"]>;
type RelatedProduct = Route.ComponentProps["loaderData"]["relatedProducts"][number];
type ProductDetails = Route.ComponentProps["loaderData"]["details"];

type ProductImage = {
  id?: string | null;
  url: string;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
};

type SwatchValue = {
  color?: string | null;
  imageUrl?: string | null;
};

function variantUrl(
  product: { handle: string; options: Array<{ name: string }> },
  selectedOptions: SelectedOption[],
  handle = product.handle,
  base: URLSearchParams = new URLSearchParams(),
) {
  const params = buildProductSelectionSearchParams({
    selectedOptions,
    optionNames: product.options.map((option) => option.name),
    base,
  });
  const query = params.toString();
  return `/products/${handle}${query ? `?${query}` : ""}`;
}

function buildSwatchLookup(product: ProductData) {
  const lookup = new Map<string, SwatchValue>();
  for (const option of product.options) {
    for (const value of option.optionValues) {
      const swatch = value.swatch;
      lookup.set(`${option.name}:${value.name}`, {
        color: swatch?.color ?? null,
        imageUrl: swatch?.image?.previewImage?.url ?? null,
      });
    }
  }
  return lookup;
}

function hasSwatchData(product: ProductData, optionName: string) {
  const option = product.options.find((candidate) => candidate.name === optionName);
  return Boolean(
    option?.optionValues.some(
      (value) => value.swatch?.color || value.swatch?.image?.previewImage?.url,
    ),
  );
}

function ProductViewedTracker({ product }: { product: ProductData }) {
  useEffect(() => {
    const selectedVariant = product.selectedOrFirstAvailableVariant;
    window.Shopify?.analytics?.publish(AnalyticsEvent.PRODUCT_VIEWED, {
      products: [
        {
          id: product.id,
          title: product.title,
          price: selectedVariant?.price ?? product.priceRange.minVariantPrice,
          vendor: product.vendor ?? "",
          variantId: selectedVariant?.id ?? product.id,
          variantTitle: selectedVariant?.title ?? product.title,
          quantity: 1,
          sku: selectedVariant?.sku,
        },
      ],
    });
  }, [product]);

  return null;
}

function useGalleryImages(product: ProductData, selectedVariant: ProductVariant | null) {
  return useMemo(() => {
    const images: ProductImage[] = [];
    const seen = new Set<string>();
    const addImage = (image: ProductImage | null | undefined) => {
      if (!image?.url || seen.has(image.url)) return;
      seen.add(image.url);
      images.push(image);
    };

    addImage(selectedVariant?.image ?? product.featuredImage ?? product.images.nodes[0]);
    for (const image of product.images.nodes) addImage(image);
    return images;
  }, [product, selectedVariant]);
}

/** Scrolls the gallery to a photo, without animating it for people who ask for less motion. */
function scrollToSlide(track: HTMLElement, index: number) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  track.scrollTo({ left: index * track.clientWidth, behavior: reduce ? "auto" : "smooth" });
}

// Thumbnails are 4rem wide on phones and a sixth of the gallery column from 48rem: about 100px
// at most.
const THUMB_WIDTH = 100;

/**
 * One square photo at a time in a row that scrolls sideways, with thumbnails below that jump to
 * a photo. Phones swipe too, with a "2 / 6" counter; the row also scrolls with a trackpad or,
 * once focused, the arrow keys. On phones the thumbnails are one row that keeps the current one
 * in the middle, so tapping along it reaches them all.
 */
function ProductGallery({
  product,
  selectedVariant,
}: {
  product: ProductData;
  selectedVariant: ProductVariant | null;
}) {
  const images = useGalleryImages(product, selectedVariant);
  const primaryImageUrl = images[0]?.url;
  const [activeIndex, setActiveIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLUListElement>(null);
  const hasMany = images.length > 1;

  // Scrolls only the thumbnail row, never the page, which scrollIntoView could.
  useEffect(() => {
    const row = thumbsRef.current;
    const thumb = row?.children[activeIndex];
    if (!row || !(thumb instanceof HTMLElement)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({
      left: thumb.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [activeIndex]);

  // A new variant photo leads the row, so go back to the start to show it. Scrolling
  // updates the counter and thumbnails through onScroll.
  useEffect(() => {
    trackRef.current?.scrollTo({ left: 0 });
  }, [primaryImageUrl]);

  return (
    <div data-testid="product-gallery" className="grid content-start gap-3">
      {/* On phones the photo touches the header and both edges, so the ring goes inside it: dark
          between two cream lines, to show on any photo. */}
      <div className="relative max-md:-mx-margin max-md:has-[>[role=region]:focus-visible]:after:pointer-events-none max-md:has-[>[role=region]:focus-visible]:after:absolute max-md:has-[>[role=region]:focus-visible]:after:inset-0 max-md:has-[>[role=region]:focus-visible]:after:shadow-[inset_0_0_0_2px_var(--color-surface),inset_0_0_0_4px_var(--color-on-surface),inset_0_0_0_6px_var(--color-surface)]">
        <div
          ref={trackRef}
          data-product-gallery-track
          role="region"
          aria-roledescription="carousel"
          aria-label="Product images"
          className="bg-surface-secondary flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain max-md:outline-offset-[-4px]"
          style={{ scrollbarWidth: "none" }}
          // A scroll container is the documented exception to this rule: without a tab stop,
          // keyboard users in Safari and Firefox can't scroll it.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={hasMany ? 0 : undefined}
          onScroll={(event) => {
            const track = event.currentTarget;
            if (track.clientWidth > 0) {
              setActiveIndex(Math.round(track.scrollLeft / track.clientWidth));
            }
          }}
        >
          {images.map((image, index) => (
            <div
              key={image.url}
              role="group"
              aria-roledescription="slide"
              aria-label={`Slide ${index + 1} of ${images.length}`}
              className="aspect-square w-full shrink-0 snap-start snap-always contain-paint"
            >
              <img
                src={imageAtWidth(image.url, 1200, GALLERY_ASPECT, image)}
                srcSet={imageSrcSet(image.url, GALLERY_WIDTHS, GALLERY_ASPECT, image)}
                sizes="(min-width: 64rem) calc((min(100vw, 90rem) - 9rem) / 2), (min-width: 48rem) calc((100vw - 8rem) * 2 / 3), 100vw"
                alt={image.altText ?? product.title}
                width={image.width ?? undefined}
                height={image.height ?? undefined}
                className="h-full w-full object-cover"
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : "auto"}
                data-testid={index === 0 ? "product-gallery-image" : undefined}
              />
            </div>
          ))}
        </div>
        {hasMany ? (
          // Each slide already says "Slide N of M", so the counter is for eyes only.
          <p
            aria-hidden="true"
            className="bg-on-surface text-surface absolute right-3 bottom-3 rounded-full px-2.5 py-1 text-xs leading-snug font-semibold md:hidden"
          >
            {Math.min(activeIndex, images.length - 1) + 1} / {images.length}
          </p>
        ) : null}
      </div>
      {hasMany ? (
        <ul
          ref={thumbsRef}
          role="list"
          data-arrow-group
          // The padding leaves room for the focus ring, which a scrolling row would clip.
          className="max-md:-mx-margin max-md:px-margin scrollbar-none relative flex gap-2 overflow-x-auto py-1 md:grid md:grid-cols-6 md:overflow-visible md:py-0"
        >
          {images.map((image, index) => (
            <li key={image.url} className="w-16 shrink-0 md:w-auto">
              <button
                type="button"
                aria-label={`Show slide ${index + 1} of ${images.length}`}
                aria-current={index === activeIndex ? "true" : undefined}
                onClick={() => {
                  if (!trackRef.current) return;
                  scrollToSlide(trackRef.current, index);
                  // Focus stays on the thumbnail, so say which photo is now showing.
                  announce(`Showing slide ${index + 1} of ${images.length}`);
                }}
                className={`bg-surface-secondary block aspect-square w-full cursor-pointer overflow-hidden rounded-[2px] border focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[border-color] ${index === activeIndex ? "border-on-surface shadow-[inset_0_0_0_1px_var(--color-on-surface)] forced-colors:border-4 forced-colors:border-[Highlight]" : "hover:border-border-control border-transparent"}`}
              >
                <img
                  {...fixedWidthImage(image.url, THUMB_WIDTH, GALLERY_ASPECT)}
                  alt=""
                  width={THUMB_WIDTH}
                  height={THUMB_WIDTH}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function PriceBlock({
  product,
  selectedVariant,
}: {
  product: ProductData;
  selectedVariant: ProductVariant | null;
}) {
  const price = selectedVariant?.price ?? product.priceRange.minVariantPrice;
  const compareAt = selectedVariant?.compareAtPrice;
  const percent = salePercent(price, compareAt);

  return (
    <div className="mt-3 text-lg" data-product-price>
      <div className="inline-flex flex-wrap items-baseline gap-2">
        {compareAt && percent ? (
          <>
            <span className="text-sale font-medium">
              <span className="sr-only">Sale price: </span>
              {formatPrice(price)}
            </span>
            <s className="text-compare text-sm">
              <span className="sr-only">Regular price: </span>
              {formatPrice(compareAt)}
            </s>
            <span className="text-sale text-sm font-medium">
              <span aria-hidden="true">(-{percent}%)</span>
              <span className="sr-only">Save {percent}%</span>
            </span>
          </>
        ) : (
          <span className="text-on-surface font-medium">
            <span className="sr-only">Price: </span>
            {formatPrice(price)}
          </span>
        )}
      </div>
    </div>
  );
}

function InventoryHint({ selectedVariant }: { selectedVariant: ProductVariant | null }) {
  if (!selectedVariant) return null;
  if (!selectedVariant.availableForSale) {
    return (
      <div className="mt-3">
        <div className="flex items-center gap-2 text-sm" data-product-inventory>
          <span
            className="bg-critical inline-block h-2 w-2 shrink-0 rounded-full"
            aria-hidden="true"
          />
          <span className="text-critical font-medium">Out of stock</span>
        </div>
      </div>
    );
  }

  const quantity = selectedVariant.quantityAvailable;
  if (quantity == null || quantity > 5) return null;

  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 text-sm" data-product-inventory>
        <span
          className="bg-warning inline-block h-2 w-2 shrink-0 rounded-full"
          aria-hidden="true"
        />
        <span className="text-warning font-medium">Only {quantity} left in stock</span>
      </div>
    </div>
  );
}

// Mirrors React Router's own Link guard: a modified or non-primary click belongs to
// the browser (new tab, new window), so the href must stay in charge of it.
function isPlainActivation(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    (!event.currentTarget.target || event.currentTarget.target === "_self")
  );
}

type OptionChoice = { name: string; value: string; productHandle: string };

/**
 * The status message for the option value the shopper last chose. It waits until the page
 * has resolved that choice to a variant (straight away, or after a cross-product navigation),
 * so it reads out the price the page now shows.
 */
function useVariantAnnouncement(product: ProductData, selectedVariant: ProductVariant | null) {
  const [choice, setChoice] = useState<OptionChoice | null>(null);
  const [message, setMessage] = useState("");

  // Adjusted during render rather than in an effect, so the message and the new price land
  // in the same commit (react.dev, "You Might Not Need an Effect").
  if (
    choice &&
    selectedVariant &&
    product.handle === choice.productHandle &&
    selectedVariant.selectedOptions.some(
      (option) => option.name === choice.name && option.value === choice.value,
    )
  ) {
    setChoice(null);
    setMessage(variantSelectedMessage(choice, selectedVariant));
  }

  return { message, onChoose: setChoice };
}

function VariantOptions({
  product,
  onChoose,
}: {
  product: ProductData;
  onChoose: (choice: OptionChoice) => void;
}) {
  const { options, register } = useProductForm();
  const swatches = useMemo(() => buildSwatchLookup(product), [product]);
  const location = useLocation();
  const baseParams = useMemo(
    () => withoutNewsletterOutcome(new URLSearchParams(location.search)),
    [location.search],
  );
  const choosable = options.filter((option) => !isPlaceholderOption(option));
  if (choosable.length === 0) return null;

  return (
    <div className="swatch-buttons mb-6 space-y-4">
      {choosable.map((option) => {
        const selectedValue = option.values.find((value) => value.selected)?.name;
        const renderSwatches = hasSwatchData(product, option.name);
        const isColorOption = option.name.toLowerCase().includes("color");

        return (
          <fieldset key={option.name} className="space-y-2">
            <legend className="text-on-surface text-sm font-medium">
              {option.name}
              {selectedValue ? `: ${selectedValue}` : ""}
            </legend>
            <div data-arrow-group className="flex flex-wrap gap-2">
              {option.values.map((variantOption, valueIndex) => {
                const valueName = variantOption.name;
                const registered = register("optionValue", {
                  optionName: option.name,
                  value: valueName,
                });
                const isCrossProduct = variantOption.handle !== product.handle;
                const linkTarget = variantUrl(
                  product,
                  variantOption.selectedOptions,
                  variantOption.handle,
                  baseParams,
                );
                const soldOut = !variantOption.available;
                const testId = isColorOption ? "color-swatch" : undefined;
                const swatch = renderSwatches ? swatches.get(`${option.name}:${valueName}`) : null;
                const swatchStyle = swatch?.imageUrl
                  ? { backgroundImage: `url("${swatch.imageUrl}")` }
                  : { backgroundColor: swatch?.color ?? undefined };

                const className = renderSwatches
                  ? `min-h-touch-target min-w-touch-target relative inline-flex cursor-pointer items-center justify-center motion-safe:transition-transform motion-safe:active:scale-[0.93] ${soldOut ? "opacity-50" : ""}`
                  : `option-pill focus-visible:outline-accent motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97] ${variantOption.selected ? "is-selected" : soldOut ? "option-pill-sold-out" : ""}`;
                const content = renderSwatches ? (
                  <>
                    <span
                      className={`swatch-md border-border relative inline-flex items-center justify-center overflow-hidden rounded-full border-2 ring-offset-2 ${variantOption.selected ? "border-interactive" : ""}`}
                      style={swatchStyle}
                    >
                      {variantOption.selected ? (
                        <span className="swatch-scrim absolute inset-0" />
                      ) : null}
                      {soldOut ? (
                        <svg
                          className="absolute inset-0 h-full w-full"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          aria-hidden="true"
                        >
                          <line x1="4" y1="4" x2="20" y2="20" />
                        </svg>
                      ) : null}
                    </span>
                    <span className="sr-only">
                      {valueName}
                      {soldOut ? " (Sold out)" : ""}
                    </span>
                    <ListPosition index={valueIndex} total={option.values.length} />
                  </>
                ) : (
                  <>
                    {`${valueName}${soldOut ? " (Sold out)" : ""}`}
                    <ListPosition index={valueIndex} total={option.values.length} />
                  </>
                );

                // A sold-out value is shown but can't be chosen: a disabled button, which Tab and the
                // arrow keys skip. Screen readers still read it in the group, with "(Sold out)" and
                // as unavailable. Only with a single option, though: with two or more, `available`
                // is for this value combined with the other options' current choices, so the value
                // may be in stock in another combination and must stay reachable. The selected value
                // also stays a link, so focus can always reach the current choice.
                const unreachable = soldOut && options.length === 1 && !variantOption.selected;
                if (unreachable || (!isCrossProduct && !variantOption.exists)) {
                  return (
                    <button
                      key={valueName}
                      type="button"
                      disabled
                      className={className}
                      aria-current={variantOption.selected ? "true" : undefined}
                      data-testid={testId}
                    >
                      {content}
                    </button>
                  );
                }

                // Every selectable value is an <a> whichever product it belongs to. The
                // activated value flips from cross-product to same-product after the
                // navigation, and a change of element type there would remount the
                // focused control and drop focus to <body>.
                return (
                  <Link
                    key={valueName}
                    to={linkTarget}
                    replace={!isCrossProduct}
                    preventScrollReset
                    className={className}
                    aria-current={variantOption.selected ? "true" : undefined}
                    data-testid={testId}
                    onClick={(event) => {
                      if (!isPlainActivation(event)) return;
                      onChoose({
                        name: option.name,
                        value: valueName,
                        productHandle: variantOption.handle,
                      });
                      if (isCrossProduct) return;
                      registered.onClick();
                      // onSelect has already navigated with the provider's replace
                      // and revalidation settings. Letting Link navigate too would
                      // refetch the loader that a resolved selection just skipped.
                      event.preventDefault();
                    }}
                  >
                    {content}
                  </Link>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

/**
 * The quantity box. `text` is what's in it, which can be empty or out of range while someone
 * types, so Backspace on "1" leaves room for a "5". `value` is always a quantity the cart can use.
 * `settle` puts `value` in the box: on leaving it, on Enter, and before anything is added.
 */
function useQuantityBox() {
  const [text, setText] = useState(String(MIN_QUANTITY));
  const value = quantityFromText(text);
  return {
    text,
    value,
    settled: text === String(value),
    type: setText,
    step: (by: number) => setText(String(clampQuantity(value + by))),
    settle: () => setText(String(value)),
  };
}

type QuantityBox = ReturnType<typeof useQuantityBox>;

function QuantitySelector({ quantity }: { quantity: QuantityBox }) {
  const { register } = useProductForm();
  // aria-disabled, never `disabled`: the press that takes the quantity to 1 or 99 would disable
  // the focused button and drop focus to <body>. `step` makes a further press do nothing.
  // Only the icon fades at the limit, so the focus ring keeps its contrast.
  const atMin = quantity.value <= MIN_QUANTITY;
  const atMax = quantity.value >= MAX_QUANTITY;

  return (
    <div className="shrink-0">
      <label className="sr-only" htmlFor="quantity">
        Quantity
      </label>
      <div
        className="quantity-selector-outlined rounded-input border-border-control inline-flex items-center"
        data-testid="quantity-stepper"
      >
        <button
          type="button"
          className="text-on-surface-secondary hover:text-on-surface hover:bg-surface-secondary aria-disabled:hover:bg-transparent inline-flex size-12 cursor-pointer items-center justify-center aria-disabled:cursor-not-allowed aria-disabled:*:opacity-50 motion-safe:transition-[color,background-color,transform] motion-safe:active:scale-[0.90] aria-disabled:active:scale-100"
          aria-label="Decrease quantity"
          onClick={() => quantity.step(-1)}
          aria-disabled={atMin || undefined}
        >
          <MinusIcon />
        </button>
        <input
          type="number"
          id="quantity"
          {...register("quantity", { value: quantity.value })}
          value={quantity.text}
          min={MIN_QUANTITY}
          max={MAX_QUANTITY}
          step={1}
          className="number-reset text-on-surface h-12 w-12 rounded-none border-0 bg-transparent p-0 text-center text-base"
          aria-label="Quantity"
          onChange={(event) => quantity.type(event.currentTarget.value)}
          onBlur={quantity.settle}
          onKeyDown={(event) => {
            // Enter adds to the cart, but only a number the shopper can see. After an empty box or
            // one over the limit, it shows and says the quantity instead; a second Enter adds it.
            if (event.key !== "Enter" || quantity.settled) return;
            event.preventDefault();
            quantity.settle();
            announce(`Quantity ${quantity.value}`);
          }}
        />
        <button
          type="button"
          className="text-on-surface-secondary hover:text-on-surface hover:bg-surface-secondary aria-disabled:hover:bg-transparent inline-flex size-12 cursor-pointer items-center justify-center aria-disabled:cursor-not-allowed aria-disabled:*:opacity-50 motion-safe:transition-[color,background-color,transform] motion-safe:active:scale-[0.90] aria-disabled:active:scale-100"
          aria-label="Increase quantity"
          onClick={() => quantity.step(1)}
          aria-disabled={atMax || undefined}
        >
          <PlusIcon />
        </button>
      </div>
    </div>
  );
}

function AddToCart({
  product,
  selectedVariant,
}: {
  product: ProductData;
  selectedVariant: ProductVariant | null;
}) {
  const quantity = useQuantityBox();
  const { options, register, formProps, errors, pending, matchedLineItem } = useProductForm();
  const staging = useIsStaging();
  const lineErrors = useCart((state) => state.errors.lines);
  const lineWarnings = matchedLineItem ? (lineErrors.get(matchedLineItem.id)?.warnings ?? []) : [];
  const lineName = cartLineName(
    product.title,
    selectedVariant?.selectedOptions.map((option) => option.value),
  );
  const cartLines = useCart((state) => state.data.lines.nodes);
  const cartTotal = useCart((state) => state.data.cost.totalAmount);
  const errorsUpdatedAt = useCart((state) => state.errors.lastUpdatedAt);
  // Counts adds, with the line's name and the time the shopper pressed Add. The effect below
  // opens the cart once each result has rendered. The time is taken in beforeSubmit: Hydrogen
  // calls afterSubmit only once the cart has answered, after any error or warning was recorded,
  // so a time taken then would make failedSince miss them.
  const [lastAdd, setLastAdd] = useState({ count: 0, lineName, at: 0, pressedAt: 0 });
  const handledAdds = useRef(0);

  useEffect(() => {
    if (pending || lastAdd.count === handledAdds.current) return;
    handledAdds.current = lastAdd.count;
    // Shopify adds a variant it can't sell at quantity 0 and explains in a warning, shown under
    // the button. Stay here, where that's said, rather than open a cart with nothing new in it.
    if (matchedLineItem && isUnavailableLine(matchedLineItem)) return;
    // So does a failed add: its alert under the button explains it, and the drawer would make
    // that alert inert.
    const change = { kind: "added", lineName: lastAdd.lineName, at: lastAdd.at } as const;
    if (failedSince(change, errorsUpdatedAt)) return;
    openCartDrawer();
    // Spoken from inside the drawer once focus has moved there (lib/live-announcer.ts). This form
    // doesn't mark the cart busy, so it can't go through the drawer's settle check.
    const message = cartChangeMessage(change, {
      lines: cartLines,
      total: cartTotal,
      errorsUpdatedAt,
    });
    if (message) announce(message);
  }, [lastAdd, pending, matchedLineItem, errorsUpdatedAt, cartLines, cartTotal]);
  const addable = canAddToCart(product, options);
  // aria-disabled, never `disabled`: disabling the focused button drops focus to <body>, and
  // the cart drawer then hands focus back to <body> when it closes. A sold-out button also
  // stays in the tab order, so screen-reader users find it and hear why they can't add.
  const unavailable = !addable || pending;
  const buttonText = addable ? "Add to cart" : selectedVariant ? "Sold out" : "Select options";

  return (
    <>
      <form
        {...formProps({
          beforeSubmit: (event) => {
            if (unavailable) {
              event.preventDefault();
              return;
            }
            // React runs this update while it handles the press, long before the cart answers.
            setLastAdd((last) => ({ ...last, pressedAt: Date.now() }));
          },
          afterSubmit: () =>
            setLastAdd((last) => ({
              count: last.count + 1,
              lineName,
              at: last.pressedAt,
              pressedAt: last.pressedAt,
            })),
        })}
        id="product-form"
      >
        <input type="hidden" {...register("merchandiseId", {})} />
        <div className="flex items-stretch gap-3">
          <QuantitySelector quantity={quantity} />
          <button
            {...register("addToCart", {})}
            // Only a submit button when it can add: before JavaScript loads, nothing else
            // stops the form posting a sold-out variant.
            type={addable ? "submit" : "button"}
            // Before the form submits, for the sticky bar's button and Enter too, which both press
            // this one. Leaving the box usually settles it, but Safari on iPhone keeps focus there
            // when a button is tapped. Synchronous, so the form reads the settled number.
            onClick={() => {
              if (!quantity.settled) flushSync(quantity.settle);
            }}
            id="product-add-to-cart"
            className="rounded-button button-primary focus-visible:outline-accent inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 px-4 py-2 text-[0.9375rem] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.98] aria-disabled:active:scale-100"
            aria-disabled={unavailable || undefined}
            data-testid="add-to-cart"
          >
            {buttonText}
          </button>
        </div>
      </form>
      {staging ? (
        <CheckoutTurnedOff className="mt-3" />
      ) : selectedVariant ? (
        <div className="mt-3">
          <ShopPayButton
            variants={[{ id: selectedVariant.id, quantity: quantity.value }]}
            disabled={!addable || pending}
            width="100%"
            borderRadius="2px"
          />
        </div>
      ) : null}
      {[...errors.userErrors, ...errors.warnings, ...errors.networkErrors].length ? (
        <div className="mt-3 grid gap-1 text-sm" role="alert">
          {errors.userErrors.map((error) => (
            <p key={error.message} className="text-critical">
              {error.message}
            </p>
          ))}
          {errors.warnings.map((warning) => (
            <p key={warning.message} className="text-warning">
              {/* Only this line's own warnings are about this product; cart-wide ones aren't. */}
              {cartWarningMessage(warning, lineWarnings.includes(warning) ? lineName : undefined)}
            </p>
          ))}
          {errors.networkErrors.map((error) => (
            <p key={error.message} className="text-critical">
              {cartNetworkMessage(error)}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}

function DetailRow({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="pw-disclosure border-border border-t" open={defaultOpen}>
      <summary className="text-on-surface flex min-h-14 cursor-pointer items-center justify-between gap-4 text-base font-medium">
        <span>{title}</span>
        <PlusIcon className="pw-disclosure-icon size-3" />
      </summary>
      <div>
        <div className="text-on-surface/90 pb-5 text-[0.9375rem] leading-relaxed">{children}</div>
      </div>
    </details>
  );
}

/** What the page can say about delivery and returns: it never links to a policy that isn't published. */
function useDeliveryAndReturns() {
  return deliveryAndReturns(useRouteLoaderData<typeof rootLoader>("root")?.policies ?? []);
}

/** One ticked line under the Add to cart button. Shared by every product: only say what's true of all. */
function Assurance({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 [&_a]:underline [&_a]:underline-offset-2">
      <CheckIcon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </li>
  );
}

function ProductDetailsAccordion({
  product,
  details,
}: {
  product: ProductData;
  details: ProductDetails;
}) {
  const delivery = useDeliveryAndReturns();
  const rows: { key: string; title: string; content: ReactNode }[] = [];

  if (details.benefits.length > 0) {
    rows.push({
      key: "benefits",
      title: "Key benefits",
      content: (
        <ul role="list" className="grid gap-2.5">
          {details.benefits.map((benefit) => (
            <li key={benefit} className="flex gap-3">
              <span
                className="bg-on-surface/40 mt-[0.55em] size-2 shrink-0 rounded-full"
                aria-hidden="true"
              />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
      ),
    });
  }

  if (details.specifications.length > 0) {
    rows.push({
      key: "specifications",
      title: "Specifications & dimensions",
      content: (
        <dl className="divide-border grid divide-y">
          {details.specifications.map((spec, index) => (
            <div key={index} className="grid grid-cols-[minmax(7rem,34%)_1fr] gap-4 py-2.5">
              <dt className="text-on-surface-secondary">{spec.label ?? ""}</dt>
              <dd>{spec.value}</dd>
            </div>
          ))}
        </dl>
      ),
    });
  }

  if (product.descriptionHtml || product.description) {
    rows.push({
      key: "description",
      title: "Description",
      content: product.descriptionHtml ? (
        <div
          className="pw-prose !text-[0.9375rem]"
          dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
        />
      ) : (
        <p>{product.description}</p>
      ),
    });
  }

  rows.push({
    key: "delivery",
    title: delivery.title,
    content: (
      <p>
        Delivery options and costs are shown at checkout.
        {delivery.pages.length > 0 ? (
          <>
            {" "}
            For full details, see our{" "}
            {delivery.pages.map((page, index) => (
              <Fragment key={page.to}>
                {index > 0 ? " and " : null}
                <Link to={page.to} className="underline underline-offset-2">
                  {page.text}
                </Link>
              </Fragment>
            ))}{" "}
            {delivery.pages.length > 1 ? "pages" : "page"}.
          </>
        ) : null}
      </p>
    ),
  });

  if (details.faqs.length > 0) {
    rows.push({
      key: "faqs",
      title: "FAQs",
      content: (
        <div className="grid gap-4">
          {details.faqs.map((faq) => (
            <div key={faq.id}>
              <h3 className="text-on-surface mb-1 font-medium">{faq.question}</h3>
              <p className="whitespace-pre-line">{faq.answer}</p>
            </div>
          ))}
        </div>
      ),
    });
  }

  return (
    <div className="border-border border-b">
      <h2 className="sr-only">Product details</h2>
      {rows.map((row, index) => (
        <DetailRow
          key={row.key}
          title={row.title}
          defaultOpen={index === 0 && row.key !== "delivery"}
        >
          {row.content}
        </DetailRow>
      ))}
    </div>
  );
}

function ProductInfo({
  product,
  selectedVariant,
  details,
}: {
  product: ProductData;
  selectedVariant: ProductVariant | null;
  details: ProductDetails;
}) {
  const variantAnnouncement = useVariantAnnouncement(product, selectedVariant);
  const { returnsPolicy } = useDeliveryAndReturns();
  const descriptor = productDescriptor(product);

  return (
    <div className="flex flex-col gap-6 md:sticky md:top-24 md:self-start">
      <div className="pt-2 md:pt-4">
        <h1 className="font-heading text-on-surface text-[clamp(2rem,0.765rem_+_2.55vw,2.75rem)] leading-[1.04] font-semibold tracking-[-0.025em]">
          {product.title}
        </h1>
        {descriptor ? (
          <p className="text-on-surface-secondary mt-1.5 text-[0.9375rem]">{descriptor}</p>
        ) : null}
        <PriceBlock product={product} selectedVariant={selectedVariant} />
        <InventoryHint selectedVariant={selectedVariant} />
      </div>

      {details.summary ? (
        <p className="text-on-surface max-w-[52ch] text-base leading-relaxed text-pretty">
          {details.summary}
        </p>
      ) : null}

      <div data-product-form className="border-border border-t pt-6">
        <div role="status" className="sr-only">
          {variantAnnouncement.message}
        </div>
        <VariantOptions product={product} onChoose={variantAnnouncement.onChoose} />
        <AddToCart product={product} selectedVariant={selectedVariant} />
      </div>

      <ul role="list" className="text-on-surface/85 grid gap-2 text-sm">
        <Assurance>Delivery options and costs shown at checkout</Assurance>
        {returnsPolicy ? (
          <Assurance>
            Read our <Link to={returnsPolicy}>returns policy</Link>
          </Assurance>
        ) : null}
        <Assurance>Secure checkout powered by Shopify</Assurance>
      </ul>

      <ProductDetailsAccordion product={product} details={details} />
    </div>
  );
}

function StickyAddToCart({ product }: { product: ProductData }) {
  const { selectedVariant, options } = useProductForm();
  const [visible, setVisible] = useState(false);
  const addable = canAddToCart(product, options);

  // Show the bar once the main add-to-cart form has scrolled above the viewport.
  // A scroll listener (rather than IntersectionObserver) stays correct after large
  // jumps such as "back to top", which skip the intersection change entirely.
  useEffect(() => {
    const target = document.getElementById("product-form");
    if (!target) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      setVisible(target.getBoundingClientRect().bottom < 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const price = selectedVariant?.price ?? product.priceRange.minVariantPrice;

  return (
    <div
      className={`border-border bg-surface fixed inset-x-0 bottom-0 z-30 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden motion-safe:transition-transform ${visible ? "translate-y-0" : "pointer-events-none translate-y-full"}`}
      aria-hidden={!visible}
      inert={!visible}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-on-surface truncate text-sm font-medium">{product.title}</p>
          <p className="text-on-surface-secondary text-sm">{formatPrice(price)}</p>
        </div>
        <button
          type="button"
          className="rounded-button button-primary h-11 shrink-0 cursor-pointer px-5 text-sm disabled:opacity-50"
          disabled={!addable}
          onClick={() => document.getElementById("product-add-to-cart")?.click()}
        >
          {addable ? "Add to cart" : selectedVariant ? "Sold out" : "Select options"}
        </button>
      </div>
    </div>
  );
}

function ProductPageContent({
  product,
  details,
}: {
  product: ProductData;
  details: ProductDetails;
}) {
  const { selectedVariant } = useProductForm();

  return (
    <section className="max-w-page px-margin mx-auto w-full pb-4 md:pt-8">
      {/* The gallery takes two thirds of the row on tablets, and half from 64rem (three
          quarters of that), so on desktop the photo doesn't dwarf the details beside it. Not
          the core's `.product-grid`, whose fixed 2fr 1fr would override these columns. */}
      <div className="mb-16 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:gap-12 lg:grid-cols-2 lg:gap-16">
        <ProductGallery product={product} selectedVariant={selectedVariant} />
        <ProductInfo product={product} selectedVariant={selectedVariant} details={details} />
      </div>
      <StickyAddToCart product={product} />
    </section>
  );
}

function ProductJsonLd({ product, origin }: { product: ProductData; origin: string }) {
  const variant = product.selectedOrFirstAvailableVariant;
  const url = absoluteUrl(origin, `/products/${product.handle}`);
  const brand = productBrand(product.vendor);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description || undefined,
    brand: brand ? { "@type": "Brand", name: brand } : undefined,
    image: product.images.nodes.map((image) => image.url),
    sku: variant?.sku || undefined,
    category: readableLabel(product.productType) ?? undefined,
    url,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: product.priceRange.minVariantPrice.currencyCode,
      price: (variant?.price ?? product.priceRange.minVariantPrice).amount,
      availability: variant?.availableForSale
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };
  return <JsonLd data={jsonLd} />;
}

const RECENTLY_VIEWED_KEY = "pawven:recently-viewed";

/**
 * Products this browser viewed before, newest first. It loads with a plain `fetch` in try/catch,
 * not a fetcher: a fetcher sends a failure to the route's error boundary, which would replace the
 * product page the shopper is reading (docs/resilience-and-staging.md, row 11). Any failure here
 * just leaves the row out.
 */
function RecentlyViewed({ currentHandle }: { currentHandle: string }) {
  const [recent, setRecent] = useState<{ for: string; products: ProductCardData[] } | null>(null);

  useEffect(() => {
    let handles: string[] = [];
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_KEY) ?? "[]");
      if (Array.isArray(stored)) handles = stored.filter((h): h is string => typeof h === "string");
    } catch {
      handles = [];
    }

    const others = handles.filter((handle) => handle !== currentHandle).slice(0, 4);
    try {
      localStorage.setItem(
        RECENTLY_VIEWED_KEY,
        JSON.stringify([currentHandle, ...handles.filter((h) => h !== currentHandle)].slice(0, 12)),
      );
    } catch {
      // Storage unavailable (private mode): nothing to record.
    }

    if (others.length === 0) return;
    // Dropped when the shopper moves to another product first, so a slow answer can't land late.
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `${RECENTLY_VIEWED_ENDPOINT}?handles=${encodeURIComponent(others.join(","))}`,
          { signal: controller.signal, headers: { Accept: "application/json" } },
        );
        const products = response.ok ? readProductCards(await response.json()) : null;
        if (products) setRecent({ for: currentHandle, products });
      } catch {
        // Offline, aborted or an unreadable answer: the row stays hidden.
      }
    })();
    return () => controller.abort();
  }, [currentHandle]);

  const products = recent?.for === currentHandle ? recent.products : [];
  if (products.length === 0) return null;

  return (
    <section
      className="max-w-page px-margin mx-auto w-full pb-20"
      aria-labelledby="recently-viewed-heading"
    >
      <h2
        id="recently-viewed-heading"
        className="font-heading text-on-surface mb-8 text-[clamp(1.5rem,0.495rem_+_1.65vw,2rem)] leading-[1.05] font-semibold tracking-[-0.02em]"
      >
        Recently viewed
      </h2>
      <ul role="list" className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
        {products.map((product) => (
          <li key={product.handle}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RelatedProducts({ products }: { products: RelatedProduct[] }) {
  if (products.length === 0) return null;

  return (
    <section
      className="max-w-page px-margin mx-auto w-full pt-4 pb-16"
      aria-labelledby="related-products-heading"
    >
      <div className="border-border border-t pt-14">
        <ProductCarousel
          heading={{
            id: "related-products-heading",
            text: "You may also like",
            className:
              "font-heading text-on-surface text-[clamp(1.5rem,0.495rem_+_1.65vw,2rem)] leading-[1.05] font-semibold tracking-[-0.02em]",
          }}
          link={{ to: "/collections/all", label: "Shop all" }}
          products={products}
        />
      </div>
    </section>
  );
}

export default function ProductRoute({ loaderData }: Route.ComponentProps) {
  const { product, relatedProducts, details, origin } = loaderData;
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <ProductProvider
      product={product}
      onSelect={(result) => {
        const url = variantUrl(
          product,
          result.selectedOptions,
          result.selectedVariant?.product?.handle,
          withoutNewsletterOutcome(new URLSearchParams(location.search)),
        );
        void navigate(url, {
          replace: true,
          preventScrollReset: true,
          ...(result.status === "resolved" ? { defaultShouldRevalidate: false } : {}),
        });
      }}
    >
      <ProductViewedTracker product={product} />
      <ProductJsonLd product={product} origin={origin} />
      <main className="flex-1" id="main-content" tabIndex={-1}>
        <ProductPageContent product={product} details={details} />
        {/* Keyed, so the next product's row starts at its first card. */}
        <RelatedProducts key={product.handle} products={relatedProducts} />
        <RecentlyViewed currentHandle={product.handle} />
      </main>
    </ProductProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
