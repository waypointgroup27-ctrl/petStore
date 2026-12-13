// Small decisions the collection page makes from its data: which image loads first, and
// which "nothing here" message to show. Collections and their menu family live in Shopify
// admin (Products › Collections; Content › Menus › the main menu). Pure, so it's tested
// without React.
import { parseCollectionParams } from "@shopify/hydrogen";

/**
 * Whether the first product card takes the page's one high-priority image. A lander shows
 * the mosaic instead of the collection's photo, so there it's the first tile's photo, else
 * this card. Any other collection page shows its own photo, else this card.
 */
export function productGridTakesPriority({
  isLander,
  firstTileHasImage,
  collectionHasImage,
}: {
  isLander: boolean;
  firstTileHasImage: boolean;
  collectionHasImage: boolean;
}): boolean {
  return isLander ? !firstTileHasImage : !collectionHasImage;
}

const LANDER_VIEW_PARAM = "view";
const LANDER_VIEW_ALL = "all";

/** A lander's full listing, with filters: `/collections/dogs?view=all`. */
export function landerListingPath(handle: string): string {
  return `/collections/${handle}?${LANDER_VIEW_PARAM}=${LANDER_VIEW_ALL}`;
}

/**
 * Whether a lander (Dogs, Cats) shows every product with filters, rather than its mosaic and
 * newest few. True for `?view=all`, and for any filter, sort or page cursor, so a shared or
 * bookmarked listing URL never lands on the short view.
 */
export function landerShowsEveryProduct(search: URLSearchParams): boolean {
  if (search.get(LANDER_VIEW_PARAM) === LANDER_VIEW_ALL || search.has("after")) return true;
  const browse = parseCollectionParams(search);
  return browse.filters.length > 0 || browse.sortKey != null;
}

/** True when the page's search params narrow the products with at least one filter. */
export function hasActiveFilters(search: string): boolean {
  return parseCollectionParams(new URLSearchParams(search)).filters.length > 0;
}
