// Small decisions the collection page makes from its data: its heading, its category links,
// and which "nothing here" message to show. Collections and their menu family live in
// Shopify admin (Products › Collections; Content › Menus › the main menu). Pure, so it's
// tested without React.
import { parseCollectionParams } from "@shopify/hydrogen";

import { stockedMembers, type CollectionFamily } from "~/lib/collection-family";

// The pages that are about one pet, by collection handle. Any other menu parent (Home &
// Living) keeps its own title, so a new parent never gets a made-up question.
const PET_NOUNS: Readonly<Record<string, string>> = { dogs: "dog", cats: "cat" };

/** A menu parent's heading: "What does your dog need?" on Dogs and Cats, else the title. */
export function landerHeading(handle: string, title: string): string {
  const noun = PET_NOUNS[handle];
  return noun ? `What does your ${noun} need?` : title;
}

/** One link in the row of categories above the products. */
export type CategoryLink<Image> = {
  to: string;
  title: string;
  /** Null when it isn't known (the parent's count failed). */
  productCount: number | null;
  image: Image | null;
  current: boolean;
};

/**
 * The row of categories: "All dogs" (the menu parent), then each sub-collection in menu order.
 * Sub-collections with no products are left out, so nobody lands on an empty page, except
 * the page being shown, so its own link never disappears.
 */
export function categoryLinks<Image>(
  family: CollectionFamily<Image>,
  currentHandle: string,
): CategoryLink<Image>[] {
  const { parent } = family;
  const members = stockedMembers(family, currentHandle);
  return [
    {
      to: `/collections/${parent.handle}`,
      title: `All ${parent.title.toLowerCase()}`,
      productCount: parent.productCount,
      // Without its own image in admin, "All dogs" borrows its first category's photo.
      image: parent.image ?? members.find((member) => member.image)?.image ?? null,
      current: parent.handle === currentHandle,
    },
    ...members.map((member) => ({
      to: `/collections/${member.handle}`,
      title: member.title,
      productCount: member.productCount,
      image: member.image,
      current: member.handle === currentHandle,
    })),
  ];
}

/** True when the page's search params narrow the products with at least one filter. */
export function hasActiveFilters(search: string): boolean {
  return parseCollectionParams(new URLSearchParams(search)).filters.length > 0;
}
