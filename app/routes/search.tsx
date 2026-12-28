import {
  AnalyticsEvent,
  createPredictiveSearchFormRegister,
  getSortByValue,
} from "@shopify/hydrogen";
import { CollectionProvider } from "@shopify/hydrogen/react";
import { useEffect } from "react";
import { Link, useLocation, useNavigate, useNavigation, useSearchParams } from "react-router";

import { CloseIcon, SearchIcon } from "~/components/Icons";
import {
  ActiveFilterChips,
  FacetForm,
  FilterDrawer,
  LoadMore,
  SEARCH_SORT_OPTIONS,
  Toolbar,
  useLoadMore,
} from "~/components/CollectionBrowse";
import { EmptyPanel, PET_ACTIONS } from "~/components/EmptyPanel";
import { ProductCard, type ProductCardData } from "~/components/ProductCard";
import { hasActiveFilters } from "~/lib/collection-page";
import { withoutNewsletterOutcome } from "~/lib/newsletter";
import { loadSearchPage, type SearchPageData } from "~/lib/search";
import { storefrontClientContext } from "~/lib/storefront";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";
import { buttonClass } from "~/lib/ui";

import type { Route } from "./+types/search";

export function meta({ error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [];
  const shopName = getShopNameFromRootMatch(matches[0]);
  return [
    { title: formatPageTitle("Search", shopName) },
    {
      name: "description",
      content: `Search products at ${shopName}.`,
    },
  ];
}

export async function loader({ context, request }: Route.LoaderArgs) {
  const storefrontClient = context.get(storefrontClientContext);
  return loadSearchPage({ storefrontClient, request });
}

type PerformedSearchData = Extract<SearchPageData, { performed: true }>;

function SearchViewedTracker({
  searchTerm,
  totalCount,
}: {
  searchTerm: string;
  totalCount: number;
}) {
  useEffect(() => {
    if (!searchTerm) return;

    window.Shopify?.analytics?.publish(AnalyticsEvent.SEARCH_VIEWED, {
      searchTerm,
      searchResults: { totalCount },
    });
  }, [searchTerm, totalCount]);

  return null;
}

function BreadcrumbJsonLd({ origin }: { origin: string }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${origin}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Search",
        item: `${origin}/search`,
      },
    ],
  };

  return <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>;
}

const registerSearchForm = createPredictiveSearchFormRegister();

function SearchHeader({ term }: { term: string }) {
  return (
    <div className="mb-8">
      <h1 className="font-heading text-on-surface mb-6 text-[clamp(2rem,1.55rem_+_1.8vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance">
        {term ? <>Results for “{term}”</> : "Search"}
      </h1>
      <form action="/search" method="get" role="search" aria-label="Search" className="max-w-xl">
        <label htmlFor="search-q" className="text-on-surface mb-1.5 block text-sm font-semibold">
          Search products
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span
              className="text-on-surface-secondary pointer-events-none absolute start-3 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center"
              aria-hidden="true"
            >
              <SearchIcon className="size-5" />
            </span>
            <input
              key={term}
              {...registerSearchForm("query")}
              id="search-q"
              defaultValue={term}
              className="peer h-12 w-full ps-10 pe-12"
            />
            {term ? (
              <Link
                to="/search"
                aria-label="Clear search"
                className="text-on-surface-secondary hover:text-on-surface absolute end-0 top-1/2 inline-flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm motion-safe:transition-[color,background-color]"
              >
                <CloseIcon className="size-5" />
              </Link>
            ) : null}
          </div>
          <button type="submit" className={buttonClass("primary", "cursor-pointer")}>
            Search
          </button>
        </div>
      </form>
    </div>
  );
}

function searchTermHiddenInput(term: string) {
  return <input type="hidden" name="q" value={term} />;
}

// The grid's widest layout has three columns (`lg:grid-cols-3`), so its first row is three cards.
const FIRST_ROW_CARDS = 3;

function ProductGrid({ products }: { products: readonly ProductCardData[] }) {
  return (
    <div className="-m-2 p-2 contain-paint">
      <ul
        id="product-grid"
        data-testid="product-grid"
        role="list"
        className="grid grid-cols-2 gap-x-3 gap-y-9 lg:grid-cols-3"
      >
        {products.map((product, index) => (
          <li key={`${product.handle}-${index}`}>
            <ProductCard product={product} eager={index < FIRST_ROW_CARDS} priority={index === 0} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoResults({ term }: { term: string }) {
  return (
    <EmptyPanel heading={`No results for “${term}”`} actions={PET_ACTIONS}>
      Check the spelling, try a different word, or browse by pet.
    </EmptyPanel>
  );
}

function SearchResults({ loaderData }: { loaderData: PerformedSearchData }) {
  const location = useLocation();
  const navigation = useNavigation();
  const isUpdating =
    navigation.state === "loading" &&
    navigation.location?.pathname === location.pathname &&
    navigation.location.search !== location.search;
  const countText = (count: number) => `${count} results found for “${loaderData.searchTerm}”`;
  const { nodes, pageInfo, announcement, failure, isLoading, loadMore } = useLoadMore(
    loaderData.products,
    loaderData.pageInfo,
    countText(loaderData.products.length),
  );
  const defaultSortValue = getSortByValue("RELEVANCE", false);
  const searchPath = `/search?q=${encodeURIComponent(loaderData.searchTerm)}`;
  const hiddenQuery = searchTermHiddenInput(loaderData.searchTerm);

  // Filtered down to nothing, the filters stay: one of them is what the shopper is changing.
  if (nodes.length === 0 && !hasActiveFilters(loaderData.dataSearch)) {
    return <NoResults term={loaderData.searchTerm} />;
  }

  return (
    <>
      <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
        {/* Sticks below the header and scrolls on its own, as on collection pages (collection.tsx). */}
        <aside
          className="hidden lg:sticky lg:top-24 lg:-m-1 lg:block lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:p-1"
          aria-label="Filters"
        >
          <h2 className="type-heading-sm text-on-surface mb-2">Filters</h2>
          <FacetForm
            availableFilters={loaderData.availableFilters}
            currencyCode={loaderData.currencyCode}
            extraHiddenInputs={searchTermHiddenInput(loaderData.searchTerm)}
          />
        </aside>
        <div>
          <Toolbar
            countText={countText(nodes.length)}
            sortOptions={SEARCH_SORT_OPTIONS}
            defaultSortValue={defaultSortValue}
            extraHiddenInputs={hiddenQuery}
          />
          <ActiveFilterChips
            basePath={searchPath}
            clearAllTo={searchPath}
            currencyCode={loaderData.currencyCode}
          />
          <h2 className="sr-only">Search results</h2>
          <div
            aria-busy={isUpdating}
            className={`motion-safe:transition-opacity motion-safe:duration-150 ${isUpdating ? "opacity-60" : "opacity-100"}`}
          >
            {nodes.length > 0 ? (
              <ProductGrid products={nodes} />
            ) : (
              <EmptyPanel
                heading="No products match these filters"
                actions={[{ to: searchPath, label: "Clear all filters", preventScrollReset: true }]}
              >
                Try removing a filter to see more results for “{loaderData.searchTerm}”.
              </EmptyPanel>
            )}
          </div>
          <LoadMore
            basePath="/search"
            pageInfo={pageInfo}
            loadedCount={nodes.length}
            countLabel={`Showing ${nodes.length} of ${loaderData.totalCount} results`}
            isLoading={isLoading}
            announcement={announcement}
            failure={failure}
            onLoad={loadMore}
          />
        </div>
      </div>
      <FilterDrawer
        availableFilters={loaderData.availableFilters}
        currencyCode={loaderData.currencyCode}
        extraHiddenInputs={searchTermHiddenInput(loaderData.searchTerm)}
      />
    </>
  );
}

export default function SearchRoute({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  return (
    <CollectionProvider
      data={{ handle: `search:${loaderData.searchTerm}`, dataSearch: loaderData.dataSearch }}
      urlSearch={searchParams.toString()}
      onChange={(search) => {
        const nextParams = withoutNewsletterOutcome(
          new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
        );
        if (loaderData.searchTerm && !nextParams.has("q"))
          nextParams.set("q", loaderData.searchTerm);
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
      {loaderData.performed ? (
        <SearchViewedTracker
          searchTerm={loaderData.searchTerm}
          totalCount={loaderData.totalCount}
        />
      ) : null}
      <main className="flex-1" id="main-content" tabIndex={-1}>
        <div className="max-w-page px-margin mx-auto w-full py-8 md:py-12">
          <BreadcrumbJsonLd origin={loaderData.origin} />
          <SearchHeader term={loaderData.searchTerm} />
          {loaderData.performed ? <SearchResults loaderData={loaderData} /> : null}
        </div>
      </main>
    </CollectionProvider>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
