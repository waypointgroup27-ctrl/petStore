import { getPredictiveSearchItemUrl, getSearchResultUrl } from "@shopify/hydrogen";
import type {
  PredictiveSearchCollectionItem,
  PredictiveSearchProductItem,
  PredictiveSearchQueryItem,
  PredictiveSearchState,
} from "@shopify/hydrogen";
import {
  PredictiveSearchProvider,
  usePredictiveSearch,
  usePredictiveSearchActions,
  usePredictiveSearchForm,
} from "@shopify/hydrogen/react";
import { useEffect, useRef } from "react";
import { Link, useNavigate, useRouteLoaderData } from "react-router";

import { SEARCH_DRAWER_ID, closeSearchDrawer } from "~/lib/cart-drawer";
import { fixedWidthImage, imageAtWidth, imageSrcSet } from "~/lib/image";
import { lightDismiss } from "~/lib/light-dismiss";
import { menuShortcuts } from "~/lib/menu";
import { formatPrice } from "~/lib/money";
import { CAT_PHOTO, DOG_PHOTO } from "~/lib/placeholder-photos";
import { collectionHasProducts, describeSuggestions } from "~/lib/predictive-search";
import { routeTemplates } from "~/lib/route-templates";
import type { SearchTile } from "~/lib/search-tiles";
import { useTouchScrollLock } from "~/lib/touch-scroll-lock";
import type { loader as rootLoader } from "~/root";

import { CloseIcon, SearchIcon } from "./Icons";

const SEARCH_PAGE_PATH = "/search";
const TITLE_ID = "search-drawer-title";
const INPUT_ID = "search-drawer-query";
const RESULTS_ID = "search-drawer-results";

export function SearchDrawer() {
  return (
    <PredictiveSearchProvider searchAction={SEARCH_PAGE_PATH}>
      <SearchDialog />
    </PredictiveSearchProvider>
  );
}

function SearchDialog() {
  const navigate = useNavigate();
  const { clear } = usePredictiveSearchActions();
  const { formProps, register } = usePredictiveSearchForm();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useTouchScrollLock(SEARCH_DRAWER_ID);

  // Chrome focuses the first field when a dialog opens. WebKit sometimes focuses the dialog itself
  // (seen with VoiceOver), and typing then goes nowhere. So put focus in the field. A native
  // listener, because React doesn't attach onToggle to a dialog rendered on the server.
  useEffect(() => {
    const dialog = dialogRef.current;
    const onToggle = () => {
      if (dialog?.open && document.activeElement === dialog) inputRef.current?.focus();
    };
    dialog?.addEventListener("toggle", onToggle);
    return () => dialog?.removeEventListener("toggle", onToggle);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      id={SEARCH_DRAWER_ID}
      className="drawer-right drawer-search bg-surface text-on-surface"
      aria-labelledby={TITLE_ID}
      data-testid="search-drawer"
      {...lightDismiss}
      onClose={() => {
        // Assigning through the element keeps React's input value tracker in
        // sync. form.reset() bypasses it, so a later paste of the same term
        // would land on the stale tracked value and never fire onChange.
        if (inputRef.current) inputRef.current.value = "";
        clear();
      }}
    >
      {/* A side drawer on phones and tablets; a panel from the top on desktop (app.css). */}
      <div className="search-drawer-inner flex h-full flex-col">
        <div className="border-border flex shrink-0 items-center gap-1 border-b py-3 ps-4 pe-2">
          <h2 id={TITLE_ID} className="sr-only">
            Search
          </h2>
          <form
            {...formProps({
              className: "relative flex-1",
              "aria-labelledby": TITLE_ID,
              onSubmit: (event, term) => {
                event.preventDefault();
                closeSearchDrawer();
                void navigate(getSearchResultUrl({ baseUrl: SEARCH_PAGE_PATH, term }));
              },
            })}
          >
            <label htmlFor={INPUT_ID} className="sr-only">
              Search products
            </label>
            <span
              className="text-on-surface-secondary pointer-events-none absolute start-3 top-1/2 inline-flex size-5 -translate-y-1/2"
              aria-hidden="true"
            >
              <SearchIcon className="size-5" />
            </span>
            <input
              ref={inputRef}
              {...register("query", {
                id: INPUT_ID,
                placeholder: "Search",
                "aria-controls": RESULTS_ID,
                className: "min-h-12 w-full ps-10",
                onKeyDown: (event) => {
                  // Chromium spends the first Escape on clearing a type=search
                  // input, which would stop the dialog's own Escape handling.
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  closeSearchDrawer();
                },
              })}
            />
          </form>
          <button
            type="button"
            commandfor={SEARCH_DRAWER_ID}
            command="close"
            className="button-icon focus-visible:outline-accent inline-flex size-icon-target shrink-0 cursor-pointer items-center justify-center rounded font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,opacity,transform] motion-safe:active:scale-[0.97]"
            aria-label="Close"
            onClick={() => closeSearchDrawer()}
          >
            <CloseIcon />
          </button>
        </div>
        <SearchSuggestions />
      </div>
    </dialog>
  );
}

const SECTION_HEADING = "text-on-surface-secondary mb-1.5 text-sm font-semibold";
const ROW_LINK =
  "hover:bg-surface-secondary flex min-h-11 items-center gap-3 rounded-[2px] px-2 no-underline motion-safe:transition-[color,background-color]";

/** When nothing matches: the main menu's collections and Shop all, as small links. */
function Shortcuts() {
  const shortcuts = menuShortcuts(useRouteLoaderData<typeof rootLoader>("root")?.menus.main ?? []);
  return (
    <ul role="list" data-arrow-group className="flex flex-wrap gap-2">
      {shortcuts.map((item) => (
        <li key={item.id}>
          <Link to={item.to} className="pw-pill" onClick={() => closeSearchDrawer()}>
            {item.title}
          </Link>
        </li>
      ))}
      <li>
        <Link to="/collections/all" className="pw-pill" onClick={() => closeSearchDrawer()}>
          Shop all
        </Link>
      </li>
    </ul>
  );
}

const TILE_WIDTHS = [160, 224, 320, 448];
// Square and eight across in the desktop panel; 4:3 and two across in the side drawer.
const DESKTOP_TILE = { media: "(min-width: 80rem)", sizes: "10rem", aspect: 1 };
const DRAWER_TILE = { sizes: "(min-width: 36rem) 14rem, 10rem", aspect: 4 / 3 };

/** The stand-in pet photos, each with the crop that keeps the whole face in a square. */
const PET_PHOTOS: Partial<Record<string, { url: string; position: string }>> = {
  "/collections/dogs": { url: DOG_PHOTO.url, position: "object-[20%_50%]" },
  "/collections/cats": { url: CAT_PHOTO.url, position: "object-[75%_50%]" },
};

/** Before typing: photo tiles (lib/search-tiles.ts), with no heading when there are none. */
function BrowseTiles() {
  const tiles = useRouteLoaderData<typeof rootLoader>("root")?.searchTiles ?? [];
  if (tiles.length === 0) return null;
  return (
    <div>
      <h3 className={SECTION_HEADING}>Browse</h3>
      <ul role="list" data-arrow-group className="grid grid-cols-2 gap-3 xl:grid-cols-8">
        {tiles.map((tile) => (
          <li key={tile.to}>
            <Link
              to={tile.to}
              className="pw-zoom text-on-surface block text-sm font-semibold no-underline hover:underline"
              onClick={() => closeSearchDrawer()}
            >
              <span
                aria-hidden="true"
                className="bg-surface-secondary mb-2 block aspect-[4/3] overflow-hidden rounded-[2px] xl:aspect-square"
              >
                <TilePhoto tile={tile} />
              </span>
              {tile.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Lazy, so nothing downloads until the panel opens. Decorative: the title names the link. */
function TilePhoto({ tile }: { tile: SearchTile }) {
  const pet = PET_PHOTOS[tile.to];
  const className = "size-full object-cover";
  if (pet) {
    return <img src={pet.url} alt="" loading="lazy" className={`${className} ${pet.position}`} />;
  }
  if (!tile.image) return null;
  return (
    <picture>
      <source
        media={DESKTOP_TILE.media}
        srcSet={imageSrcSet(tile.image.url, TILE_WIDTHS, DESKTOP_TILE.aspect, tile.image)}
        sizes={DESKTOP_TILE.sizes}
      />
      <img
        src={imageAtWidth(tile.image.url, 320, DRAWER_TILE.aspect, tile.image)}
        srcSet={imageSrcSet(tile.image.url, TILE_WIDTHS, DRAWER_TILE.aspect, tile.image)}
        sizes={DRAWER_TILE.sizes}
        alt=""
        loading="lazy"
        className={className}
      />
    </picture>
  );
}

function SearchSuggestions() {
  const state = usePredictiveSearch();
  const { status, result, term } = state;

  return (
    <>
      {/* Kept outside the aria-busy container: screen readers may hold back live-region
          updates inside a busy subtree (WAI-ARIA aria-busy). */}
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {describeSuggestions({
          status,
          result: {
            ...result,
            items: {
              ...result.items,
              collections: result.items.collections.filter(collectionHasProducts),
            },
          },
        })}
      </p>
      {/* Over the top edge of the results, so nothing moves as the shopper types. */}
      <div className="relative shrink-0" aria-hidden="true">
        {status === "loading" ? <div className="loading-bar" /> : null}
      </div>
      <div
        id={RESULTS_ID}
        className="grid min-h-0 flex-1 content-start gap-7 overflow-y-auto overscroll-contain px-4 pt-5 pb-6"
        aria-busy={status === "loading"}
      >
        <SuggestionsBody status={status} result={result} />
      </div>
      {term.length > 0 ? (
        <div className="border-border shrink-0 border-t p-4">
          <Link
            to={getSearchResultUrl({ baseUrl: SEARCH_PAGE_PATH, term })}
            className="rounded-button border-on-surface text-on-surface hover:bg-surface-secondary flex min-h-12 w-full items-center justify-center wrap-anywhere border px-6 py-2 text-center xl:w-fit xl:max-w-full text-[0.9375rem] font-semibold no-underline motion-safe:transition-[color,background-color]"
            onClick={() => closeSearchDrawer()}
          >
            View all results for “{term}”
          </Link>
        </div>
      ) : null}
    </>
  );
}

type SuggestionsBodyProps = Pick<PredictiveSearchState, "status" | "result">;

function SuggestionsBody({ status, result }: SuggestionsBodyProps) {
  // Collections with no products yet are left out, so nobody lands on an empty page.
  const items = {
    ...result.items,
    collections: result.items.collections.filter(collectionHasProducts),
  };
  const found = items.queries.length + items.collections.length + items.products.length;
  switch (status) {
    case "idle":
      return <BrowseTiles />;
    case "error":
      return (
        <p role="alert" className="text-critical text-sm">
          Suggestions are unavailable right now. Use the full search page instead.
        </p>
      );
    case "loading":
      if (found === 0) {
        return <p className="text-on-surface-secondary text-sm">Searching…</p>;
      }
      // The last term's suggestions stay up, at full strength, until the new ones arrive.
      return <SuggestionGroups items={items} term={result.term} />;
    case "success":
      if (found === 0) {
        return (
          <div className="grid gap-4">
            <p className="text-on-surface">
              <strong className="font-semibold">No results for “{result.term}”.</strong> Check the
              spelling, try a different word, or browse:
            </p>
            <Shortcuts />
          </div>
        );
      }
      return <SuggestionGroups items={items} term={result.term} />;
  }
}

type SuggestionGroupsProps = {
  items: {
    queries: readonly PredictiveSearchQueryItem[];
    collections: readonly PredictiveSearchCollectionItem[];
    products: readonly PredictiveSearchProductItem[];
  };
  term: string;
};

/**
 * Search suggestions, then collections, then products, each under its own heading. Stacked in the
 * side drawer; side by side in the full-width desktop panel, so it stays short.
 */
function SuggestionGroups({ items, term }: SuggestionGroupsProps) {
  return (
    <div className="grid items-start gap-7 xl:grid-cols-3 xl:gap-12">
      {items.queries.length > 0 ? (
        <section aria-labelledby="search-drawer-queries">
          <h3 id="search-drawer-queries" className={SECTION_HEADING}>
            Suggestions
          </h3>
          <ul role="list">
            {items.queries.map((query) => (
              <li key={query.text}>
                <Link
                  to={getSearchResultUrl({ baseUrl: SEARCH_PAGE_PATH, term: query.text })}
                  className={ROW_LINK}
                  onClick={() => closeSearchDrawer()}
                >
                  <SearchIcon className="size-4 shrink-0 opacity-70" />
                  <span>{query.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {items.collections.length > 0 ? (
        <section aria-labelledby="search-drawer-collections">
          <h3 id="search-drawer-collections" className={SECTION_HEADING}>
            Collections
          </h3>
          <ul role="list">
            {items.collections.map((collection) => (
              <li key={collection.id}>
                <Link
                  to={getPredictiveSearchItemUrl(collection, { routes: routeTemplates, term })}
                  className={ROW_LINK}
                  onClick={() => closeSearchDrawer()}
                >
                  <span>{collection.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {items.products.length > 0 ? (
        <section aria-labelledby="search-drawer-products">
          <h3 id="search-drawer-products" className={SECTION_HEADING}>
            Products
          </h3>
          <ul role="list" className="grid gap-1">
            {items.products.map((product) => (
              <li key={product.id}>
                <SuggestionLink product={product} term={term} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SuggestionLink({ product, term }: { product: PredictiveSearchProductItem; term: string }) {
  const variant = product.selectedOrFirstAvailableVariant;
  const image = variant?.image ?? null;

  return (
    <Link
      to={getPredictiveSearchItemUrl(product, { routes: routeTemplates, term })}
      className="hover:bg-surface-secondary flex items-center gap-3 rounded-[2px] p-2 no-underline motion-safe:transition-[color,background-color]"
      onClick={() => closeSearchDrawer()}
    >
      {image !== null ? (
        // Decorative: the link already names the product, and the photo's alt text (written for
        // the product page) would be read before the name in every suggestion.
        <img
          {...fixedWidthImage(image.url, 48, 1)}
          alt=""
          width={48}
          height={48}
          className="bg-surface-secondary size-12 shrink-0 rounded object-cover"
          loading="lazy"
        />
      ) : (
        <span className="bg-surface-secondary size-12 shrink-0 rounded" aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="type-body-sm text-on-surface line-clamp-2 font-medium">
          {product.title}
        </span>
        {variant !== null ? (
          <span className="text-on-surface-secondary text-sm">{formatPrice(variant.price)}</span>
        ) : null}
      </span>
    </Link>
  );
}
