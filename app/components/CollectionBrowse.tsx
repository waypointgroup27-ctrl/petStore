import {
  formatMoney,
  getFilterRemovalUrl,
  getSortByValue,
  isFilterInputActive,
  parseCollectionParams,
  serializeCollectionParams,
  type CollectionState,
  type MoneyV2,
  type ProductFilter,
} from "@shopify/hydrogen";
import { useCollection, useCollectionForm } from "@shopify/hydrogen/react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Link, useLocation, useNavigation } from "react-router";

import { loadedMoreMessage } from "~/lib/announcements";
import { closeDialog, openDialogFallback } from "~/lib/cart-drawer";
import { withListPosition } from "~/lib/list-position";
import { announce } from "~/lib/live-announcer";
import { loadMoreEndpoint, loadMoreFailureMessage, readLoadMorePage } from "~/lib/load-more";
import { DEFAULT_MONEY_LOCALE, formatPrice } from "~/lib/money";
import { withoutNewsletterOutcome } from "~/lib/newsletter";
import { pageKey } from "~/lib/page-focus";
import {
  draftFromPrice,
  handleAmounts,
  handlePositions,
  isCrossed,
  moveHandle,
  PRICE_MAX_PARAM,
  PRICE_MIN_PARAM,
  priceScale,
  samePrices,
  settleDraft,
  type PriceDraft,
} from "~/lib/price-range";

import { CloseIcon, FilterIcon } from "./Icons";
import { BottomSheet } from "./BottomSheet";
import { ListPosition } from "./ListPosition";
import { LiveAnnouncer } from "./LiveAnnouncer";
import type { ProductCardData } from "./ProductCard";

export type SortOption = {
  label: string;
  value: string;
};

export const COLLECTION_SORT_OPTIONS: SortOption[] = [
  { label: "Featured", value: getSortByValue("COLLECTION_DEFAULT", false) },
  { label: "Best selling", value: getSortByValue("BEST_SELLING", false) },
  { label: "Alphabetically, A–Z", value: getSortByValue("TITLE", false) },
  { label: "Alphabetically, Z–A", value: getSortByValue("TITLE", true) },
  { label: "Price, low to high", value: getSortByValue("PRICE", false) },
  { label: "Price, high to low", value: getSortByValue("PRICE", true) },
  { label: "Date, old to new", value: getSortByValue("CREATED", false) },
  { label: "Date, new to old", value: getSortByValue("CREATED", true) },
];

export const SEARCH_SORT_OPTIONS: SortOption[] = [
  { label: "Relevance", value: getSortByValue("RELEVANCE", false) },
  { label: "Price, low to high", value: getSortByValue("PRICE", false) },
  { label: "Price, high to low", value: getSortByValue("PRICE", true) },
];

export type BrowseFilterValue = {
  id: string;
  label: string;
  count: number;
  input?: string | null;
  swatch?: {
    color?: string | null;
    image?: {
      previewImage?: {
        url?: string | null;
        altText?: string | null;
      } | null;
    } | null;
  } | null;
};

export type BrowseFilter = {
  id: string;
  label: string;
  type?: string | null;
  presentation?: string | null;
  values: readonly BrowseFilterValue[];
};

export type BrowsePageInfo = {
  hasNextPage: boolean;
  endCursor?: string | null;
};

const FILTER_DRAWER_ID = "collection-filter-drawer";

function requestFormSubmit(event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit();
}

function currentSortValue(state: CollectionState): string | undefined {
  return state.sortKey ? getSortByValue(state.sortKey, state.reverse) : undefined;
}

function filterValueInputParamEntries(input: string): Array<{ name: string; value: string }> {
  let filter: ProductFilter;
  try {
    filter = JSON.parse(input) as ProductFilter;
  } catch {
    return [];
  }

  return Array.from(
    serializeCollectionParams({ filters: [filter], sortKey: undefined, reverse: false }),
    ([name, value]) => ({ name, value }),
  );
}

function hiddenInputsFromParams(params: URLSearchParams, exclude = new Set<string>()) {
  return Array.from(params).flatMap(([name, value], index) => {
    if (exclude.has(name)) return [];
    return <input key={`${name}-${value}-${index}`} type="hidden" name={name} value={value} />;
  });
}

function activeFilterParams(state: CollectionState) {
  return serializeCollectionParams({ filters: state.filters, sortKey: undefined, reverse: false });
}

function buildPathWithRemoval(basePath: string, removal: string): string {
  if (removal === "?") return basePath;

  const [pathname, existingSearch = ""] = basePath.split("?");
  const params = new URLSearchParams(existingSearch);
  const removalParams = new URLSearchParams(removal.startsWith("?") ? removal.slice(1) : removal);

  for (const [name, value] of removalParams) params.append(name, value);

  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

function priceFilter(state: CollectionState) {
  return state.filters.find((filter) => filter.price != null)?.price;
}

function money(amount: number, currencyCode: string): MoneyV2 {
  return { amount: String(amount), currencyCode };
}

function describeFilter(filter: ProductFilter, currencyCode: string): string {
  if (filter.available != null) return filter.available ? "In stock" : "Out of stock";
  if (filter.productType) return filter.productType;
  if (filter.productVendor) return filter.productVendor;
  if (filter.tag) return filter.tag;
  if (filter.variantOption) return filter.variantOption.value ?? filter.variantOption.name;
  if (filter.productMetafield) return filter.productMetafield.value ?? filter.productMetafield.key;
  if (filter.variantMetafield) return filter.variantMetafield.value ?? filter.variantMetafield.key;
  if (filter.taxonomyMetafield) return filter.taxonomyMetafield.value;
  if (filter.category) return filter.category.id;
  if (filter.price) {
    const min = filter.price.min;
    const max = filter.price.max;
    if (min != null && max != null) {
      return `${formatPrice(money(min, currencyCode))} – ${formatPrice(money(max, currencyCode))}`;
    }
    if (min != null) return `From ${formatPrice(money(min, currencyCode))}`;
    if (max != null) return `Up to ${formatPrice(money(max, currencyCode))}`;
  }
  return "Filter";
}

function activeValueCount(filter: BrowseFilter, state: CollectionState): number {
  if (filter.type === "PRICE_RANGE") return priceFilter(state) ? 1 : 0;
  return filter.values.filter(
    (value) => value.input && isFilterInputActive(state.filters, value.input),
  ).length;
}

function isSwatchFilter(filter: BrowseFilter): boolean {
  return (
    filter.presentation === "SWATCH" ||
    filter.values.some((value) => value.swatch?.color || value.swatch?.image?.previewImage?.url)
  );
}

function isMutuallyExclusive(filter: BrowseFilter, inputName: string): boolean {
  return filter.type === "BOOLEAN" || inputName === "filter.v.availability";
}

function uncheckSiblings(input: HTMLInputElement) {
  const form = input.form;
  if (!form) return;
  for (const candidate of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    if (candidate !== input && candidate.name === input.name) candidate.checked = false;
  }
}

function CheckIcon() {
  return (
    <svg
      className="filter-check-icon"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function FacetGroup({
  filter,
  state,
  currencyCode,
}: {
  filter: BrowseFilter;
  state: CollectionState;
  currencyCode: string;
}) {
  const selectedCount = activeValueCount(filter, state);
  const labelId = useId();

  return (
    <details className="pw-disclosure group block" open>
      <summary className="text-on-surface flex w-full cursor-pointer items-center justify-between py-4 text-sm font-medium motion-safe:transition-[color,background-color,scale] motion-safe:active:scale-[0.97]">
        <span className="inline-flex items-center gap-1.5" aria-hidden="true">
          <span id={labelId} aria-hidden="true">
            {filter.label}
          </span>
          {selectedCount > 0 ? (
            <span
              className="bg-interactive text-interactive-text inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-medium"
              aria-hidden="true"
            >
              {selectedCount}
            </span>
          ) : null}
        </span>
        <span className="sr-only">
          {selectedCount > 0 ? `${filter.label}, ${selectedCount} selected` : filter.label}
        </span>
        <span
          className="inline-flex size-4 shrink-0 items-center justify-center group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-(--disclosure-duration) motion-safe:ease-ui"
          aria-hidden="true"
        >
          <img src="/icons/icon-chevron-down.svg" alt="" className="size-4" />
        </span>
      </summary>
      <div>
        <div className="pb-4">
          <FacetBody filter={filter} state={state} labelId={labelId} currencyCode={currencyCode} />
        </div>
      </div>
    </details>
  );
}

function ListFacet({
  filter,
  state,
  labelId,
}: {
  filter: BrowseFilter;
  state: CollectionState;
  labelId: string;
}) {
  const id = useId();
  // Only values with one URL parameter can be ticked, so they alone are counted for "2 of 5".
  const usable = filter.values.flatMap((value) => {
    if (!value.input) return [];
    const entries = filterValueInputParamEntries(value.input);
    return entries.length === 1 ? [{ value, input: value.input, entry: entries[0] }] : [];
  });
  const values = usable.map(({ value, input, entry }, index) => {
    const { name, value: paramValue } = entry;
    const isActive = isFilterInputActive(state.filters, input);
    const valueId = `${id}-${encodeURIComponent(value.id)}`;

    return (
      <li key={value.id}>
        <label
          data-testid="facet-option"
          className="min-h-touch-target text-on-surface flex cursor-pointer items-center gap-2 py-1 text-sm motion-safe:transition-transform motion-safe:active:scale-[0.97]"
        >
          <input
            type="checkbox"
            name={name}
            value={paramValue}
            checked={isActive}
            aria-labelledby={`${valueId}-label`}
            aria-describedby={`${valueId}-count`}
            className="sr-only"
            onChange={(event) => {
              if (event.currentTarget.checked && isMutuallyExclusive(filter, name)) {
                uncheckSiblings(event.currentTarget);
              }
              requestFormSubmit(event);
            }}
          />
          <span className="filter-checkbox shrink-0">
            <CheckIcon />
          </span>
          <span id={`${valueId}-label`} className="flex-1">
            {value.label}
            <ListPosition index={index} total={usable.length} />
          </span>
          <span className="text-on-surface-secondary text-xs" aria-hidden="true">
            ({value.count})
          </span>
          <span id={`${valueId}-count`} className="sr-only" aria-hidden="true">
            {`${value.count} ${value.count === 1 ? "product" : "products"}`}
          </span>
        </label>
      </li>
    );
  });

  if (values.length === 0) return null;

  return (
    <fieldset className="m-0 border-0 p-0" aria-labelledby={labelId}>
      <ul data-arrow-group className="space-y-1 pt-2">
        {values}
      </ul>
    </fieldset>
  );
}

/**
 * A slider with a handle at each end, and a Min and Max box under it for an exact price. The
 * boxes are what the form sends; the slider only fills them in, so nothing needs a drag (2.5.7)
 * and the filter still works without JavaScript, where the slider is hidden.
 *
 * What's typed is never rewritten while focus is in the boxes. A minimum above the maximum is
 * used as the range between them straight away, and the boxes swap once focus leaves them.
 */
function PriceRangeFacet({
  filter,
  state,
  labelId,
  currencyCode,
}: {
  filter: BrowseFilter;
  state: CollectionState;
  labelId: string;
  currencyCode: string;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A handle under a finger or mouse button, and whether it has moved.
  const drag = useRef<"held" | "moved" | null>(null);
  const group = useRef<HTMLFieldSetElement>(null);
  const idPrefix = useId();
  const activePrice = priceFilter(state);
  const applied = draftFromPrice(activePrice);
  const [draft, setDraft] = useState(applied);
  const [lastApplied, setLastApplied] = useState(applied);
  // What this form last asked for, until it's applied.
  const [asked, setAsked] = useState<PriceDraft | null>(null);
  // Counts the times the price was changed from outside, which drops an edit not yet sent.
  const [resets, setResets] = useState(0);
  const scale = priceScale(filter);
  const currencySymbol = formatMoney(
    { amount: "0", currencyCode },
    { locale: DEFAULT_MONEY_LOCALE },
  ).currencyNarrowSymbol;

  // The URL's price changed. When it's what this form asked for, the boxes stay as they are: the
  // shopper may have typed more since, or the same amount another way ("50."). Otherwise it came
  // from elsewhere, such as a removed chip: show it.
  if (applied.min !== lastApplied.min || applied.max !== lastApplied.max) {
    setLastApplied(applied);
    setAsked(null);
    if (!asked || !samePrices(asked, applied)) {
      setDraft(applied);
      setResets(resets + 1);
    }
  }

  const cancelSubmit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const submitSoon = useCallback(() => {
    cancelSubmit();
    timer.current = setTimeout(() => group.current?.form?.requestSubmit(), 350);
  }, [cancelSubmit]);

  // Also when the filter goes away.
  useEffect(() => cancelSubmit, [resets, cancelSubmit]);

  // Any submit of the form sends the boxes, so an edit still waiting has gone with it.
  useEffect(() => {
    const form = group.current?.form;
    if (!form) return;
    const onSubmit = () => {
      cancelSubmit();
      const sent = new FormData(form);
      setAsked({
        min: String(sent.get(PRICE_MIN_PARAM) ?? ""),
        max: String(sent.get(PRICE_MAX_PARAM) ?? ""),
      });
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [cancelSubmit]);

  useEffect(() => {
    function restoreHistoryPrice() {
      // Cancel the draft before the history loader settles, even when the price is unchanged.
      cancelSubmit();
      const { filters } = parseCollectionParams(new URLSearchParams(window.location.search));
      setDraft(draftFromPrice(filters.find((active) => active.price != null)?.price));
    }

    window.addEventListener("popstate", restoreHistoryPrice);
    return () => window.removeEventListener("popstate", restoreHistoryPrice);
  }, [cancelSubmit]);

  // A dragged handle applies its price once it's let go, so the products don't reload under a
  // moving thumb. Not on the browser's own `change` event: Firefox and Safari leave it out when a
  // stop (the other handle, the cheapest price) put the handle somewhere they hadn't.
  useEffect(() => {
    function onRelease() {
      if (drag.current === "moved") submitSoon();
      drag.current = null;
    }
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    return () => {
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
    };
  }, [submitSoon]);

  /** Once the shopper has finished with the boxes, they say what's applied. */
  function tidyBoxes() {
    const settled = settleDraft(draft);
    if (settled.min === draft.min && settled.max === draft.max) return;
    setDraft(settled);
    if (!samePrices(settled, applied)) submitSoon();
  }

  const handles = scale && handlePositions(draft, scale.ceiling);
  const amounts = scale && handleAmounts(draft, scale.ceiling);
  const crossed = isCrossed(draft);

  return (
    <fieldset ref={group} className="m-0 min-w-0 border-0 p-0 pt-2" aria-labelledby={labelId}>
      {scale && handles && amounts ? (
        <div
          className="price-slider noscript:hidden"
          style={
            {
              "--price-low": handles.low / scale.ceiling,
              "--price-high": handles.high / scale.ceiling,
            } as CSSProperties
          }
        >
          {(["min", "max"] as const).map((handle) => {
            const value = handle === "min" ? handles.low : handles.high;
            const amount = handle === "min" ? amounts.low : amounts.high;
            return (
              <span
                key={handle}
                className="price-slider-handle"
                style={{ "--at": value / scale.ceiling } as CSSProperties}
              >
                <input
                  type="range"
                  min={0}
                  max={scale.ceiling}
                  step={1}
                  value={Math.round(value)}
                  aria-label={handle === "min" ? "Minimum price" : "Maximum price"}
                  aria-valuetext={`${currencySymbol}${Number.isInteger(amount) ? amount : amount.toFixed(2)}`}
                  onPointerDown={(event) => {
                    if (event.button === 0) drag.current = "held";
                  }}
                  onChange={(event) => {
                    const next = moveHandle(
                      draft,
                      handle,
                      event.currentTarget.valueAsNumber,
                      scale,
                    );
                    // Already at a stop: nothing to apply, or to announce again.
                    if (samePrices(next, draft)) return;
                    setDraft(next);
                    if (drag.current) {
                      cancelSubmit();
                      drag.current = "moved";
                    } else {
                      submitSoon();
                    }
                  }}
                />
              </span>
            );
          })}
        </div>
      ) : null}
      <div
        className="grid min-w-0 grid-cols-2 gap-3"
        onBlur={(event) => {
          // Not on the way from one box to the other, nor when the whole window loses focus.
          if (event.currentTarget.contains(event.relatedTarget) || !document.hasFocus()) return;
          tidyBoxes();
        }}
      >
        {(["min", "max"] as const).map((bound) => {
          const id = `${idPrefix}-${bound}`;
          return (
            <div key={bound} className="min-w-0">
              <label htmlFor={id} className="text-on-surface-secondary mb-1 block text-sm">
                {bound === "min" ? "Min" : "Max"}
                <span className="sr-only"> price in {currencyCode}</span>
              </label>
              <span className="border-border-control rounded-input bg-surface has-[input:focus-visible]:outline-interactive flex min-h-11 min-w-0 items-center gap-1 border px-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2">
                <span className="text-on-surface-secondary shrink-0 text-sm" aria-hidden="true">
                  {currencySymbol}
                </span>
                <input
                  type="number"
                  id={id}
                  // Crossed, the lower price is still sent as the minimum.
                  name={(bound === "min") === crossed ? PRICE_MAX_PARAM : PRICE_MIN_PARAM}
                  min="0"
                  step="any"
                  placeholder={bound === "min" ? "0" : (scale?.ceiling.toString() ?? "")}
                  value={draft[bound]}
                  className="bg-surface text-on-surface min-h-11 w-full min-w-0 flex-1 rounded-none border-0 p-0 text-base focus-visible:outline-none"
                  onChange={(event) => {
                    setDraft({ ...draft, [bound]: event.currentTarget.value });
                    submitSoon();
                  }}
                />
              </span>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function ColorSwatchFacet({
  filter,
  state,
  labelId,
}: {
  filter: BrowseFilter;
  state: CollectionState;
  labelId: string;
}) {
  const id = useId();
  // Only values with one URL parameter can be ticked, so they alone are counted for "2 of 5".
  const usable = filter.values.flatMap((value) => {
    if (!value.input) return [];
    const entries = filterValueInputParamEntries(value.input);
    return entries.length === 1 ? [{ value, input: value.input, entry: entries[0] }] : [];
  });
  const values = usable.map(({ value, input, entry }, index) => {
    const { name, value: paramValue } = entry;
    const swatch = value.swatch;
    const imageUrl = swatch?.image?.previewImage?.url;
    const color = swatch?.color;
    const style = {
      ...(color ? { "--filter-swatch-color": color } : {}),
      ...(imageUrl ? { backgroundImage: `url("${imageUrl}")` } : {}),
    } as CSSProperties;
    const countId = `${id}-${encodeURIComponent(value.id)}-count`;

    return (
      <li key={value.id}>
        <label
          data-testid="facet-option"
          className="min-h-touch-target min-w-touch-target relative inline-flex cursor-pointer items-center justify-center motion-safe:transition-transform motion-safe:active:scale-[0.93]"
          title={`${value.label} (${value.count})`}
        >
          <input
            type="checkbox"
            name={name}
            value={paramValue}
            checked={isFilterInputActive(state.filters, input)}
            aria-label={withListPosition(value.label, index, usable.length)}
            aria-describedby={countId}
            className="sr-only"
            onChange={requestFormSubmit}
          />
          <span className="filter-swatch shrink-0" style={style}>
            <CheckIcon />
          </span>
          <span id={countId} className="sr-only" aria-hidden="true">
            {`${value.count} ${value.count === 1 ? "product" : "products"}`}
          </span>
        </label>
      </li>
    );
  });

  if (values.length === 0) return null;

  return (
    <fieldset className="m-0 border-0 p-0" aria-labelledby={labelId}>
      <ul data-arrow-group className="flex flex-wrap gap-2.5 pt-2">
        {values}
      </ul>
    </fieldset>
  );
}

function FacetBody({
  filter,
  state,
  labelId,
  currencyCode,
}: {
  filter: BrowseFilter;
  state: CollectionState;
  labelId: string;
  currencyCode: string;
}) {
  if (filter.type === "PRICE_RANGE")
    return (
      <PriceRangeFacet
        filter={filter}
        state={state}
        labelId={labelId}
        currencyCode={currencyCode}
      />
    );
  if (isSwatchFilter(filter))
    return <ColorSwatchFacet filter={filter} state={state} labelId={labelId} />;
  return <ListFacet filter={filter} state={state} labelId={labelId} />;
}

export function Toolbar({
  countText,
  defaultSortValue,
  sortOptions,
  extraHiddenInputs,
  filterDrawerId = FILTER_DRAWER_ID,
  halvesOnPhones = false,
}: {
  countText: string;
  defaultSortValue: string;
  sortOptions: SortOption[];
  extraHiddenInputs?: ReactNode;
  filterDrawerId?: string;
  /**
   * Phones get Filter and Sort as two equal halves, with the count below. From 64rem every
   * page using this toolbar shows its filters in a sidebar, so the Filter button hides there.
   */
  halvesOnPhones?: boolean;
}) {
  const state: CollectionState = useCollection();
  const { formProps } = useCollectionForm();
  const resolvedSortValue = currentSortValue(state) ?? defaultSortValue;
  const hiddenParams = activeFilterParams(state);
  const activeCount = state.filters.length;

  // "Sort by" stays visible above its select (§5), so the halves line up at the bottom.
  const halves = halvesOnPhones;

  return (
    <div
      className={
        halves
          ? "mb-6 grid grid-cols-2 items-end gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-4"
          : "mb-6 flex flex-wrap items-center justify-between gap-4"
      }
    >
      <div
        className={
          halves
            ? "contents sm:flex sm:min-w-0 sm:flex-wrap sm:items-center sm:gap-4"
            : "flex min-w-0 flex-wrap items-center gap-4"
        }
      >
        <button
          type="button"
          data-filter-button
          commandfor={filterDrawerId}
          command="show-modal"
          className={`button-outline rounded-button focus-visible:outline-accent min-h-touch-target inline-flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97] lg:hidden ${halves ? "max-sm:min-h-12 max-sm:justify-center" : ""}`}
          aria-controls={filterDrawerId}
          aria-haspopup="dialog"
          onClick={() => openDialogFallback(filterDrawerId)}
        >
          <span
            className="inline-flex size-5 shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <FilterIcon className="size-5" />
          </span>
          Filter
          {activeCount > 0 ? (
            <span>
              ({activeCount}
              <span className="sr-only"> active</span>)
            </span>
          ) : null}
        </button>
        {/* Not a live region: useLoadMore announces new results, once. */}
        <span
          className={`text-on-surface-secondary min-w-0 text-sm break-words ${halves ? "max-sm:order-last max-sm:col-span-2" : ""}`}
        >
          {countText}
        </span>
      </div>
      <form
        {...formProps()}
        method="get"
        className={
          halves
            ? "flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2"
            : "flex min-w-0 items-center gap-2"
        }
      >
        {hiddenInputsFromParams(hiddenParams)}
        {extraHiddenInputs}
        <label
          htmlFor="sort-by"
          className="text-on-surface-secondary shrink-0 text-sm whitespace-nowrap"
        >
          Sort by
        </label>
        <select
          id="sort-by"
          name="sort_by"
          value={resolvedSortValue}
          className={`min-h-11 max-w-full cursor-pointer font-medium ${halves ? "max-sm:min-h-12 max-sm:w-full" : "w-auto"}`}
          onChange={requestFormSubmit}
        >
          {sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <noscript>
          <button
            type="submit"
            className="button-outline rounded-button focus-visible:outline-accent min-h-touch-target inline-flex shrink-0 cursor-pointer items-center justify-center px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Sort
          </button>
        </noscript>
      </form>
    </div>
  );
}

export function FacetForm({
  availableFilters,
  currencyCode,
  extraHiddenInputs,
}: {
  availableFilters: readonly BrowseFilter[];
  currencyCode: string;
  extraHiddenInputs?: ReactNode;
}) {
  const state: CollectionState = useCollection();
  const { formProps } = useCollectionForm();
  const sort = currentSortValue(state);

  return (
    <form {...formProps()} method="get">
      {sort ? <input type="hidden" name="sort_by" value={sort} /> : null}
      {extraHiddenInputs}
      <div key={state.handle} data-facets className="divide-border divide-y">
        {availableFilters.map((filter) => (
          <FacetGroup key={filter.id} filter={filter} state={state} currencyCode={currencyCode} />
        ))}
      </div>
      <noscript>
        <button
          type="submit"
          className="rounded-button button-primary focus-visible:outline-accent mt-4 inline-flex h-11 items-center justify-center px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Apply filters
        </button>
      </noscript>
    </form>
  );
}

export function FilterDrawer({
  availableFilters,
  currencyCode,
  extraHiddenInputs,
  id = FILTER_DRAWER_ID,
  resultsLabel,
}: {
  availableFilters: readonly BrowseFilter[];
  currencyCode: string;
  extraHiddenInputs?: ReactNode;
  id?: string;
  /**
   * "Show 12 products": a button at the foot of the drawer that closes it. Filters apply as
   * they change, so it only takes the shopper back to the grid, with the count to expect.
   */
  resultsLabel?: string;
}) {
  return (
    <BottomSheet
      id={id}
      title="Filter"
      footer={
        resultsLabel ? (
          <div className="flex justify-center">
            <button
              type="button"
              commandfor={id}
              command="close"
              className="button-primary rounded-button focus-visible:outline-accent min-h-12 cursor-pointer px-7 py-2 text-[0.9375rem] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => closeDialog(id)}
            >
              {resultsLabel}
            </button>
          </div>
        ) : undefined
      }
    >
      <FacetForm
        availableFilters={availableFilters}
        currencyCode={currencyCode}
        extraHiddenInputs={extraHiddenInputs}
      />
      {/* The page's own region is inert behind the open sheet (docs/accessibility.md §5.13). */}
      <LiveAnnouncer />
    </BottomSheet>
  );
}

// Where the filters start: the sidebar's first group from 64rem, the Filter button below it.
const FILTERS_START = "[data-facets] summary, [data-filter-button]";

/**
 * Removing a filter takes away the chip or "Clear all" that was pressed, and focus with it. This
 * moves focus to the chip now in its place, else (none left) back to the start of the filters.
 * `chips` holds the links, and `activeFilters` changes with them.
 */
function useFocusAfterRemoval(chips: RefObject<HTMLElement | null>, activeFilters: string) {
  const page = pageKey(useLocation());
  const shownPage = useRef(page);
  const lastFocused = useRef<{ element: Element; index: number } | null>(null);

  useEffect(() => {
    function onFocus({ target }: FocusEvent) {
      if (!(target instanceof Element)) return;
      const links = [...(chips.current?.querySelectorAll("a") ?? [])];
      lastFocused.current = {
        element: target,
        index: links.findIndex((link) => link === target),
      };
    }
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [chips]);

  useEffect(() => {
    const samePage = shownPage.current === page;
    shownPage.current = page;
    const last = lastFocused.current;
    // Only when focus was lost with what had it. A new page's focus is usePageFocus's job.
    if (!samePage || !last || last.element.isConnected) return;
    if (document.activeElement !== document.body) return;
    // Clear all comes after the chips, so it's never the target while it's still there.
    const left = [...(chips.current?.querySelectorAll("a") ?? [])].slice(0, -1);
    const chip = left[Math.min(Math.max(last.index, 0), left.length - 1)];
    const start = [...document.querySelectorAll<HTMLElement>(FILTERS_START)].find(
      (element) => element.getClientRects().length > 0,
    );
    (chip ?? start)?.focus();
  }, [chips, activeFilters, page]);
}

/** Safari doesn't focus a pressed link, and `useFocusAfterRemoval` starts from what had focus. */
function focusPressed(event: MouseEvent<HTMLAnchorElement>) {
  event.currentTarget.focus({ preventScroll: true });
}

export function ActiveFilterChips({
  basePath,
  clearAllTo,
  currencyCode,
}: {
  basePath: string;
  clearAllTo: string;
  currencyCode: string;
}) {
  const state: CollectionState = useCollection();
  const chips = useRef<HTMLDivElement>(null);
  const currentParams = serializeCollectionParams(state);
  useFocusAfterRemoval(chips, activeFilterParams(state).toString());
  if (state.filters.length === 0) return null;

  return (
    <div
      ref={chips}
      className="mb-6 flex flex-wrap items-center gap-2"
      role="region"
      aria-label="Active filters"
      data-arrow-group
    >
      {state.filters.map((filter, index) => {
        const label = describeFilter(filter, currencyCode);
        const removal = getFilterRemovalUrl(currentParams, filter);
        const to = buildPathWithRemoval(basePath, removal);

        return (
          <Link
            key={`${label}-${index}-${removal}`}
            to={to}
            preventScrollReset
            onClick={focusPressed}
            className="chip-filled hover:bg-border min-h-touch-target inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97]"
            aria-label={`Remove ${label} filter`}
          >
            {label}
            <span
              className="inline-flex size-4 shrink-0 items-center justify-center"
              aria-hidden="true"
            >
              <CloseIcon className="size-4" />
            </span>
          </Link>
        );
      })}
      <Link
        to={clearAllTo}
        preventScrollReset
        onClick={focusPressed}
        className="text-accent min-h-touch-target inline-flex items-center px-2 text-sm hover:underline"
      >
        Clear all
      </Link>
    </div>
  );
}

/**
 * The product list of a collection or search page, plus Load more. The next page is fetched as
 * JSON in try/catch (`lib/load-more.ts`), so a failure leaves the products already shown and
 * puts a message next to the button.
 *
 * What changed is announced once: `resultsMessage` (the toolbar's count for the loader's
 * products) after a filter or sort, through `announce`, which speaks from inside the filter sheet
 * when it's open; "N more products loaded" from LoadMore's status. A new page is announced by
 * `usePageFocus` instead.
 */
export function useLoadMore(
  initialNodes: readonly ProductCardData[],
  initialPageInfo: BrowsePageInfo,
  resultsMessage: string,
) {
  const [nodes, setNodes] = useState<readonly ProductCardData[]>(initialNodes);
  const [pageInfo, setPageInfo] = useState<BrowsePageInfo>(initialPageInfo);
  const [announcement, setAnnouncement] = useState("");
  const [failure, setFailure] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  // The loader's products on screen. A new array means new results (a filter, sort or page change).
  const shownNodes = useRef(initialNodes);
  const page = pageKey(useLocation());
  const shownPage = useRef(page);
  // Set by loadMore: the index the next page starts at, and what had focus when it was asked for.
  const pendingFocus = useRef<{ index: number; from: Element | null } | null>(null);

  useEffect(() => {
    // New results replace the list, so a page still loading for the old ones is dropped.
    request.current?.abort();
    request.current = null;
    setIsLoading(false);
    setFailure("");
    setNodes(initialNodes);
    setPageInfo(initialPageInfo);
    pendingFocus.current = null;
    const samePage = shownPage.current === page;
    shownPage.current = page;
    if (shownNodes.current !== initialNodes) {
      shownNodes.current = initialNodes;
      // "24 more products loaded" was about the old list.
      setAnnouncement("");
      if (samePage) announce(resultsMessage);
    }
  }, [initialNodes, initialPageInfo, resultsMessage, page]);

  useEffect(() => () => request.current?.abort(), []);

  async function loadMore(endpoint: string) {
    // The link stays focusable while loading (aria-disabled), so guard here.
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    pendingFocus.current = { index: nodes.length, from: document.activeElement };
    setIsLoading(true);
    // Empty both regions first, so the same message is announced again if it repeats.
    setFailure("");
    setAnnouncement("");

    try {
      const response = await fetch(endpoint, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      // An error answers with its status, sometimes as plain text: not a page of products.
      const page = response.ok ? readLoadMorePage(await response.json()) : null;
      if (!page) throw new Error(`Load more answered ${response.status}`);
      setNodes((current) => [...current, ...page.products]);
      setPageInfo(page.pageInfo);
      setAnnouncement(loadedMoreMessage(page.products.length));
    } catch {
      // Aborted: new results replaced the list, or the page is gone. Nothing to say.
      if (controller.signal.aborted) return;
      pendingFocus.current = null;
      setFailure(loadMoreFailureMessage(navigator.onLine));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setIsLoading(false);
      }
    }
  }

  // Take keyboard users to the first new product, as if they had tabbed on from the last one.
  // Without this, focus falls to <body> when the last page removes the Load more link. If they
  // have moved focus elsewhere while the page loaded, leave it there. Both product grids
  // (collection.tsx, search.tsx) render their list as #product-grid.
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending || nodes.length <= pending.index) return;
    pendingFocus.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== pending.from) return;
    const firstNew = document.getElementById("product-grid")?.children[pending.index];
    firstNew?.querySelector<HTMLElement>("a.card-link")?.focus();
  }, [nodes]);

  return { nodes, pageInfo, announcement, failure, isLoading, loadMore };
}

/**
 * A listing's products. While a sort or filter loads new ones, the old ones stay readable (a fade
 * would take their text below 4.5:1) and a line runs along the top: of the list, or of the window
 * under the header when the list's top has scrolled away.
 */
export function Results({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigation = useNavigation();
  const isUpdating =
    navigation.state === "loading" &&
    navigation.location.pathname === location.pathname &&
    navigation.location.search !== location.search;

  return (
    <div aria-busy={isUpdating}>
      <div className="sticky top-18 z-10" aria-hidden="true">
        {isUpdating ? <div className="loading-bar" /> : null}
      </div>
      {children}
    </div>
  );
}

export function LoadMore({
  basePath,
  pageInfo,
  loadedCount,
  countLabel,
  isLoading,
  announcement,
  failure,
  onLoad,
}: {
  /**
   * The listing's own path, such as `/collections/dogs` or `/search`. Not `location.pathname`:
   * pages match case-insensitively, but the JSON endpoint is matched as written.
   */
  basePath: string;
  pageInfo: BrowsePageInfo;
  loadedCount: number;
  countLabel?: string;
  isLoading: boolean;
  /** From useLoadMore, e.g. "24 more products loaded". */
  announcement: string;
  /** From useLoadMore: why the last Load more failed, or "". */
  failure: string;
  /** Called with the JSON endpoint for the next page. */
  onLoad: (endpoint: string) => void;
}) {
  const location = useLocation();
  const endCursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  const params = withoutNewsletterOutcome(new URLSearchParams(location.search));
  if (endCursor) params.set("after", endCursor);
  const nextSearch = params.toString();
  // Without JavaScript, the link opens the next page on its own.
  const href = `${basePath}?${nextSearch}`;

  return (
    <>
      {/* Rendered even after the last page, so the region is already in place when its text changes. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {endCursor ? (
        <div className="mt-12 flex flex-col items-center gap-3">
          <p className="text-on-surface-secondary text-sm">
            {countLabel ?? `Showing ${loadedCount} products`}
          </p>
          <Link
            to={href}
            preventScrollReset
            aria-disabled={isLoading}
            className={`button-outline rounded-button focus-visible:outline-accent inline-flex h-11 items-center justify-center gap-2 px-6 text-sm font-medium no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,transform] motion-safe:active:scale-[0.97] ${isLoading ? "pointer-events-none" : ""}`}
            onClick={(event) => {
              event.preventDefault();
              if (!isLoading) onLoad(loadMoreEndpoint(basePath, nextSearch));
            }}
          >
            {isLoading ? "Loading…" : "Load more"}
          </Link>
          {/* Always rendered, so a failure is announced when its text arrives. */}
          <p role="alert" className="text-critical text-center text-sm">
            {failure}
          </p>
        </div>
      ) : null}
    </>
  );
}
