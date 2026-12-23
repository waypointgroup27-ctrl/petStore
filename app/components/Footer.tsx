import { Link } from "react-router";

import type { LayoutMenus } from "~/lib/root-layout";
import type { NavItem } from "~/lib/menu";
import type { StorefrontShop } from "~/lib/storefront-shop";

import { Wordmark } from "./Logo";
import { ListPosition } from "./ListPosition";
import { NewsletterForm } from "./NewsletterForm";
import { PaymentMethodIcon } from "./PaymentMethodIcon";

const linkClass =
  "text-on-inverse/80 hover:text-on-inverse focus-visible:outline-on-inverse inline-flex min-h-11 items-center text-[0.9375rem] no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color]";

/** Written in code (routes/accessibility.tsx), so its link is too: it can't go missing in admin. */
const ACCESSIBILITY_LINK: NavItem = {
  id: "accessibility-statement",
  title: "Accessibility",
  to: "/pages/accessibility",
  external: false,
  items: [],
};

function FooterMenu({ id, heading, items }: { id: string; heading: string; items: NavItem[] }) {
  if (items.length === 0) return null;

  return (
    <nav aria-labelledby={id}>
      <h2 id={id} className="text-on-inverse/85 mb-2 text-sm font-semibold">
        {heading}
      </h2>
      <ul role="list" className="flex flex-col">
        {items.map((item, index) => (
          <li key={item.id}>
            {item.external ? (
              <a href={item.to} className={linkClass} rel="noreferrer">
                {item.title}
                <ListPosition index={index} total={items.length} />
              </a>
            ) : (
              <Link to={item.to} className={linkClass} prefetch="intent">
                {item.title}
                <ListPosition index={index} total={items.length} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Footer({
  shopInfo,
  menus,
  policies,
}: {
  shopInfo: StorefrontShop;
  menus: LayoutMenus;
  policies: { handle: string; title: string }[];
}) {
  const year = new Date().getFullYear();
  // The menu's own link to the statement, if someone adds one in admin, wins over ours.
  const helpItems = menus.footerHelp.some((item) => item.to === ACCESSIBILITY_LINK.to)
    ? menus.footerHelp
    : [...menus.footerHelp, ACCESSIBILITY_LINK];

  return (
    <footer className="bg-surface-inverse text-on-inverse mt-auto w-full">
      <section
        aria-labelledby="newsletter-heading"
        className="max-w-page px-margin mx-auto grid w-full gap-8 pt-16 pb-12 md:grid-cols-2 md:items-end md:gap-16 md:pt-20"
      >
        <div className="max-w-xl">
          <h2
            id="newsletter-heading"
            className="font-heading text-[clamp(1.75rem,0.675rem_+_2.25vw,2.5rem)] leading-[1.05] font-semibold tracking-tight text-balance"
          >
            Join the <span className="whitespace-nowrap">Skye & Yogi</span> community.
          </h2>
          <p className="text-on-inverse/85 mt-3 text-base leading-relaxed">
            Discover new arrivals, thoughtful finds and a little inspiration for life with pets.
          </p>
        </div>
        <NewsletterForm />
      </section>

      <div className="max-w-page px-margin mx-auto w-full">
        <div className="border-on-inverse/20 grid gap-10 border-t py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="flex max-w-xs flex-col gap-5">
            <Link
              to="/"
              aria-label={`${shopInfo.name} home`}
              className="text-on-inverse focus-visible:outline-on-inverse -mx-2 inline-flex min-h-12 items-center self-start rounded-sm px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Wordmark className="h-5 w-auto" decorative />
            </Link>
            <p className="text-on-inverse/80 text-[0.9375rem] leading-relaxed">
              Thoughtful essentials for dogs, cats and the homes they share. A better everyday for
              pets.
            </p>
          </div>
          <FooterMenu id="footer-shop-heading" heading="Shop" items={menus.footerShop} />
          <FooterMenu id="footer-help-heading" heading="Help" items={helpItems} />
          {shopInfo.paymentMethods.length > 0 ? (
            <div>
              <h2
                id="footer-payment-methods-heading"
                className="text-on-inverse/85 mb-2 text-sm font-semibold"
              >
                We accept
              </h2>
              <ul
                role="list"
                aria-labelledby="footer-payment-methods-heading"
                className="flex flex-wrap items-center gap-2"
              >
                {shopInfo.paymentMethods.map((method) => (
                  <li key={method} className="max-w-full">
                    <PaymentMethodIcon method={method} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="border-on-inverse/20 text-on-inverse/70 flex flex-col gap-3 border-t py-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {shopInfo.name}
          </p>
          <ul role="list" className="flex flex-wrap gap-x-5 gap-y-1">
            {policies.map((policy) => (
              <li key={policy.handle}>
                <Link
                  to={`/policies/${policy.handle}`}
                  className="hover:text-on-inverse inline-flex min-h-11 items-center no-underline"
                >
                  {policy.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
