import { AnalyticsEvent, getSortByValue } from "@shopify/hydrogen";
import { CollectionProvider } from "@shopify/hydrogen/react";
import { useEffect, type ReactNode } from "react";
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
import { LANDER_SECTION_HEADING, LanderMosaic } from "~/components/LanderMosaic";
import { ProductCard } from "~/components/ProductCard";
import { loadCollectionPage } from "~/lib/collection";
import {
  hasActiveFilters,
  keepLanderListing,
  LANDER_LISTING_FIELD,
  landerListingPath,
  productGridTakesPriority,
} from "~/lib/collection-page";
import { stockedMembers } from "~/lib/collection-family";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import { allProductsLabel, landerHeading, newInHeading } from "~/lib/lander-mosaic";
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
  // A lander's full listing (`?view=all`) is a different page from its mosaic: name it so.
  if (data.family?.isParent && !data.newest) {
    return [
      { title: formatPageTitle(allProductsLabel(collection.handle, collection.title), shopName) },
      { name: "description", content: description.slice(0, 160) },
    ];
  }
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

function Breadcrumb({ collection, branch }: { collection: CollectionData; branch: MenuBranch }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-5">
      <ol className="text-on-surface-secondary flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
        <li>
          <Link
            to="/"
            className="hover:text-on-surface inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current motion-safe:transition-[color,background-color]"
          >
            Home
          </Link>
        </li>
        <li aria-hidden="true" className="text-on-surface-secondary">
          /
        </li>
        {branch && !branch.isParent ? (
          <>
            <li>
              <Link
                to={branch.parent.to}
                className="hover:text-on-surface inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current motion-safe:transition-[color,background-color]"
              >
                {branch.parent.title}
              </Link>
            </li>
            <li aria-hidden="true" className="text-on-surface-secondary">
              /
            </li>
          </>
        ) : null}
        <li>
          <span aria-current="page" className="text-on-surface font-medium">
            {collection.title}
          </span>
        </li>
      </ol>
    </nav>
  );
}

function SubCollectionLinks({
  branch,
  currentPath,
  hiddenPaths,
}: {
  branch: MenuBranch;
  currentPath: string;
  hiddenPaths: ReadonlySet<string>;
}) {
  if (!branch || branch.parent.items.length === 0) return null;
  const { parent } = branch;
  const children = parent.items.filter((child) => !hiddenPaths.has(child.to));
  const pill =
    "pw-pill focus-visible:outline-accent focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color]";

  return (
    <nav aria-label={`${parent.title} categories`} className="-mx-margin mt-6">
      <ul
        role="list"
        className="px-margin flex gap-2 overflow-x-auto py-1"
        style={{ scrollbarWidth: "none" }}
      >
        <li>
          <Link
            to={parent.to}
            className={pill}
            aria-current={currentPath === parent.to ? "page" : undefined}
            preventScrollReset
          >
            All {parent.title}
          </Link>
        </li>
        {children.map((child) => (
          <li key={child.id}>
            <Link
              to={child.to}
              className={pill}
              aria-current={currentPath === child.to ? "page" : undefined}
              preventScrollReset
            >
              {child.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// The hero is the full content width (less 1rem margins) on phones, then a 16rem column from 48rem.
const HERO_SIZES = "(min-width: 48rem) 16rem, calc(100vw - 2rem)";
const HERO_WIDTHS = [256, 512, 768, 1024, 1440];

function CollectionHeader({
  collection,
  branch,
  hiddenPaths,
}: {
  collection: CollectionData;
  branch: MenuBranch;
  hiddenPaths: ReadonlySet<string>;
}) {
  const path = `/collections/${collection.handle}`;
  return (
    <div className="mb-10">
      <div className="grid gap-6 md:grid-cols-[1fr_16rem] md:items-start">
        <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-12">
          <h1 className="font-heading text-on-surface text-[clamp(2.25rem,1.125rem_+_3.75vw,4.25rem)] leading-none font-semibold tracking-[-0.03em] text-balance">
            {collection.title}
          </h1>
          {collection.description ? (
            <p className="text-on-surface/80 max-w-[52ch] text-base leading-relaxed">
              {collection.description}
            </p>
          ) : null}
        </div>
        {collection.image ? (
          <div className="bg-surface-secondary aspect-landscape rounded-card overflow-hidden">
            <img
              src={imageAtWidth(collection.image.url, 768, 16 / 9, collection.image)}
              srcSet={imageSrcSet(collection.image.url, HERO_WIDTHS, 16 / 9, collection.image)}
              sizes={HERO_SIZES}
              alt={collection.image.altText ?? collection.title}
              width={collection.image.width ?? undefined}
              height={collection.image.height ?? undefined}
              className="h-full w-full object-cover"
              loading="eager"
              fetchPriority="high"
            />
          </div>
        ) : null}
      </div>
      <SubCollectionLinks branch={branch} currentPath={path} hiddenPaths={hiddenPaths} />
    </div>
  );
}

const LANDER_HEADING_ID = "lander-heading";
const ALL_PRODUCTS_ID = "all-products";

const LANDER_LINK =
  "text-on-surface inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

/**
 * The top of a menu parent's page (Dogs, Cats): "What does your dog need?", the collection's
 * description (Shopify admin › Products › Collections), and a link to every product.
 * The mosaic below it is the page's main content, so there's no photo here.
 */
function LanderIntro({ collection, branch }: { collection: CollectionData; branch: MenuBranch }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 md:mb-8">
      <div className="min-w-0">
        <Breadcrumb collection={collection} branch={branch} />
        <h1
          id={LANDER_HEADING_ID}
          className="font-heading text-on-surface text-[clamp(2.25rem,1.4rem_+_3vw,4rem)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance"
        >
          {landerHeading(collection.handle, collection.title)}
        </h1>
        {collection.description ? (
          <p className="text-on-surface-secondary mt-3 max-w-[38rem] text-base leading-relaxed md:text-lg">
            {collection.description}
          </p>
        ) : null}
      </div>
      <Link
        to={`${landerListingPath(collection.handle)}#${ALL_PRODUCTS_ID}`}
        className={LANDER_LINK}
      >
        {allProductsLabel(collection.handle, collection.title)}
      </Link>
    </div>
  );
}

const NEW_IN_HEADING_ID = "new-in-heading";
// With a full five, whole rows only: four cards in two columns on phones, three on tablets,
// all five from lg.
const NEW_IN_HIDDEN: readonly string[] = ["", "", "", "md:max-lg:hidden", "max-lg:hidden"];

/**
 * A lander's newest products in one row under the mosaic: "New in for dogs". The lander is a
 * way in, not a listing, so the full grid with filters sits behind the "All dog products" link.
 */
function LanderNewIn({
  collection,
  products,
  priorityFirst,
}: {
  collection: CollectionData;
  products: readonly ProductNode[];
  /** The first card takes the page's one high-priority image (the first tile has no photo). */
  priorityFirst: boolean;
}) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={NEW_IN_HEADING_ID}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2 md:mb-8">
        <h2 id={NEW_IN_HEADING_ID} className={LANDER_SECTION_HEADING}>
          {newInHeading(collection.handle)}
        </h2>
        <Link to={landerListingPath(collection.handle)} className={LANDER_LINK}>
          {allProductsLabel(collection.handle, collection.title)}
        </Link>
      </div>
      <ul role="list" className="grid grid-cols-2 gap-x-3 gap-y-9 md:grid-cols-3 lg:grid-cols-5">
        {products.map((product, index) => (
          <li key={product.handle} className={NEW_IN_HIDDEN[index]}>
            <ProductCard product={product} priority={priorityFirst && index === 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// The grid's widest layout has three columns (`lg:grid-cols-3`), so its first row is three cards.
const FIRST_ROW_CARDS = 3;

function ProductGrid({
  products,
  priorityFirst,
}: {
  products: readonly ProductNode[];
  /**
   * Give the first card the page's one high-priority image. Only when the collection has no
   * hero image: the hero gets it otherwise.
   */
  priorityFirst: boolean;
}) {
  if (products.length === 0) return null;

  return (
    <div className="px-1 contain-paint">
      <ul
        id="product-grid"
        data-testid="product-grid"
        role="list"
        className="grid grid-cols-2 gap-x-3 gap-y-9 lg:grid-cols-3"
      >
        {products.map((product, index) => (
          <li key={`${product.handle}-${index}`}>
            <ProductCard
              product={product}
              eager={index < FIRST_ROW_CARDS}
              priority={priorityFirst && index === 0}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyState({ collectionPath, filtered }: { collectionPath: string; filtered: boolean }) {
  if (!filtered) {
    // A collection with nothing in it yet (a lander tile can link to one).
    return (
      <EmptyPanel heading="Nothing here yet" actions={PET_ACTIONS}>
        There are no products in this collection right now.
      </EmptyPanel>
    );
  }
  return (
    <EmptyPanel
      heading="No products found"
      actions={[{ to: collectionPath, label: "Clear all filters", preventScrollReset: true }]}
    >
      Try removing filters to see more products in this collection.
    </EmptyPanel>
  );
}

function CollectionResults({
  loaderData,
  hasVisibleHeading = false,
  takesPriority,
  listingPath,
  extraHiddenInputs,
}: {
  loaderData: Route.ComponentProps["loaderData"];
  /** The page shows its own heading above the products, so skip the hidden one. */
  hasVisibleHeading?: boolean;
  /** The first card takes the page's one high-priority image (`productGridTakesPriority`). */
  takesPriority: boolean;
  /** Where "Clear all" goes: the collection, or a lander's `?view=all` listing. */
  listingPath: string;
  /** Hidden fields the sort and filter forms submit too (a lander's `view=all`). */
  extraHiddenInputs?: ReactNode;
}) {
  const location = useLocation();
  const navigation = useNavigation();
  const isUpdating =
    navigation.state === "loading" &&
    navigation.location?.pathname === location.pathname &&
    navigation.location.search !== location.search;
  const collectionPath = `/collections/${loaderData.collection.handle}`;
  const countText = (count: number) => `Showing ${count}`;
  const { nodes, pageInfo, announcement, failure, isLoading, loadMore } = useLoadMore(
    loaderData.products,
    loaderData.pageInfo,
    countText(loaderData.products.length),
  );
  const defaultSortValue = getSortByValue("COLLECTION_DEFAULT", false);

  return (
    <>
      <Toolbar
        countText={countText(nodes.length)}
        sortOptions={COLLECTION_SORT_OPTIONS}
        defaultSortValue={defaultSortValue}
        extraHiddenInputs={extraHiddenInputs}
      />
      <ActiveFilterChips
        basePath={listingPath}
        clearAllTo={listingPath}
        currencyCode={loaderData.currencyCode}
      />
      {hasVisibleHeading ? null : <h2 className="sr-only">Products</h2>}
      <div
        aria-busy={isUpdating}
        className={`motion-safe:transition-opacity motion-safe:duration-150 ${isUpdating ? "opacity-60" : "opacity-100"}`}
      >
        {nodes.length > 0 ? (
          <ProductGrid products={nodes} priorityFirst={takesPriority} />
        ) : (
          <EmptyState
            collectionPath={listingPath}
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
      <FilterDrawer
        availableFilters={loaderData.availableFilters}
        currencyCode={loaderData.currencyCode}
        extraHiddenInputs={extraHiddenInputs}
      />
    </>
  );
}

export default function CollectionRoute({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { collection, family } = loaderData;
  const branch = useMenuBranch(`/collections/${collection.handle}`);
  const stocked = family ? stockedMembers(family, collection.handle) : [];
  // Sub-collections with no products yet get no link, so nobody lands on an empty page.
  const hiddenPaths = new Set(
    (family?.members ?? [])
      .filter((member) => !stocked.includes(member))
      .map((member) => `/collections/${member.handle}`),
  );
  // The lander's mosaic shows every sub-collection in the menu, empty ones too (the owner's
  // choice, so the grid stays whole while the catalogue grows).
  const mosaicMembers = family?.isParent ? family.members : [];
  const isLander = mosaicMembers.length > 0;
  // The page's one high-priority image: the first tile's photo, else the first product card's.
  const firstTileHasImage = Boolean(mosaicMembers[0]?.image);
  // The loader sends the newest products only for a lander's short view; `?view=all`, a
  // filter or a sort shows the full listing instead.
  const newest = isLander ? loaderData.newest : null;
  const listingHiddenInputs = isLander ? (
    <input type="hidden" {...LANDER_LISTING_FIELD} />
  ) : undefined;
  const takesPriority = productGridTakesPriority({
    isLander,
    firstTileHasImage,
    collectionHasImage: Boolean(collection.image),
  });
  return (
    <CollectionProvider
      data={{ handle: loaderData.collection.handle, dataSearch: loaderData.dataSearch }}
      urlSearch={searchParams.toString()}
      onChange={(search) => {
        const changed = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
        const nextParams = withoutNewsletterOutcome(
          isLander ? keepLanderListing(changed) : changed,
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
        <div className="max-w-page px-margin mx-auto w-full py-8 md:py-12">
          {isLander ? (
            <>
              <LanderIntro collection={collection} branch={branch} />
              <LanderMosaic
                members={mosaicMembers}
                priorityFirst={firstTileHasImage}
                labelledBy={LANDER_HEADING_ID}
              />
              {newest ? null : (
                <h2
                  id={ALL_PRODUCTS_ID}
                  // Clear the sticky header when the intro's link jumps here.
                  className={`${LANDER_SECTION_HEADING} mb-6 scroll-mt-24 md:mb-9`}
                >
                  {allProductsLabel(collection.handle, collection.title)}
                </h2>
              )}
            </>
          ) : (
            <>
              <Breadcrumb collection={collection} branch={branch} />
              <CollectionHeader collection={collection} branch={branch} hiddenPaths={hiddenPaths} />
            </>
          )}
          {newest ? (
            <LanderNewIn collection={collection} products={newest} priorityFirst={takesPriority} />
          ) : (
            <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
              <aside className="hidden lg:block" aria-label="Filters">
                <div className="sticky top-8">
                  <h2 className="type-heading-sm text-on-surface mb-2">Filters</h2>
                  <FacetForm
                    availableFilters={loaderData.availableFilters}
                    currencyCode={loaderData.currencyCode}
                    extraHiddenInputs={listingHiddenInputs}
                  />
                </div>
              </aside>
              <div>
                <CollectionResults
                  loaderData={loaderData}
                  hasVisibleHeading={isLander}
                  takesPriority={takesPriority}
                  extraHiddenInputs={listingHiddenInputs}
                  listingPath={
                    isLander
                      ? landerListingPath(collection.handle)
                      : `/collections/${collection.handle}`
                  }
                />
              </div>
            </div>
          )}
        </div>
      </main>
    </CollectionProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
