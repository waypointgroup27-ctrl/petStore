// The "nothing here" panel: an empty cart, a search with no results, a filtered collection
// with nothing left. Its words come from the page that shows it.
import type { ReactNode } from "react";
import { Link } from "react-router";

import { buttonClass } from "~/lib/ui";

export type EmptyPanelAction = { to: string; label: string; preventScrollReset?: boolean };

/** Where to go when there's nothing here: the two pet landers. */
export const PET_ACTIONS: readonly EmptyPanelAction[] = [
  { to: "/collections/dogs", label: "Shop dogs" },
  { to: "/collections/cats", label: "Shop cats" },
];

/** A tinted panel with a heading, a line of help and up to two links styled as buttons. */
export function EmptyPanel({
  heading,
  children,
  actions,
}: {
  heading: string;
  children: ReactNode;
  /** The first is the primary button, the second the outlined one. */
  actions: readonly EmptyPanelAction[];
}) {
  return (
    <div className="bg-surface-secondary px-margin grid justify-items-center gap-4 rounded-[2px] py-14 text-center md:py-16">
      <h2 className="font-heading text-on-surface text-2xl font-semibold tracking-[-0.02em] text-balance">
        {heading}
      </h2>
      <p className="text-on-surface-secondary max-w-[36rem]">{children}</p>
      {actions.length > 0 ? (
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {actions.map((action, index) => (
            <Link
              key={action.to}
              to={action.to}
              preventScrollReset={action.preventScrollReset}
              className={buttonClass(index === 0 ? "primary" : "secondary")}
            >
              {action.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
