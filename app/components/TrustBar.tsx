// The band under the homepage hero: three short reasons to shop here. The words are in code, not
// in Shopify admin. Only claims the shop can stand behind belong here (ENGINEERING.md §8): the
// first two come from the About page, and checkout is Shopify's. Add a returns or delivery promise
// only once the matching policy is published in admin.
import type { ReactElement } from "react";

import { HeartIcon, LockIcon, PawIcon } from "~/components/Icons";

type TrustPoint = { icon: ReactElement; text: string };

const TRUST_POINTS: readonly TrustPoint[] = [
  { icon: <HeartIcon />, text: "Thoughtfully selected" },
  { icon: <PawIcon />, text: "For dogs, cats and their homes" },
  { icon: <LockIcon />, text: "Secure checkout with Shopify" },
];

/** Stacked on phones, one row from 48rem. */
export function TrustBar() {
  return (
    <section aria-label="Why shop with us" className="bg-primary text-interactive-text w-full">
      <ul
        role="list"
        className="max-w-page px-margin mx-auto flex flex-col gap-x-8 gap-y-3 py-4 md:flex-row md:flex-wrap md:justify-between"
      >
        {TRUST_POINTS.map(({ icon, text }) => (
          <li key={text} className="flex min-w-0 items-center gap-3 text-base font-semibold">
            {icon}
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
