// The product's photos at the top of the quick add sheet, in a row that scrolls sideways. Phones
// swipe; from 48rem there are arrows too. Photos and their alt text are the product's own in
// Shopify admin.
import { useEffect, useRef, useState } from "react";

import { imageAtWidth, imageSrcSet } from "~/lib/image";
import type { QuickAddPhoto } from "~/lib/quick-add";

import { ChevronIcon } from "./Icons";

const ARROW_BUTTON =
  "bg-surface border-border-control text-on-surface absolute top-1/2 hidden size-icon-target -translate-y-1/2 cursor-pointer items-center justify-center rounded-[2px] border aria-disabled:cursor-not-allowed aria-disabled:*:opacity-40 md:inline-flex";

/** `shown` is the chosen variant's photo: the row moves to it when it changes. */
export function QuickAddPhotos({
  photos,
  shown,
}: {
  photos: readonly QuickAddPhoto[];
  shown: string | null;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const shownIndex = photos.findIndex((photo) => photo.url === shown);
  const hasMany = photos.length > 1;

  function updateEnds() {
    const track = trackRef.current;
    if (!track) return;
    const start = track.scrollLeft <= 1;
    const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    setEnds((last) => (last.start === start && last.end === end ? last : { start, end }));
  }

  // Scrolls only this row, never the sheet, which scrollIntoView could. At once, not smoothly: a
  // choice has just been made, and its photo should be there.
  useEffect(() => {
    const track = trackRef.current;
    const slide = track?.children[shownIndex];
    const first = track?.children[0];
    if (!track || !(slide instanceof HTMLElement) || !(first instanceof HTMLElement)) return;
    track.scrollTo({ left: slide.offsetLeft - first.offsetLeft });
  }, [shownIndex]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // Runs once on observing, then whenever the row's width changes.
    const observer = new ResizeObserver(updateEnds);
    observer.observe(track);
    return () => observer.disconnect();
  }, [photos]);

  function scroll(direction: 1 | -1) {
    const track = trackRef.current;
    const slide = track?.children[0];
    if (!track || !(slide instanceof HTMLElement)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({
      left: direction * slide.offsetWidth,
      behavior: reduce ? "auto" : "smooth",
    });
  }

  if (photos.length === 0) return null;

  return (
    <div className="relative -mx-4 -mt-1.5">
      <div
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Product photos"
        // A scroll container is the documented exception to this rule: without a tab stop,
        // keyboard users in Safari and Firefox can't scroll it.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={hasMany ? 0 : undefined}
        onScroll={updateEnds}
        // The ring goes inside, in the padding around the photos: the sheet would clip it.
        className="scrollbar-none relative flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto overscroll-x-contain px-4 py-1.5 -outline-offset-2"
      >
        {photos.map((photo, index) => (
          <div
            key={photo.url}
            role="group"
            aria-roledescription="slide"
            aria-label={`Slide ${index + 1} of ${photos.length}`}
            className="bg-surface-secondary aspect-square w-[62%] max-w-60 shrink-0 snap-start overflow-hidden rounded-[2px]"
          >
            <img
              src={imageAtWidth(photo.url, 480, 1, photo)}
              srcSet={imageSrcSet(photo.url, [160, 240, 360, 480, 720], 1, photo)}
              sizes="(min-width: 25rem) 15rem, 62vw"
              // Without alt text in admin the slide's label and the sheet's heading say enough.
              alt={photo.altText ?? ""}
              className="size-full object-cover"
              loading={index < 2 ? "eager" : "lazy"}
            />
          </div>
        ))}
      </div>
      {hasMany && !(ends.start && ends.end) ? (
        <>
          {/* aria-disabled, never `disabled`: the press that reaches an end would drop focus. */}
          <button
            type="button"
            className={`${ARROW_BUTTON} start-6`}
            onClick={() => scroll(-1)}
            aria-label="Previous photo"
            aria-disabled={ends.start || undefined}
          >
            <ChevronIcon direction="left" />
          </button>
          <button
            type="button"
            className={`${ARROW_BUTTON} end-6`}
            onClick={() => scroll(1)}
            aria-label="Next photo"
            aria-disabled={ends.end || undefined}
          >
            <ChevronIcon direction="right" />
          </button>
        </>
      ) : null}
    </div>
  );
}
