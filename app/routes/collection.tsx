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
  FacetForm,
  FilterDrawer,
  LoadMore,
  Toolbar,
  useLoadMore,
} from "~/components/CollectionBrowse";
import { ProductCard } from "~/components/ProductCard";
import { loadCollectionPage } from "~/lib/collection";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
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
  return loadCollectionPage({ storefrontClient, handle, request });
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

function SubCollectionLinks({ branch, currentPath }: { branch: MenuBranch; currentPath: string }) {
  if (!branch || branch.parent.items.length === 0) return null;
  const { parent } = branch;
  const pillClass =
    "focus-visible:outline-accent inline-flex min-h-11 items-center rounded-[2px] border px-4 text-sm font-medium whitespace-nowrap no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color]";
  const pill = (active: boolean) =>
    `${pillClass} ${active ? "border-on-surface bg-on-surface text-surface" : "border-border-control text-on-surface hover:border-on-surface"}`;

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
            className={pill(currentPath === parent.to)}
            aria-current={currentPath === parent.to ? "page" : undefined}
            preventScrollReset
          >
            All {parent.title}
          </Link>
        </li>
        {parent.items.map((child) => (
          <li key={child.id}>
            <Link
              to={child.to}
              className={pill(currentPath === child.to)}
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
}: {
  collection: CollectionData;
  branch: MenuBranch;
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
      <SubCollectionLinks branch={branch} currentPath={path} />
    </div>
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

function EmptyState({ collectionPath }: { collectionPath: string }) {
  return (
    <div className="border-border bg-surface-secondary rounded-card border p-8 text-center">
      <h2 className="type-heading-md text-on-surface">No products found</h2>
      <p className="text-on-surface-secondary mt-2 text-sm">
        Try removing filters to see more products in this collection.
      </p>
      <Link
        to={collectionPath}
        preventScrollReset
        className="rounded-button button-primary focus-visible:outline-accent mt-6 inline-flex h-11 items-center justify-center px-4 text-sm font-medium no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97]"
      >
        Clear all filters
      </Link>
    </div>
  );
}

function CollectionResults({ loaderData }: { loaderData: Route.ComponentProps["loaderData"] }) {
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
      />
      <ActiveFilterChips
        basePath={collectionPath}
        clearAllTo={collectionPath}
        currencyCode={loaderData.currencyCode}
      />
      <h2 className="sr-only">Products</h2>
      <div
        aria-busy={isUpdating}
        className={`motion-safe:transition-opacity motion-safe:duration-150 ${isUpdating ? "opacity-60" : "opacity-100"}`}
      >
        {nodes.length > 0 ? (
          <ProductGrid products={nodes} priorityFirst={!loaderData.collection.image} />
        ) : (
          <EmptyState collectionPath={collectionPath} />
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
      />
    </>
  );
}

export default function CollectionRoute({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const branch = useMenuBranch(`/collections/${loaderData.collection.handle}`);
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
        <div className="max-w-page px-margin mx-auto w-full py-8 md:py-12">
          <BreadcrumbJsonLd
            collection={loaderData.collection}
            origin={loaderData.origin}
            branch={branch}
          />
          <Breadcrumb collection={loaderData.collection} branch={branch} />
          <CollectionHeader collection={loaderData.collection} branch={branch} />
          <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
            <aside className="hidden lg:block" aria-label="Filters">
              <div className="sticky top-8">
                <h2 className="type-heading-sm text-on-surface mb-2">Filters</h2>
                <FacetForm
                  availableFilters={loaderData.availableFilters}
                  currencyCode={loaderData.currencyCode}
                />
              </div>
            </aside>
            <div>
              <CollectionResults loaderData={loaderData} />
            </div>
          </div>
        </div>
      </main>
    </CollectionProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
