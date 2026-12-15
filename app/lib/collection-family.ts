// A collection's family in the main menu (Shopify admin › Content › Menus › the main
// menu): its parent collection and the sub-collections listed under that parent.
// Every page in the family shows the sub-collections as category links (with photos on
// the Dogs and Cats pages) and hides those that have no products yet. Pure, so it's
// tested without the Storefront API.

/** One sub-collection under a menu parent, as the category links need it. */
export type FamilyMember<Image> = {
  handle: string;
  /** The menu item's title, so tiles read the same as the menu. */
  title: string;
  /** The collection's description in admin; empty when it has none. */
  description: string;
  productCount: number;
  image: Image | null;
};

/** The menu parent itself, for the "All dogs" link. */
export type FamilyParent<Image> = {
  handle: string;
  title: string;
  /** Null when the menu query didn't count its products. */
  productCount: number | null;
  image: Image | null;
};

export type CollectionFamily<Image> = {
  /** The menu parent's collection handle. */
  parentHandle: string;
  parent: FamilyParent<Image>;
  /** True when the page being shown is the parent itself (a lander). */
  isParent: boolean;
  /** Every sub-collection under the parent, in menu order, empty ones included. */
  members: FamilyMember<Image>[];
};

type RawCollection<Image> = {
  handle: string;
  description?: string | null;
  image?: Image | null;
  products?: { nodes: readonly { featuredImage?: Image | null }[] } | null;
  productCount: number;
};

type RawResource<Image> =
  { handle?: string; productCount?: number; image?: Image | null } | null | undefined;

/** A main-menu item with its resource narrowed to what this needs. */
export type FamilyMenuItem<Image> = {
  title: string;
  resource?: RawResource<Image>;
  items?: readonly {
    title: string;
    resource?: (Partial<RawCollection<Image>> & { handle?: string }) | null;
  }[];
};

/**
 * Finds the family of the collection `handle` in the main menu: the top-level item whose
 * collection it is, or the one that lists it as a sub-collection. Null when the collection
 * isn't in the menu or its parent lists no collections. A sub-collection with no image of
 * its own takes its first product's photo.
 */
export function findCollectionFamily<Image>(
  menuItems: readonly FamilyMenuItem<Image>[] | null | undefined,
  handle: string,
): CollectionFamily<Image> | null {
  for (const parent of menuItems ?? []) {
    const parentHandle = parent.resource?.handle;
    if (!parentHandle) continue;

    const members: FamilyMember<Image>[] = [];
    for (const child of parent.items ?? []) {
      const collection = child.resource;
      if (!collection?.handle || typeof collection.productCount !== "number") continue;
      members.push({
        handle: collection.handle,
        title: child.title,
        description: collection.description ?? "",
        productCount: collection.productCount,
        image: collection.image ?? collection.products?.nodes[0]?.featuredImage ?? null,
      });
    }
    if (members.length === 0) continue;

    const isParent = parentHandle === handle;
    if (isParent || members.some((member) => member.handle === handle)) {
      const productCount = parent.resource?.productCount;
      return {
        parentHandle,
        parent: {
          handle: parentHandle,
          title: parent.title,
          productCount: typeof productCount === "number" ? productCount : null,
          image: parent.resource?.image ?? null,
        },
        isParent,
        members,
      };
    }
  }
  return null;
}

/**
 * The sub-collections worth linking to: those with products, plus the page being shown
 * so its own chip never disappears.
 */
export function stockedMembers<Image>(
  family: CollectionFamily<Image>,
  currentHandle: string,
): FamilyMember<Image>[] {
  return family.members.filter(
    (member) => member.productCount > 0 || member.handle === currentHandle,
  );
}
