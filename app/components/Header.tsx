import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Link, NavLink, useLocation } from "react-router";

import { useCart } from "~/lib/cart";
import { CART_DRAWER_ID, SEARCH_DRAWER_ID, openDialogFromLinkClick } from "~/lib/cart-drawer";
import type { NavItem } from "~/lib/menu";
import type { StorefrontShop } from "~/lib/storefront-shop";

import { ArrowIcon } from "./Icons";
import { Wordmark } from "./Logo";
import { MobileNav, MobileNavTrigger } from "./MobileNav";

function displayCount(count: number) {
  return count > 99 ? "99+" : String(count);
}

const iconButtonClass =
  "text-on-surface focus-visible:outline-accent relative inline-flex size-icon-target items-center justify-center rounded hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-opacity";

function NavLinkItem({ item, hasMenu = false }: { item: NavItem; hasMenu?: boolean }) {
  // Items with a sub-menu sit next to their disclosure button, so they get less end padding
  // and the hover underline is inset to match the text.
  const spacing = hasMenu ? "ps-3 pe-2 after:start-3 after:end-2" : "px-3 after:inset-x-3";
  const className = `${spacing} focus-visible:outline-accent relative inline-flex h-full min-w-11 items-center justify-center text-sm font-medium whitespace-nowrap text-on-surface no-underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 after:absolute after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-current motion-safe:after:transition-transform hover:after:scale-x-100 aria-[current=page]:after:scale-x-100`;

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

function MegaMenu({ item, id, labelledBy }: { item: NavItem; id: string; labelledBy: string }) {
  return (
    <div
      id={id}
      role="region"
      aria-labelledby={labelledBy}
      className="pw-mega border-border bg-surface absolute inset-x-0 top-full border-y"
    >
      <div className="max-w-page px-margin mx-auto grid w-full grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-12 py-10">
        <div className="flex flex-col items-start gap-4">
          <p
            className="font-heading text-on-surface text-3xl font-semibold tracking-tight"
            aria-hidden="true"
          >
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
                className="text-on-surface hover:text-on-surface-secondary focus-visible:outline-accent flex min-h-11 items-center text-base no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color]"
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

/**
 * A top-level item with a sub-menu, following the WAI-ARIA disclosure navigation
 * pattern: the link still goes to the category; a separate button with
 * aria-expanded shows the panel. Hover opens it for mouse users. Escape closes it
 * from either input (WCAG 1.4.13) and returns keyboard focus to the button.
 */
function DesktopNavDisclosure({ item }: { item: NavItem }) {
  const [open, setOpen] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const panelId = useId();
  const buttonId = useId();

  // Close after navigating so the panel never lingers over the new page.
  useEffect(() => setOpen(false), [location.pathname, location.search]);

  // Escape also dismisses a hover-opened panel while the pointer stays over it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const button = buttonRef.current;
      const hadFocusInside = itemRef.current?.contains(document.activeElement) ?? false;
      if (!hadFocusInside || !button) {
        setOpen(false);
        return;
      }
      // NVDA with Chrome read "Dogs categories, button, expanded" when the state changed in the
      // same frame that focus arrived. So the button says collapsed for a frame first, and the
      // panel, which holds focus, stays up until focus has moved, so it never drops to <body>.
      button.setAttribute("aria-expanded", "false");
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          button.focus();
          setOpen(false);
        }),
      );
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const onBlur = (event: FocusEvent<HTMLLIElement>) => {
    if (!itemRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && !open) {
      event.preventDefault();
      setOpen(true);
    }
  };

  return (
    <li
      ref={itemRef}
      className="pw-nav-item flex h-full items-stretch"
      data-open={open ? "" : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onBlur={onBlur}
    >
      <NavLinkItem item={item} hasMenu />
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${item.title} categories`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onKeyDown}
        className="text-on-surface focus-visible:outline-accent me-1 inline-flex size-12 cursor-pointer items-center justify-center self-center rounded-[2px] hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0"
      >
        <img
          src="/icons/icon-chevron-down.svg"
          alt=""
          aria-hidden="true"
          className={`size-3.5 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <MegaMenu item={item} id={panelId} labelledBy={buttonId} />
    </li>
  );
}

function DesktopNav({ menu }: { menu: readonly NavItem[] }) {
  if (menu.length === 0) return null;

  return (
    <nav
      aria-label="Main navigation"
      className="hidden h-full justify-center xl:flex"
      data-desktop-nav
    >
      <ul role="list" className="flex h-full items-stretch">
        {menu.map((item) =>
          item.items.length > 0 ? (
            <DesktopNavDisclosure key={item.id} item={item} />
          ) : (
            <li key={item.id} className="h-full">
              <NavLinkItem item={item} />
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

export function Header({ shopInfo, menu }: { shopInfo: StorefrontShop; menu: readonly NavItem[] }) {
  const totalQuantity = useCart((state) => state.data.totalQuantity);

  return (
    <header className="border-border bg-surface sticky top-0 z-40 border-b">
      <div
        className="max-w-page px-margin mx-auto grid min-h-16 w-full grid-cols-[1fr_minmax(0,auto)_1fr] items-center xl:min-h-[4.5rem] xl:grid-cols-[auto_1fr_auto] xl:gap-8"
        data-header-nav-group
      >
        <div className="flex items-center">
          <div className="-ms-3 xl:hidden" data-hamburger-wrapper>
            <MobileNavTrigger />
          </div>
          <Link
            to="/search"
            className={`${iconButtonClass} xl:hidden`}
            aria-label="Search"
            aria-controls={SEARCH_DRAWER_ID}
            aria-haspopup="dialog"
            onClick={(event) => openDialogFromLinkClick(event, SEARCH_DRAWER_ID)}
          >
            <img
              src="/icons/icon-search.svg"
              alt=""
              className="size-icon-glyph"
              aria-hidden="true"
            />
          </Link>
          <Link
            to="/"
            aria-label={`${shopInfo.name} home`}
            className="text-on-surface focus-visible:outline-accent hidden min-h-12 items-center rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 xl:inline-flex"
          >
            {/* Sized by width, so every logo font takes the same room next to the menu. */}
            <Wordmark className="h-auto w-40 2xl:w-44" decorative />
          </Link>
        </div>

        <Link
          to="/"
          aria-label={`${shopInfo.name} home`}
          className="text-on-surface focus-visible:outline-accent inline-flex min-h-12 max-w-full min-w-0 items-center justify-self-center rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 xl:hidden"
        >
          <Wordmark className="h-4 w-auto max-w-full" decorative />
        </Link>

        <div className="hidden h-full xl:block">
          <DesktopNav menu={menu} />
        </div>

        <div className="flex items-center justify-end gap-0">
          <Link
            to="/search"
            className={`${iconButtonClass} max-xl:hidden`}
            aria-label="Search"
            aria-controls={SEARCH_DRAWER_ID}
            aria-haspopup="dialog"
            data-testid="search-trigger"
            onClick={(event) => openDialogFromLinkClick(event, SEARCH_DRAWER_ID)}
          >
            <img
              src="/icons/icon-search.svg"
              alt=""
              className="size-icon-glyph"
              aria-hidden="true"
            />
          </Link>
          <Link to="/account" className={iconButtonClass} aria-label="Account">
            <img src="/icons/icon-user.svg" alt="" className="size-icon-glyph" aria-hidden="true" />
          </Link>
          {/* No aria-label: the name is the visible count plus hidden words ("2 items in
              cart"), so it starts with the text people see (WCAG 2.5.3). */}
          <Link
            to="/cart"
            className={`${iconButtonClass} -me-3 cursor-pointer`}
            aria-controls={CART_DRAWER_ID}
            aria-haspopup="dialog"
            data-testid="cart-trigger"
            onClick={(event) => openDialogFromLinkClick(event, CART_DRAWER_ID)}
          >
            <span className="size-icon-glyph relative inline-flex shrink-0 items-center justify-center">
              <img
                src="/icons/icon-cart.svg"
                alt=""
                className="size-icon-glyph"
                aria-hidden="true"
              />
              {totalQuantity > 0 ? (
                <span className="bg-interactive text-interactive-text absolute end-0 top-0 flex h-[1.125rem] min-w-[1.125rem] translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-[0.6875rem] font-semibold">
                  {displayCount(totalQuantity)}
                </span>
              ) : null}
            </span>
            <span className="sr-only">
              {totalQuantity === 0
                ? "Cart, empty"
                : ` ${totalQuantity === 1 ? "item" : "items"} in cart`}
            </span>
          </Link>
        </div>
      </div>
      <MobileNav menu={menu} />
    </header>
  );
}
