// The photo tiles in the search panel before anyone types: the main menu's collections, then
// shopping by need. Everything here is set in Shopify admin: the menu is Content › Menus ›
// `pawven-main-menu`; the needs are the homepage's "shop by need" tiles (Content › Metaobjects ›
// "PAWVEN homepage"). Feeding isn't one of those tiles, so it's added here from its collection.
import { gql, type StorefrontApi } from "@shopify/hydrogen";

import { menuShortcuts, NEW_ARRIVALS_PATH, type NavItem } from "~/lib/menu";
import type { CachedStorefrontClient } from "~/lib/storefront";
import { SHOP_CACHE } from "~/lib/storefront-cache";

const FEEDING_PATH = "/collections/feeding-stations";

export const SEARCH_TILES_QUERY = gql(`
  query SearchTiles {
    home: metaobject(handle: { type: "pawven_homepage", handle: "home" }) {
      needs: field(key: "explore_tiles") {
        references(first: 4) {
          nodes {
            ... on Metaobject {
              title: field(key: "title") { value }
              image: field(key: "image") {
                reference { ... on MediaImage { image { url width height } } }
              }
              collection: field(key: "collection") {
                reference {
                  ... on Collection {
                    handle
                    products(first: 1) { nodes { id } }
                  }
                }
              }
            }
          }
        }
      }
    }
    feeding: collection(handle: "feeding-stations") {
      image { url width height }
      products(first: 1) { nodes { featuredImage { url width height } } }
    }
    newArrivals: collection(handle: "new-trending") {
      image { url width height }
      products(first: 1, sortKey: CREATED, reverse: true) {
        nodes { featuredImage { url width height } }
      }
    }
  }
`);

export type SearchTilesQueryResult = StorefrontApi.ResultOf<typeof SEARCH_TILES_QUERY>;

export type SearchTileImage = { url: string; width?: number | null; height?: number | null };
export type SearchTile = { title: string; to: string; image: SearchTileImage | null };

/**
 * The menu's collections, then each need that has a title and a product to show, then Feeding.
 * No collection appears twice: the first tile stays, with the repeat's photo if it had none.
 * A tile's photo is null when admin has none.
 */
export function buildSearchTiles(
  menu: readonly NavItem[],
  data: SearchTilesQueryResult | null,
): SearchTile[] {
  const tiles: SearchTile[] = menuShortcuts(menu).map(({ title, to }) => ({
    title,
    to,
    image: to === NEW_ARRIVALS_PATH ? collectionPhoto(data?.newArrivals) : null,
  }));

  for (const node of data?.home?.needs?.references?.nodes ?? []) {
    if (!("collection" in node)) continue;
    const title = node.title?.value?.trim();
    const collection = node.collection?.reference;
    if (!title || !collection || !("handle" in collection)) continue;
    if (collection.products.nodes.length === 0) continue;
    const media = node.image?.reference;
    tiles.push({
      title,
      to: `/collections/${collection.handle}`,
      image: media && "image" in media ? (media.image ?? null) : null,
    });
  }

  if (data?.feeding && data.feeding.products.nodes.length > 0) {
    tiles.push({ title: "Feeding", to: FEEDING_PATH, image: collectionPhoto(data.feeding) });
  }

  const byPath = new Map<string, SearchTile>();
  for (const tile of tiles) {
    const first = byPath.get(tile.to);
    byPath.set(tile.to, first ? { ...first, image: first.image ?? tile.image } : tile);
  }
  return [...byPath.values()];
}

/** The collection's own photo in admin, else its first product's. */
function collectionPhoto(
  collection: SearchTilesQueryResult["feeding"] | undefined,
): SearchTileImage | null {
  return collection?.image ?? collection?.products.nodes[0]?.featuredImage ?? null;
}

/**
 * Loads what `buildSearchTiles` adds to the menu. Null when the query fails: the root loader
 * calls this, and extra tiles must never take a page down.
 */
export async function loadSearchTiles(
  storefrontClient: CachedStorefrontClient,
): Promise<SearchTilesQueryResult | null> {
  try {
    const { data, errors } = await storefrontClient.graphql(SEARCH_TILES_QUERY, {
      cache: SHOP_CACHE,
    });
    if (errors) {
      console.error(`Search tiles query failed: ${errors.map((e) => e.message).join("\n")}`);
    }
    return data ?? null;
  } catch (error) {
    console.error("Search tiles query failed", error);
    return null;
  }
}
