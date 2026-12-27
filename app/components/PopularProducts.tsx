// The homepage's "Popular products": Shopify's best sellers for each pet, with a Dogs / Cats
// switch. The collections are the hero's panel 1 and panel 2 in Shopify admin: Content ›
// Metaobjects › "PAWVEN homepage". The tabs follow the WAI-ARIA APG Tabs pattern.
import { useId, useRef, useState, type KeyboardEvent } from "react";

import { ProductCarousel } from "~/components/ProductCarousel";
import type { ProductCardData } from "~/components/ProductCard";
import { tabTarget } from "~/lib/tabs";

/** One pet's best sellers: the collection's title ("Dogs"), its page and its products. */
export type PopularGroup = { title: string; to: string; products: readonly ProductCardData[] };

/** Groups with no products are left out; with only one left there's nothing to switch between. */
export function PopularProducts({
  heading,
  headingClassName,
  groups,
}: {
  heading: string;
  headingClassName: string;
  groups: readonly PopularGroup[];
}) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const stocked = groups.filter((group) => group.products.length > 0);
  if (stocked.length === 0) return null;
  const hasTabs = stocked.length > 1;
  const current = Math.min(selected, stocked.length - 1);

  // Moving to a tab shows its products straight away: they're already on the page.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = tabTarget(event.key, current, stocked.length);
    if (next < 0) return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="max-w-page px-margin mx-auto w-full pt-12 md:pt-20"
    >
      <div className="mb-4 flex flex-col items-center gap-5 text-center">
        <h2 id={`${id}-heading`} className={headingClassName}>
          {heading}
        </h2>
        {hasTabs ? (
          <div role="tablist" aria-labelledby={`${id}-heading`} className="pw-tabs">
            {stocked.map((group, index) => (
              <button
                key={`${group.to}-${index}`}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                id={`${id}-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={index === current}
                aria-controls={`${id}-panel-${index}`}
                tabIndex={index === current ? 0 : -1}
                onClick={() => setSelected(index)}
                onKeyDown={onKeyDown}
                className="pw-tab"
              >
                {group.title}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {stocked.map((group, index) => (
        <div
          key={`${group.to}-${index}`}
          id={`${id}-panel-${index}`}
          role={hasTabs ? "tabpanel" : undefined}
          aria-labelledby={hasTabs ? `${id}-tab-${index}` : undefined}
          hidden={index !== current}
        >
          <ProductCarousel
            link={{ to: group.to, label: `Shop all ${group.title.toLowerCase()}` }}
            products={group.products}
          />
        </div>
      ))}
    </section>
  );
}
