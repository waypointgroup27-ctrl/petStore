// A heading and a row of product cards that scrolls sideways: the homepage's "New & trending" and
// the product page's "You may also like". Phones swipe, with no arrows by the
// owner's choice; from 48rem the arrows do the same job (docs/accessibility.md §5.11). It never moves on its own.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

import { ChevronIcon } from "~/components/Icons";
import { ProductCard, type ProductCardData } from "~/components/ProductCard";

const ARROW_BUTTON =
  "border-border-control text-on-surface hover:bg-surface-secondary aria-disabled:hover:bg-transparent motion-safe:transition-[color,background-color] inline-flex size-icon-target cursor-pointer items-center justify-center rounded-[2px] border aria-disabled:cursor-not-allowed aria-disabled:*:opacity-40";

export function ProductCarousel({
  heading,
  link,
  products,
}: {
  heading: { id: string; text: string; className: string };
  link: { to: string; label: string };
  products: readonly ProductCardData[];
}) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });

  function updateEnds() {
    const track = trackRef.current;
    if (!track) return;
    const start = track.scrollLeft <= 1;
    const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    setEnds((last) => (last.start === start && last.end === end ? last : { start, end }));
  }

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // Runs once on observing, then whenever the row's width changes.
    const observer = new ResizeObserver(updateEnds);
    observer.observe(track);
    return () => observer.disconnect();
  }, [products]);

  function scroll(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  // Every card already fits, so there's nowhere to scroll to.
  const fits = ends.start && ends.end;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 md:mb-9 md:items-end">
        <h2 id={heading.id} className={heading.className}>
          {heading.text}
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          <Link to={link.to} prefetch="intent" className="pw-text-link text-on-surface">
            {link.label}
          </Link>
          {fits ? null : (
            <div className="hidden gap-2 md:flex">
              {/* aria-disabled, never `disabled`: the press that reaches an end would drop focus. */}
              <button
                type="button"
                className={ARROW_BUTTON}
                onClick={() => scroll(-1)}
                aria-label="Previous products"
                aria-disabled={ends.start || undefined}
              >
                <ChevronIcon direction="left" />
              </button>
              <button
                type="button"
                className={ARROW_BUTTON}
                onClick={() => scroll(1)}
                aria-label="Next products"
                aria-disabled={ends.end || undefined}
              >
                <ChevronIcon direction="right" />
              </button>
            </div>
          )}
        </div>
      </div>
      {/* Phones show two and a quarter cards, up to the screen's edge, so the cut-off one says there
          are more. With a large default font it's fewer, to keep the words readable. */}
      <ul
        ref={trackRef}
        role="list"
        onScroll={updateEnds}
        className="-mx-margin px-margin scroll-px-margin scrollbar-none -mt-2 grid snap-x snap-mandatory auto-cols-[max(8.5rem,calc((100%+var(--spacing-margin)-1.5rem)/2.25))] grid-flow-col gap-3 overflow-x-auto pt-2 pb-2 sm:auto-cols-[40%] lg:auto-cols-[calc((100%-2.25rem)/4)]"
      >
        {products.map((product) => (
          <li key={product.handle} className="snap-start">
            <ProductCard product={product} sizes="(min-width: 64rem) 25vw, 42vw" />
          </li>
        ))}
      </ul>
    </>
  );
}
