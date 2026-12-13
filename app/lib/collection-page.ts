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

/** True when the page's search params narrow the products with at least one filter. */
export function hasActiveFilters(search: string): boolean {
  return parseCollectionParams(new URLSearchParams(search)).filters.length > 0;
}
