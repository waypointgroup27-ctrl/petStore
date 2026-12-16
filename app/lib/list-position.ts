// "2 of 5": where an item sits in its list, for screen readers. Menus, the category row, filter
// values and product options read it after each item's name (components/ListPosition.tsx), so a
// listener tabbing through knows how far along they are. Native lists only say their length once,
// on the way in, and say nothing as focus moves between the links inside.

/**
 * The position of the item at `index` (zero-based) in a list of `total`, as "2 of 5", or null
 * when there's nothing to say: a list of one, or an index outside the list.
 */
export function listPosition(index: number, total: number): string | null {
  if (!Number.isInteger(index) || !Number.isInteger(total)) return null;
  if (total < 2 || index < 0 || index >= total) return null;
  return `${index + 1} of ${total}`;
}

/** An accessible name with the position after it: "Small, 1 of 3". Just the name when it has none. */
export function withListPosition(name: string, index: number, total: number): string {
  const position = listPosition(index, total);
  return position ? `${name}, ${position}` : name;
}
