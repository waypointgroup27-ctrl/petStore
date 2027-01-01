// The sheet a product card's bag button opens on phones, to choose a size or colour and add it.
// `QuickAdd.tsx` loads this code and opens the sheet.
import { useEffect, useState } from "react";
import { Link } from "react-router";

import type { ProductCardData } from "~/components/ProductCard";
import { useCart, useCartForm } from "~/lib/cart";
import { recordCartChange } from "~/lib/cart-announcements";
import { closeDialog, openCartDrawer } from "~/lib/cart-drawer";
import { cartLineName } from "~/lib/cart-line";
import { formatPrice } from "~/lib/money";
import { optionLabel } from "~/lib/option-label";
import {
  findVariant,
  initialChoices,
  QUICK_ADD_SHEET_ID,
  quickAddEndpoint,
  readQuickAddOptions,
  type QuickAddChoices,
  type QuickAddOptions,
  type QuickAddVariant,
} from "~/lib/quick-add";

import { BottomSheet } from "./BottomSheet";
import { QuickAddPhotos } from "./QuickAddPhotos";

/** `options` is null when the shopper has to choose on the product page instead. */
type Loaded = { options: QuickAddOptions | null; failed: boolean };

/** The sheet for the product last chosen, if any. `QuickAddProvider` gives each opening a new `key`. */
export function QuickAddSheet({ product }: { product: ProductCardData | null }) {
  return product ? <ProductSheet product={product} /> : null;
}

function ProductSheet({ product }: { product: ProductCardData }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [choices, setChoices] = useState<QuickAddChoices>({});

  // A plain fetch in try/catch, not a fetcher: a failure must not replace the page behind.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      let options: QuickAddOptions | null = null;
      let failed = false;
      try {
        const response = await fetch(quickAddEndpoint(product.handle), {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (response.ok) options = readQuickAddOptions(await response.json());
        else failed = true;
      } catch {
        // Offline or an unreadable answer.
        failed = true;
      }
      if (controller.signal.aborted) return;
      setChoices(initialChoices(options?.variants ?? []));
      setLoaded({ options, failed });
    })();
    return () => controller.abort();
  }, [product.handle]);

  const options = loaded?.options ?? null;
  const variant = options ? findVariant(options.variants, choices) : null;
  // The card's own photo is there at once, so the sheet doesn't grow when the rest arrive.
  const cardPhotos = product.featuredImage ? [product.featuredImage] : [];
  const photos = options?.photos.length ? options.photos : cardPhotos;

  return (
    <BottomSheet
      id={QUICK_ADD_SHEET_ID}
      title={product.title}
      className="drawer-bottom-narrow"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Both regions are here from the start: screen readers skip one that arrives filled in. */}
          <div className="text-on-surface text-lg font-medium">
            <p role="status" aria-atomic="true">
              {loaded?.failed ? null : <SheetStatus loaded={loaded} variant={variant} />}
            </p>
            <p role="alert" className="text-sm font-normal">
              {loaded?.failed
                ? "We couldn’t load the options. Choose them on the product page."
                : null}
            </p>
          </div>
          {options ? <AddChoice product={product} variant={variant} /> : null}
        </div>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <QuickAddPhotos photos={photos} shown={variant?.photo ?? null} />
        {options?.options.map((option) => (
          <fieldset key={option.name} className="space-y-2">
            <legend className="text-on-surface text-sm font-medium">
              {optionLabel(option.name, option.optionValues)}
            </legend>
            <div className="flex flex-wrap gap-2">
              {option.optionValues.map(({ name: value }) => {
                const selected = choices[option.name] === value;
                const match = findVariant(options.variants, {
                  ...choices,
                  [option.name]: value,
                });
                const inStock = match?.availableForSale;
                return (
                  // Sold-out values stay choosable: with two options, another value of the
                  // other one may be in stock.
                  <label
                    key={value}
                    className={`option-pill has-[input:focus-visible]:outline-accent relative has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 ${selected ? "is-selected" : inStock ? "" : "option-pill-sold-out"}`}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name={`quick-add-${option.name}`}
                      value={value}
                      checked={selected}
                      onChange={() => setChoices({ ...choices, [option.name]: value })}
                    />
                    {value}
                    {inStock ? "" : match ? " (Sold out)" : " (Not available)"}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        <Link
          to={`/products/${product.handle}`}
          className="pw-text-link text-on-surface justify-self-start"
          onClick={() => closeDialog(QUICK_ADD_SHEET_ID)}
        >
          See full product
        </Link>
      </div>
    </BottomSheet>
  );
}

/** What the sheet is doing, then the chosen variant's price. */
function SheetStatus({
  loaded,
  variant,
}: {
  loaded: Loaded | null;
  variant: QuickAddVariant | null;
}) {
  if (!loaded?.options) {
    const message = loaded ? "Choose your options on the product page." : "Loading options…";
    return <span className="text-sm font-normal">{message}</span>;
  }
  if (!variant) return "Not available";
  return (
    <>
      <span className="sr-only">Price </span>
      {formatPrice(variant.price)}
      {variant.availableForSale ? null : <span className="sr-only">, sold out</span>}
    </>
  );
}

/** Adds the chosen variant, then opens the cart. */
function AddChoice({
  product,
  variant,
}: {
  product: ProductCardData;
  variant: QuickAddVariant | null;
}) {
  const { formProps, register } = useCartForm();
  const busy = useCart((state) => state.pending.lines.size > 0);
  const available = variant?.availableForSale ?? false;
  // aria-disabled, never `disabled`, so the button keeps focus and says why it can't be used.
  const blocked = busy || !available;

  return (
    <form
      {...formProps({
        beforeSubmit: (event) => {
          if (blocked) event.preventDefault();
        },
        afterSubmit: () => {
          if (!variant) return;
          recordCartChange({
            kind: "added",
            lineName: cartLineName(
              product.title,
              variant.selectedOptions.map((option) => option.value),
            ),
          });
          // Closed first, so focus is back on the card's button when the cart opens, and closing
          // the cart returns it there.
          closeDialog(QUICK_ADD_SHEET_ID);
          openCartDrawer();
        },
      })}
    >
      <input type="hidden" {...register("merchandiseId", { value: variant?.id ?? "" })} />
      <input type="hidden" {...register("quantity", { value: 1 })} />
      <button
        {...register("add")}
        type="submit"
        className="rounded-button button-primary min-h-12 cursor-pointer px-7 py-2 text-[0.9375rem] font-semibold aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        aria-disabled={blocked || undefined}
      >
        {available ? "Add to cart" : variant ? "Sold out" : "Not available"}
      </button>
    </form>
  );
}
