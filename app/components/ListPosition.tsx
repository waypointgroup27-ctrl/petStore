// Screen-reader-only "2 of 5" after a menu item, category, filter value or product option.
// Visually hidden, so the visible text still starts the accessible name (2.5.3 Label in Name).
import { listPosition } from "~/lib/list-position";

/** Put it last inside the link, label or button, after the visible text. */
export function ListPosition({ index, total }: { index: number; total: number }) {
  const position = listPosition(index, total);
  if (!position) return null;
  return <span className="sr-only">{`, ${position}`}</span>;
}
