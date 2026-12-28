// Stand-in photos for the homepage's "Shop by pet" tiles, until the shop has its own.
// Both are CC0 (free to use, no credit needed), from Wikimedia Commons:
// https://commons.wikimedia.org/wiki/File:Happy_dog_at_Anjuna_Beach_(Unsplash).jpg
// https://commons.wikimedia.org/wiki/File:Cat_love_(Unsplash).jpg
import cat1600 from "~/assets/placeholder-cat-1600.webp";
import cat800 from "~/assets/placeholder-cat-800.webp";
import dog1600 from "~/assets/placeholder-dog-1600.webp";
import dog800 from "~/assets/placeholder-dog-800.webp";
import type { PetTileImage } from "~/components/PetTiles";

/** A smiling tan dog in warm light. */
export const DOG_PHOTO: PetTileImage = {
  url: dog800,
  srcSet: `${dog800} 800w, ${dog1600} 1600w`,
  altText: null,
  width: 1600,
  height: 1067,
};

/** A grey cat in front of a cream wall. */
export const CAT_PHOTO: PetTileImage = {
  url: cat800,
  srcSet: `${cat800} 800w, ${cat1600} 1600w`,
  altText: null,
  width: 1600,
  height: 1067,
};
