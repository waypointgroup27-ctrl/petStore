import { Link, NavLink } from "react-router";

import { useCart } from "~/lib/cart";
import { CART_DRAWER_ID, SEARCH_DRAWER_ID, openDialogFromLinkClick } from "~/lib/cart-drawer";
import type { NavItem } from "~/lib/menu";
import type { StorefrontShop } from "~/lib/storefront-shop";

import { ArrowIcon } from "./Icons";
import { Wordmark } from "./Logo";
import { MobileNav, MobileNavTrigger } from "./MobileNav";

function cartCountLabel(count: number) {
  return count === 1 ? "Cart (1 item)" : `Cart (${count} items)`;
}

function liveCartCountLabel(count: number) {
  return count === 1 ? "1 item in cart" : `${count} items in cart`;
}

function displayCount(count: number) {
  return count > 99 ? "99+" : String(count);
}

const iconButtonClass =
  "text-on-surface focus-visible:outline-accent relative inline-flex h-11 w-11 items-center justify-center rounded hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-opacity";

function NavLinkItem({ item }: { item: NavItem }) {
  const className =
    "focus-visible:outline-accent relative inline-flex h-full items-center px-3 text-sm font-medium whitespace-nowrap text-on-surface no-underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 after:absolute after:inset-x-3 after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-current motion-safe:after:transition-transform hover:after:scale-x-100 aria-[current=page]:after:scale-x-100";

  if (item.external) {
    return (
      <a href={item.to} className={className} rel="noreferrer">
        {item.title}
      </a>
    );
  }

  return (
    <NavLink to={item.to} className={className} prefetch="intent">
      {item.title}
    </NavLink>
  );
}

function MegaMenu({ item }: { item: NavItem }) {
  return (
    <div className="pw-mega border-border bg-surface absolute inset-x-0 top-full border-y">
      <div className="max-w-page px-margin mx-auto grid w-full grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-12 py-10">
        <div className="flex flex-col items-start gap-4">
          <p className="font-heading text-on-surface text-3xl font-semibold tracking-tight">
            {item.title}
          </p>
          <Link to={item.to} className="pw-link-arrow text-on-surface" prefetch="intent">
            Shop all {item.title.toLowerCase()} <ArrowIcon />
          </Link>
        </div>
        <ul role="list" className="grid grid-cols-2 content-start gap-x-10 gap-y-1">
          {item.items.map((child) => (
            <li key={child.id}>
              <Link
                to={child.to}
                prefetch="intent"
                className="text-on-surface hover:text-on-surface-secondary focus-visible:outline-accent flex min-h-11 items-center text-base no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-colors"
              >
                {child.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function DesktopNav({ menu }: { menu: readonly NavItem[] }) {
  if (menu.length === 0) return null;

  return (
    <nav aria-label="Main navigation" className="hidden h-full justify-center lg:flex" data-desktop-nav>
      <ul role="list" className="flex h-full items-stretch">
        {menu.map((item) => (
          <li key={item.id} className={item.items.length > 0 ? "pw-nav-item h-full" : "h-full"}>
            <NavLinkItem item={item} />
            {item.items.length > 0 ? <MegaMenu item={item} /> : null}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Header({ shopInfo, menu }: { shopInfo: StorefrontShop; menu: readonly NavItem[] }) {
  const totalQuantity = useCart((state) => state.data.totalQuantity);

  return (
    <header className="border-border bg-surface sticky top-0 z-40 border-b">
      <div
        className="max-w-page px-margin mx-auto grid h-16 w-full grid-cols-[1fr_auto_1fr] items-center lg:h-[4.5rem] lg:grid-cols-[auto_1fr_auto] lg:gap-8"
        data-header-nav-group
      >
        <div className="flex items-center gap-1 lg:gap-0">
          <div className="-ms-2.5 lg:hidden" data-hamburger-wrapper>
            <MobileNavTrigger />
          </div>
          <Link
            to="/search"
            className={`${iconButtonClass} lg:hidden`}
            aria-label="Search"
            aria-controls={SEARCH_DRAWER_ID}
            aria-haspopup="dialog"
            onClick={(event) => openDialogFromLinkClick(event, SEARCH_DRAWER_ID)}
          >
            <img src="/icons/icon-search.svg" alt="" className="size-5" aria-hidden="true" />
          </Link>
          <Link
            to="/"
            aria-label={`${shopInfo.name} home`}
            className="text-on-surface focus-visible:outline-accent hidden rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 lg:inline-flex"
          >
            <Wordmark className="h-[1.375rem] w-auto" title={shopInfo.name} />
          </Link>
        </div>

        <Link
          to="/"
          aria-label={`${shopInfo.name} home`}
          className="text-on-surface focus-visible:outline-accent inline-flex justify-self-center rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 lg:hidden"
        >
          <Wordmark className="h-[1.125rem] w-auto" title={shopInfo.name} />
        </Link>

        <div className="hidden h-full lg:block">
          <DesktopNav menu={menu} />
        </div>

        <div className="flex items-center justify-end gap-0">
          <Link
            to="/search"
            className={`${iconButtonClass} max-lg:hidden`}
            aria-label="Search"
            aria-controls={SEARCH_DRAWER_ID}
            aria-haspopup="dialog"
            data-testid="search-trigger"
            onClick={(event) => openDialogFromLinkClick(event, SEARCH_DRAWER_ID)}
          >
            <img src="/icons/icon-search.svg" alt="" className="size-5" aria-hidden="true" />
          </Link>
          <Link to="/account" className={iconButtonClass} aria-label="Account">
            <img src="/icons/icon-user.svg" alt="" className="size-5" aria-hidden="true" />
          </Link>
          <Link
            to="/cart"
            className={`${iconButtonClass} -me-2.5 cursor-pointer`}
            aria-label={cartCountLabel(totalQuantity)}
            aria-controls={CART_DRAWER_ID}
            aria-haspopup="dialog"
            data-testid="cart-trigger"
            onClick={(event) => openDialogFromLinkClick(event, CART_DRAWER_ID)}
          >
            <span
              className="relative inline-flex size-5 shrink-0 items-center justify-center"
              aria-hidden="true"
            >
              <img src="/icons/icon-cart.svg" alt="" className="size-5" />
              {totalQuantity > 0 ? (
                <span className="bg-interactive text-interactive-text absolute end-0 top-0 flex h-[1.125rem] min-w-[1.125rem] translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-[0.6875rem] font-semibold">
                  {displayCount(totalQuantity)}
                </span>
              ) : null}
            </span>
          </Link>
          <span aria-live="polite" aria-atomic="true" className="sr-only">
            {liveCartCountLabel(totalQuantity)}
          </span>
        </div>
      </div>
      <MobileNav menu={menu} />
    </header>
  );
}
