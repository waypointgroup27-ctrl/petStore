import { AnalyticsEvent, getSortByValue } from "@shopify/hydrogen";
import { CollectionProvider } from "@shopify/hydrogen/react";
import { useEffect, useRef } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from "react-router";

import {
  ActiveFilterChips,
  COLLECTION_SORT_OPTIONS,
  FacetForm,
  FilterDrawer,
  LoadMore,
  Toolbar,
  useLoadMore,
} from "~/components/CollectionBrowse";
import { EmptyPanel, PET_ACTIONS } from "~/components/EmptyPanel";
import { ProductCard } from "~/components/ProductCard";
import { loadCollectionPage } from "~/lib/collection";
import { formatProductCount } from "~/lib/collection-count";
import { categoryLinks, hasActiveFilters, landerHeading } from "~/lib/collection-page";
import { fixedWidthImage, imageAtWidth, imageSrcSet } from "~/lib/image";
import { findMenuBranch, type NavItem } from "~/lib/menu";
import { withoutNewsletterOutcome } from "~/lib/newsletter";
import { storefrontClientContext } from "~/lib/storefront";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/collection";

export function meta({ data, matches }: Route.MetaArgs) {
  const shopName = getShopNameFromRootMatch(matches[0]);
  const collection = data?.collection;
  // The loader threw: the ErrorBoundary renders its own <title>.
  if (!collection) return [];
  const description =
    collection.seo?.description ||
    collection.description ||
    `Shop ${collection.title} at ${shopName}.`;
  return [
    { title: collection.seo?.title || formatPageTitle(collection.title, shopName) },
    { name: "description", content: description.slice(0, 160) },
  ];
}

type MenuBranch = { parent: NavItem; isParent: boolean } | null;

function useMenuBranch(path: string): MenuBranch {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  return findMenuBranch(rootData?.menus.main ?? [], path);
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const handle = params.handle;
  if (!handle) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  return loadCollectionPage({ storefrontClient, handle, request, withFamily: true });
}

type CollectionData = Route.ComponentProps["loaderData"]["collection"];
type ProductNode = Route.ComponentProps["loaderData"]["products"][number];

function CollectionViewedTracker({ collection }: { collection: CollectionData }) {
  useEffect(() => {
    window.Shopify?.analytics?.publish(AnalyticsEvent.COLLECTION_VIEWED, {
      collection: {
        id: collection.id,
        handle: collection.handle,
      },
    });
  }, [collection.id, collection.handle]);

  return null;
}

function BreadcrumbJsonLd({
  collection,
  origin,
  branch,
}: {
  collection: CollectionData;
  origin: string;
  branch: MenuBranch;
}) {
  const trail = [
    { name: "Home", item: `${origin}/` },
    ...(branch && !branch.isParent && !branch.parent.external
      ? [{ name: branch.parent.title, item: `${origin}${branch.parent.to}` }]
      : []),
    { name: collection.title, item: `${origin}/collections/${collection.handle}` },
  ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      ...entry,
    })),
  };

  return <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>;
}

// The photo is 52px square in a pill from 48rem, and about 118px square in a phone tile.
const CATEGORY_THUMB = 52;
const CATEGORY_TILE_THUMB = 118;

/**
 * The menu parent's categories: "All dogs", then each stocked sub-collection with its product
 * count. From 48rem a row of pills that wraps, each with a small photo. On phones a row of
 * boxed photo tiles that scrolls sideways and runs off the edge, so it stays one row high and
 * shows there's more. The current one is filled in both. With a mouse (a desktop zoomed in far
 * enough to get the phone layout) previous and next buttons scroll the row, since swiping isn't
 * possible and the scrollbar is hidden (docs/accessibility.md §5.11, 2.5.7).
 */
function CategoryNav({
  family,
  currentHandle,
}: {
  family: NonNullable<Route.ComponentProps["loaderData"]["family"]>;
  currentHandle: string;
}) {
  const trackRef = useRef<HTMLUListElement>(null);
  const links = categoryLinks(family, currentHandle);
  if (links.length < 2) return null;

  const scroll = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  return (
    <nav aria-label={`${family.parent.title} categories`} className="mt-6 md:mt-8">
      {/* On phones the list bleeds to the screen edges; py-1 keeps the focus ring inside the
          scroll box, which would otherwise clip it. */}
      <ul
        ref={trackRef}
        role="list"
        className="max-md:-mx-margin max-md:px-margin max-md:scroll-px-margin scrollbar-none flex gap-2 max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto max-md:py-1 md:flex-wrap"
      >
        {links.map((link) => (
          <li key={link.to} className="flex shrink-0 max-md:snap-start md:max-w-full">
            <Link
              to={link.to}
              aria-current={link.current ? "page" : undefined}
              preventScrollReset
              className="pw-pill focus-visible:outline-accent max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color] max-md:w-[8.25rem] max-md:flex-col max-md:items-stretch max-md:gap-2 max-md:p-1.5 max-md:pb-2.5 md:min-h-16 md:gap-3 md:py-1 md:ps-1 md:pe-4"
            >
              <span
                aria-hidden="true"
                className="bg-surface-secondary block shrink-0 overflow-hidden max-md:aspect-square max-md:w-full md:size-13"
              >
                {link.image ? (
                  <picture>
                    <source
                      media="(max-width: 47.99rem)"
                      srcSet={fixedWidthImage(link.image.url, CATEGORY_TILE_THUMB, 1).srcSet}
                    />
                    <img
                      {...fixedWidthImage(link.image.url, CATEGORY_THUMB, 1)}
                      alt=""
                      width={CATEGORY_THUMB}
                      height={CATEGORY_THUMB}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </picture>
                ) : null}
              </span>
              <span className="flex min-w-0 flex-col leading-tight max-md:gap-0.5 max-md:px-1">
                <span className="text-sm font-semibold break-words md:text-[0.9375rem]">
                  {link.title}
                </span>
                {link.productCount === null ? null : (
                  <span className="text-[0.8125rem] font-normal opacity-80">
                    {formatProductCount(link.productCount)}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-2 hidden justify-end gap-2 pointer-fine:max-md:flex">
        <button
          type="button"
          className={SCROLL_BUTTON}
          onClick={() => scroll(-1)}
          aria-label="Scroll categories left"
        >
          <img src="/icons/icon-chevron-left.svg" alt="" className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={SCROLL_BUTTON}
          onClick={() => scroll(1)}
          aria-label="Scroll categories right"
        >
          <img src="/icons/icon-chevron-right.svg" alt="" className="size-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

const SCROLL_BUTTON =
  "border-border text-on-surface hover:bg-surface-secondary focus-visible:outline-accent inline-flex size-12 cursor-pointer items-center justify-center rounded-[2px] border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

const HEADING_CLASS =
  "font-heading text-on-surface text-[clamp(2.25rem,1.6rem_+_2vw,3.25rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance";

/**
 * The top of the page, kept short so the products start high. Dogs and Cats ask "What does your
 * dog need?" with a small photo beside it (the collection's image in admin, from 48rem); a
 * sub-collection shows its title with the description beside it.
 */
function CollectionHeader({
  collection,
  isLander,
}: {
  collection: CollectionData;
  isLander: boolean;
}) {
  const description = collection.description ? (
    <p className="text-on-surface-secondary max-w-[56ch] text-base leading-relaxed">
      {collection.description}
    </p>
  ) : null;

  if (!isLander) {
    return (
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3">
        <h1 className={HEADING_CLASS}>{collection.title}</h1>
        {description}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-stretch gap-x-14 gap-y-6">
      <div className="flex min-w-[min(100%,20rem)] flex-1 flex-col justify-center gap-3">
        <h1 className={HEADING_CLASS}>{landerHeading(collection.handle, collection.title)}</h1>
        {description}
      </div>
      {collection.image ? (
        <div className="bg-surface-secondary hidden aspect-[21/11] w-[26.25rem] shrink overflow-hidden md:block">
          <img
            src={imageAtWidth(collection.image.url, 420, 21 / 11, collection.image)}
            srcSet={imageSrcSet(collection.image.url, PHOTO_WIDTHS, 21 / 11, collection.image)}
            sizes="26.25rem"
            alt=""
            width={420}
            height={220}
            loading="lazy"
            className="size-full object-cover"
          />
        </div>
      ) : null}
    </div>
  );
}

// The photo is drawn at most 26.25rem (420px) wide.
const PHOTO_WIDTHS = [420, 640, 840];

// The grid's widest layout has four columns (`xl:grid-cols-4`), so its first row is four cards.
const FIRST_ROW_CARDS = 4;

// How wide a card is drawn: two across on phones, three from 48rem; from 64rem three, then
// four from 80rem, beside the 16rem filter column (plus 2.5rem gap and the page margins).
const CARD_SIZES_WITH_SIDEBAR =
  "(min-width: 80rem) calc((min(100vw, 90rem) - 23.5rem) / 4), (min-width: 64rem) calc((100vw - 23.5rem) / 3), (min-width: 48rem) 33vw, 50vw";
const CARD_SIZES_FULL_WIDTH =
  "(min-width: 80rem) calc(min(100vw, 90rem) / 4), (min-width: 48rem) 33vw, 50vw";

function ProductGrid({
  products,
  withSidebar,
}: {
  products: readonly ProductNode[];
  withSidebar: boolean;
}) {
  if (products.length === 0) return null;

  return (
    <div className="px-1 contain-paint">
      <ul
        id="product-grid"
        data-testid="product-grid"
        role="list"
        className="grid grid-cols-2 gap-x-3 gap-y-9 md:grid-cols-3 md:gap-x-5 xl:grid-cols-4"
      >
        {products.map((product, index) => (
          <li key={`${product.handle}-${index}`}>
            {/* The first card holds the page's one high-priority image: the lander's photo is
                lazy and hidden on phones, so a product photo is the likeliest LCP. */}
            <ProductCard
              product={product}
              eager={index < FIRST_ROW_CARDS}
              priority={index === 0}
              sizes={withSidebar ? CARD_SIZES_WITH_SIDEBAR : CARD_SIZES_FULL_WIDTH}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyState({ collectionPath, filtered }: { collectionPath: string; filtered: boolean }) {
  if (!filtered) {
    return (
      <EmptyPanel heading="Nothing here yet" actions={PET_ACTIONS}>
        There are no products in this collection right now.
      </EmptyPanel>
    );
  }
  return (
    <EmptyPanel
      heading="No products match these filters"
      actions={[{ to: collectionPath, label: "Clear all filters", preventScrollReset: true }]}
    >
      Try removing a filter to see more products in this collection.
    </EmptyPanel>
  );
}

/** "12 products", or "Showing 48" while more are still to load. */
function countText(count: number, hasNextPage: boolean): string {
  if (hasNextPage) return `Showing ${count}`;
  return `${count} ${count === 1 ? "product" : "products"}`;
}

function CollectionResults({ loaderData }: { loaderData: Route.ComponentProps["loaderData"] }) {
  const location = useLocation();
  const navigation = useNavigation();
  const isUpdating =
    navigation.state === "loading" &&
    navigation.location?.pathname === location.pathname &&
    navigation.location.search !== location.search;
  const collectionPath = `/collections/${loaderData.collection.handle}`;
  const { nodes, pageInfo, announcement, failure, isLoading, loadMore } = useLoadMore(
    loaderData.products,
    loaderData.pageInfo,
    countText(loaderData.products.length, loaderData.pageInfo.hasNextPage),
  );
  const defaultSortValue = getSortByValue("COLLECTION_DEFAULT", false);
  const count = countText(nodes.length, pageInfo.hasNextPage);
  const hasFilters = loaderData.availableFilters.length > 0;

  return (
    <div
      className={`mt-8 md:mt-10 ${hasFilters ? "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start lg:gap-10" : ""}`}
    >
      {/* From 64rem the filters stay open beside the products; below that they're in the
          bottom-sheet drawer. Sticky below the sticky header (4.5rem at most), and scrollable
          on its own if a long filter list is taller than the window, so nothing is ever hidden
          under the header or off-screen (2.4.11). The 0.25rem padding (cancelled by the
          negative margin) keeps focus rings inside the scroll box, which would clip them. */}
      {hasFilters ? (
        <aside
          aria-labelledby="filters-heading"
          className="hidden lg:sticky lg:top-24 lg:-m-1 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:p-1"
        >
          <h2
            id="filters-heading"
            className="font-heading text-on-surface border-border border-b pb-3 text-lg font-semibold"
          >
            Filters
          </h2>
          <FacetForm
            availableFilters={loaderData.availableFilters}
            currencyCode={loaderData.currencyCode}
          />
        </aside>
      ) : null}
      <section aria-labelledby="products-heading" className="min-w-0">
        <h2 id="products-heading" className="sr-only">
          Products
        </h2>
        <Toolbar
          countText={count}
          sortOptions={COLLECTION_SORT_OPTIONS}
          defaultSortValue={defaultSortValue}
          halvesOnPhones
        />
        <ActiveFilterChips
          basePath={collectionPath}
          clearAllTo={collectionPath}
          currencyCode={loaderData.currencyCode}
        />
        <div
          aria-busy={isUpdating}
          className={`motion-safe:transition-opacity motion-safe:duration-150 ${isUpdating ? "opacity-60" : "opacity-100"}`}
        >
          {nodes.length > 0 ? (
            <ProductGrid products={nodes} withSidebar={hasFilters} />
          ) : (
            <EmptyState
              collectionPath={collectionPath}
              filtered={hasActiveFilters(loaderData.dataSearch)}
            />
          )}
        </div>
        <LoadMore
          basePath={collectionPath}
          pageInfo={pageInfo}
          loadedCount={nodes.length}
          countLabel={`Showing ${nodes.length} products`}
          isLoading={isLoading}
          announcement={announcement}
          failure={failure}
          onLoad={loadMore}
        />
      </section>
      <FilterDrawer
        availableFilters={loaderData.availableFilters}
        currencyCode={loaderData.currencyCode}
        resultsLabel={pageInfo.hasNextPage ? "Show products" : `Show ${count}`}
      />
    </div>
  );
}

const SMALL_HEADING =
  "font-heading text-on-surface text-[clamp(1.375rem,1.1rem_+_0.8vw,1.75rem)] leading-tight font-semibold tracking-[-0.02em]";

const HELP_LINK = "text-on-surface inline-flex min-h-11 items-center underline underline-offset-4";

/**
 * Below the grid, never inside it: how products are chosen, and the help links shoppers look
 * for before they buy (Shopify admin › Content › Menus › `pawven-footer-help`).
 */
function BeforeYouBuy() {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const help = rootData?.menus.footerHelp ?? [];
  return (
    <section
      aria-label="About our products"
      className="border-on-surface mt-16 grid gap-10 border-t pt-10 md:mt-24 md:grid-cols-2 md:gap-16 md:pt-14"
    >
      <div className="flex max-w-[44ch] flex-col items-start gap-3">
        <h2 className={SMALL_HEADING}>How we choose</h2>
        <p className="text-on-surface text-base leading-relaxed">
          If a product doesn&rsquo;t make the everyday a little better for pets and the people who
          love them, it doesn&rsquo;t make the edit.
        </p>
        <Link to="/pages/about" className={`${HELP_LINK} font-semibold`}>
          Read our story
        </Link>
      </div>
      {help.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className={SMALL_HEADING}>Before you buy</h2>
          <ul role="list" className="flex flex-col">
            {help.map((item) => (
              <li key={item.id}>
                {item.external ? (
                  <a href={item.to} rel="noreferrer" className={HELP_LINK}>
                    {item.title}
                  </a>
                ) : (
                  <Link to={item.to} className={HELP_LINK}>
                    {item.title}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export default function CollectionRoute({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { collection, family } = loaderData;
  const branch = useMenuBranch(`/collections/${collection.handle}`);
  const isLander = Boolean(family?.isParent);
  return (
    <CollectionProvider
      data={{ handle: loaderData.collection.handle, dataSearch: loaderData.dataSearch }}
      urlSearch={searchParams.toString()}
      onChange={(search) => {
        const nextParams = withoutNewsletterOutcome(
          new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
        );
        nextParams.delete("after");
        const nextSearch = nextParams.toString();
        void navigate(
          { search: nextSearch ? `?${nextSearch}` : "" },
          {
            replace: searchParams.size > 0,
            preventScrollReset: true,
          },
        );
      }}
    >
      <CollectionViewedTracker collection={loaderData.collection} />
      <main className="flex-1" id="main-content" tabIndex={-1}>
        <BreadcrumbJsonLd collection={collection} origin={loaderData.origin} branch={branch} />
        <div className="max-w-page px-margin mx-auto w-full pt-6 pb-20 md:pt-10 md:pb-28">
          <CollectionHeader collection={collection} isLander={isLander} />
          {family ? <CategoryNav family={family} currentHandle={collection.handle} /> : null}
          <CollectionResults loaderData={loaderData} />
          <BeforeYouBuy />
        </div>
      </main>
    </CollectionProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
