import { AnalyticsEvent, getSortByValue } from "@shopify/hydrogen";
import { CollectionProvider } from "@shopify/hydrogen/react";
import { useEffect } from "react";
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
  FilterDrawer,
  LoadMore,
  Toolbar,
  useLoadMore,
} from "~/components/CollectionBrowse";
import { EmptyPanel, PET_ACTIONS } from "~/components/EmptyPanel";
import { ProductCard } from "~/components/ProductCard";
import { loadCollectionPage } from "~/lib/collection";
import { COLLECTION_PRODUCT_COUNT_LIMIT, formatProductCount } from "~/lib/collection-count";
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

const CATEGORY_THUMB = 52;

/**
 * The menu parent's categories as a row of links that wraps: "All dogs", then each stocked
 * sub-collection with its product count. On Dogs and Cats each link has a small photo from
 * 48rem, so the row works as the page's way in; on phones, and on a sub-collection, they're
 * plain, so the products stay high.
 */
function CategoryNav({
  family,
  currentHandle,
  withPhotos,
}: {
  family: NonNullable<Route.ComponentProps["loaderData"]["family"]>;
  currentHandle: string;
  withPhotos: boolean;
}) {
  const links = categoryLinks(family, currentHandle);
  if (links.length < 2) return null;
  return (
    <nav aria-label={`${family.parent.title} categories`} className="mt-6 md:mt-8">
      <ul role="list" className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.to} className="max-w-full">
            <Link
              to={link.to}
              aria-current={link.current ? "page" : undefined}
              preventScrollReset
              className={`pw-pill max-w-full focus-visible:outline-accent focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color] ${withPhotos ? "md:min-h-16 md:gap-3 md:py-1 md:ps-1 md:pe-4" : ""}`}
            >
              {withPhotos ? (
                <span
                  aria-hidden="true"
                  className="bg-surface-secondary hidden size-13 shrink-0 overflow-hidden md:block"
                >
                  {link.image ? (
                    <img
                      {...fixedWidthImage(link.image.url, CATEGORY_THUMB, 1)}
                      alt=""
                      width={CATEGORY_THUMB}
                      height={CATEGORY_THUMB}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : null}
                </span>
              ) : null}
              <span
                className={
                  withPhotos
                    ? "flex min-w-0 flex-col leading-tight max-md:flex-row max-md:items-baseline max-md:gap-2"
                    : "flex min-w-0 items-baseline gap-2"
                }
              >
                <span className="text-[0.9375rem] font-semibold break-words">{link.title}</span>
                {link.productCount === null ? null : (
                  <span className="text-[0.8125rem] font-normal opacity-80">
                    {withPhotos ? (
                      <>
                        <span className="md:hidden">
                          {Math.min(link.productCount, COLLECTION_PRODUCT_COUNT_LIMIT)}
                          <span className="sr-only">
                            {link.productCount === 1 ? " product" : " products"}
                          </span>
                        </span>
                        <span className="max-md:hidden">
                          {formatProductCount(link.productCount)}
                        </span>
                      </>
                    ) : (
                      <>
                        {Math.min(link.productCount, COLLECTION_PRODUCT_COUNT_LIMIT)}
                        <span className="sr-only">
                          {link.productCount === 1 ? " product" : " products"}
                        </span>
                      </>
                    )}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const HEADING_CLASS =
  "font-heading text-on-surface text-[clamp(2.25rem,1.6rem_+_2vw,3.25rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance";

/**
 * The top of the page, kept short so the products start high. Dogs and Cats ask "What does your
 * dog need?" with a small photo beside it (the collection's image in admin, from 48rem); a
 * sub-collection shows its title with the description beside it.
 */
function CollectionHeader({
  collection,
  branch,
  isLander,
}: {
  collection: CollectionData;
  branch: MenuBranch;
  isLander: boolean;
}) {
  const description = collection.description ? (
    <p className="text-on-surface-secondary max-w-[56ch] text-base leading-relaxed">
      {collection.description}
    </p>
  ) : null;

  if (!isLander) {
    return (
      <div>
        <Breadcrumb collection={collection} branch={branch} />
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3">
          <h1 className={HEADING_CLASS}>{collection.title}</h1>
          {description}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-stretch gap-x-14 gap-y-6">
      <div className="flex min-w-[min(100%,20rem)] flex-1 flex-col justify-center gap-3">
        <Breadcrumb collection={collection} branch={branch} />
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

// The grid's widest layout has four columns (`lg:grid-cols-4`), so its first row is four cards.
const FIRST_ROW_CARDS = 4;

function ProductGrid({ products }: { products: readonly ProductNode[] }) {
  if (products.length === 0) return null;

  return (
    <div className="px-1 contain-paint">
      <ul
        id="product-grid"
        data-testid="product-grid"
        role="list"
        className="grid grid-cols-2 gap-x-3 gap-y-9 md:grid-cols-3 md:gap-x-5 lg:grid-cols-4"
      >
        {products.map((product, index) => (
          <li key={`${product.handle}-${index}`}>
            {/* The first card holds the page's one high-priority image: the lander's photo is
                lazy and hidden on phones, so a product photo is the likeliest LCP. */}
            <ProductCard product={product} eager={index < FIRST_ROW_CARDS} priority={index === 0} />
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

  return (
    <section aria-labelledby="products-heading" className="mt-8 md:mt-10">
      <h2 id="products-heading" className="sr-only">
        Products
      </h2>
      <Toolbar
        countText={count}
        sortOptions={COLLECTION_SORT_OPTIONS}
        defaultSortValue={defaultSortValue}
        filterButtonAtAllWidths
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
          <ProductGrid products={nodes} />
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
      <FilterDrawer
        availableFilters={loaderData.availableFilters}
        currencyCode={loaderData.currencyCode}
        resultsLabel={pageInfo.hasNextPage ? "Show products" : `Show ${count}`}
      />
    </section>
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
          <CollectionHeader collection={collection} branch={branch} isLander={isLander} />
          {family ? (
            <CategoryNav family={family} currentHandle={collection.handle} withPhotos={isLander} />
          ) : null}
          <CollectionResults loaderData={loaderData} />
          <BeforeYouBuy />
        </div>
      </main>
    </CollectionProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
