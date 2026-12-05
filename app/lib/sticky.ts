// Where a sticky column should stick so none of it is ever out of reach. Used by the product page's
// info column (`routes/product.tsx`). Nothing here is edited in Shopify admin.

/** Space kept between a tall column's bottom edge and the bottom of the window, in px. */
export const STICKY_BOTTOM_GAP_PX = 16;

/**
 * The `top` a sticky column needs, in px, or `null` to keep its usual offset.
 *
 * A column that fits below its usual offset keeps it. A taller one would stick with its bottom
 * hidden under the window's edge, along with whatever is down there (on the product page, the
 * option pills and Add to cart), until the page scrolls past the whole gallery beside it. So
 * a tall column gets a negative top instead: it scrolls with the page until its bottom is in view
 * and sticks from there.
 */
export function stickyTopFor({
  columnHeight,
  windowHeight,
  usualTop,
}: {
  columnHeight: number;
  windowHeight: number;
  usualTop: number;
}): number | null {
  if (usualTop + columnHeight <= windowHeight) return null;
  return windowHeight - columnHeight - STICKY_BOTTOM_GAP_PX;
}
