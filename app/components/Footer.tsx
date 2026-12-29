import { Link } from "react-router";

import type { LayoutMenus } from "~/lib/root-layout";
import { EMAILS_PATH } from "~/lib/email-sign-up";
import { withoutEmptyCollections, type NavItem } from "~/lib/menu";
import type { StorefrontShop } from "~/lib/storefront-shop";

import { PlusIcon } from "./Icons";
import { Wordmark } from "./Logo";
import { ListPosition } from "./ListPosition";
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

function FooterLinks({ items }: { items: NavItem[] }) {
  return (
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
  );
}

/**
 * One column of links. On phones it's a row that opens, to keep the footer short. A `<details>`
 * can't be held open by CSS on wider screens in every browser, so the list is there twice and only
 * one shows; `display: none` hides the other from screen readers too. A group stays open after its
 * link is followed: focus is still on that link, and closing would hide it.
 */
function FooterMenu({ id, heading, items }: { id: string; heading: string; items: NavItem[] }) {
  if (items.length === 0) return null;

  return (
    <nav aria-labelledby={id}>
      <details className="pw-disclosure border-on-inverse/20 border-b sm:hidden">
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 text-base font-semibold">
          <h2>{heading}</h2>
          <PlusIcon className="pw-disclosure-icon size-3" />
        </summary>
        <div>
          <div className="pb-4">
            <FooterLinks items={items} />
          </div>
        </div>
      </details>
      <div className="max-sm:hidden">
        <h2 id={id} className="text-on-inverse/85 mb-2 text-sm font-semibold">
          {heading}
        </h2>
        <FooterLinks items={items} />
      </div>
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
        aria-labelledby="emails-invite-heading"
        className="max-w-page px-margin mx-auto grid w-full gap-8 pt-16 pb-12 md:grid-cols-2 md:items-end md:gap-16 md:pt-20"
      >
        <div className="max-w-xl">
          <h2
            id="emails-invite-heading"
            className="font-heading text-[clamp(1.75rem,0.675rem_+_2.25vw,2.5rem)] leading-[1.05] font-semibold tracking-tight text-balance"
          >
            Join the <span className="whitespace-nowrap">Skye & Yogi</span> community.
          </h2>
          <p className="text-on-inverse/85 mt-3 text-base leading-relaxed">
            Discover new arrivals, thoughtful finds and a little inspiration for life with pets.
          </p>
        </div>
        {/* A link, not a form here: signing up needs a sign-in first (routes/emails.tsx). */}
        <Link
          to={EMAILS_PATH}
          className="bg-surface text-on-surface hover:bg-surface-secondary focus-visible:outline-on-inverse inline-flex min-h-12 items-center justify-center justify-self-start rounded-[2px] px-6 text-[0.9375rem] font-semibold no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:justify-self-stretch motion-safe:transition-[color,background-color] md:justify-self-end"
        >
          Sign up for emails
        </Link>
      </section>

      <div className="max-w-page px-margin mx-auto w-full">
        <div className="border-on-inverse/20 grid gap-10 border-t py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="flex max-w-xs flex-col gap-5">
            <Link
              to="/"
              aria-label={`${shopInfo.name} home`}
              className="text-on-inverse focus-visible:outline-on-inverse -mx-2 inline-flex min-h-12 items-center self-start rounded-sm px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Wordmark className="w-44" tone="white" />
            </Link>
            <p className="text-on-inverse/80 text-[0.9375rem] leading-relaxed">
              Thoughtful essentials for dogs, cats and the homes they share. A better everyday for
              pets.
            </p>
          </div>
          {/* One block on phones, so the rows sit together; two columns of the grid from 40rem. */}
          <div className="border-on-inverse/20 empty:hidden max-sm:border-t sm:contents">
            <FooterMenu
              id="footer-shop-heading"
              heading="Shop"
              items={withoutEmptyCollections(menus.footerShop)}
            />
            <FooterMenu id="footer-help-heading" heading="Help" items={helpItems} />
          </div>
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
          <ul role="list" className="flex flex-wrap gap-x-5 gap-y-1 empty:hidden">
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
