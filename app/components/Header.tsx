import { useEffect, useId, useRef, useState, type FocusEvent } from "react";
import { flushSync } from "react-dom";
import { Link, NavLink, useLocation } from "react-router";

import { useCart } from "~/lib/cart";
import { CART_DRAWER_ID, SEARCH_DRAWER_ID, openDialogFromLinkClick } from "~/lib/cart-drawer";
import type { NavItem } from "~/lib/menu";
import type { StorefrontShop } from "~/lib/storefront-shop";

import { ArrowIcon } from "./Icons";
import { ListPosition } from "./ListPosition";
import { Wordmark } from "./Logo";
import { MobileNav, MobileNavTrigger } from "./MobileNav";

function displayCount(count: number) {
  return count > 99 ? "99+" : String(count);
}

const iconButtonClass =
  "text-on-surface focus-visible:outline-accent relative inline-flex size-icon-target items-center justify-center rounded hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-opacity";

type Position = { index: number; total: number };

function NavLinkItem({
  item,
  position,
  hasMenu = false,
}: {
  item: NavItem;
  position: Position;
  hasMenu?: boolean;
}) {
  // Items with a sub-menu sit next to their disclosure button, so they get less end padding
  // and the hover underline is inset to match the text.
  const spacing = hasMenu ? "ps-3 pe-2 after:start-3 after:end-2" : "px-3 after:inset-x-3";
  const className = `${spacing} focus-visible:outline-accent relative inline-flex h-full min-w-11 items-center justify-center text-sm font-medium whitespace-nowrap text-on-surface no-underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 after:absolute after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-current motion-safe:after:transition-transform hover:after:scale-x-100 aria-[current=page]:after:scale-x-100`;

  if (item.external) {
    return (
      <a href={item.to} className={className} rel="noreferrer">
        {item.title}
        <ListPosition {...position} />
      </a>
    );
  }

  return (
    <NavLink to={item.to} className={className} prefetch="intent">
      {item.title}
      <ListPosition {...position} />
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
          {item.items.map((child, index) => (
            <li key={child.id}>
              <Link
                to={child.to}
                prefetch="intent"
                className="text-on-surface hover:text-on-surface-secondary focus-visible:outline-accent flex min-h-11 items-center text-base no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color]"
              >
                {child.title}
                {/* Counted within the list alone, so it matches the list size screen readers announce.
                    "Shop all" sits outside the list, on its own. */}
                <ListPosition index={index} total={item.items.length} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Fired on `document` when a panel opens, with its id, so any other open panel closes. */
const MEGA_OPEN_EVENT = "pw-mega-open";

type Direction = { dx: number; dy: number };

const ARROW_DIRECTIONS: Partial<Record<string, Direction>> = {
  ArrowDown: { dx: 0, dy: 1 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowLeft: { dx: -1, dy: 0 },
};

/**
 * The closest link from `from` in an arrow's direction, by where the links are drawn, so
 * ArrowDown goes down a column of the panel's grid rather than following source order (which
 * runs across the rows). Null when nothing lies that way.
 */
function nearestLink(from: HTMLElement, links: readonly HTMLElement[], { dx, dy }: Direction) {
  const a = from.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const link of links) {
    if (link === from) continue;
    const b = link.getBoundingClientRect();
    const ahead =
      (dy > 0 && b.top >= a.bottom - 1) ||
      (dy < 0 && b.bottom <= a.top + 1) ||
      (dx > 0 && b.left >= a.right - 1) ||
      (dx < 0 && b.right <= a.left + 1);
    // Up and Down only move within a column, never diagonally to another one.
    const sameColumn = b.left < a.right && b.right > a.left;
    if (!ahead || (dy && !sameColumn)) continue;
    const along = dy ? Math.abs(b.top - a.top) : Math.abs(b.left - a.left);
    const across = dy ? Math.abs(b.left - a.left) : Math.abs(b.top - a.top);
    // Staying in line counts for more than distance, so Right picks the link level with this one.
    const score = along + across * 3;
    if (score < bestScore) {
      best = link;
      bestScore = score;
    }
  }
  return best;
}

/**
 * A top-level item with a sub-menu, following the WAI-ARIA disclosure navigation
 * pattern: the link still goes to the category; a separate button with
 * aria-expanded shows the panel. Hover or focus anywhere in the item opens it, so
 * tabbing onto "Dogs" shows what's under it. Escape closes it from either input
 * (WCAG 1.4.13), returns keyboard focus to the button, and keeps it shut until
 * focus leaves the item. The arrow keys move through the panel's links.
 */
function DesktopNavDisclosure({ item, position }: { item: NavItem; position: Position }) {
  const [open, setOpen] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Set when Escape or the button closes the panel, so focus staying in the item doesn't
  // reopen it straight away. Cleared when focus leaves the item.
  const dismissedRef = useRef(false);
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
      const focusInItem = itemRef.current?.contains(document.activeElement) ?? false;
      if (focusInItem) dismissedRef.current = true;
      const panel = button && document.getElementById(panelId);
      // From the link or the button, close where focus is; from the panel, focus goes back to
      // the button below.
      if (!button || !panel?.contains(document.activeElement)) {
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
  }, [open, panelId]);

  // One panel at a time: hovering Cats while focus holds Dogs open closes Dogs, and focus in
  // Dogs' panel moves to its button so it isn't left on a hidden link.
  useEffect(() => {
    if (!open) return;
    document.dispatchEvent(new CustomEvent(MEGA_OPEN_EVENT, { detail: panelId }));
    const onOtherOpen = (event: Event) => {
      if (!(event instanceof CustomEvent) || event.detail === panelId) return;
      const panel = document.getElementById(panelId);
      if (panel?.contains(document.activeElement)) buttonRef.current?.focus();
      if (itemRef.current?.contains(document.activeElement)) dismissedRef.current = true;
      setOpen(false);
    };
    document.addEventListener(MEGA_OPEN_EVENT, onOtherOpen);
    return () => document.removeEventListener(MEGA_OPEN_EVENT, onOtherOpen);
  }, [open, panelId]);

  const onFocus = () => {
    if (!dismissedRef.current) setOpen(true);
  };

  // A pointer leaving doesn't close a panel keyboard focus is still in (WCAG 1.4.13: it stays
  // until the pointer *and* focus have left). Only keyboard focus counts: clicking the link or
  // the chevron focuses it too, and that focus stays after the click, which would otherwise
  // keep the panel open over the page once the mouse has gone.
  const onMouseLeave = () => {
    if (!itemRef.current?.querySelector(":focus-visible")) setOpen(false);
  };

  // Hovering another item while keyboard focus is in an open panel leaves that panel alone, so
  // a drifting mouse never pulls focus away from where the keyboard user is.
  const onMouseEnter = () => {
    const active = document.activeElement;
    const holder = active?.closest(".pw-nav-item[data-open]");
    if (holder && holder !== itemRef.current && active?.matches(":focus-visible")) return;
    setOpen(true);
  };

  const onBlur = (event: FocusEvent<HTMLLIElement>) => {
    if (itemRef.current?.contains(event.relatedTarget as Node | null)) return;
    dismissedRef.current = false;
    setOpen(false);
  };

  const onToggle = () => {
    dismissedRef.current = open;
    setOpen(!open);
  };

  // ArrowDown from the link or the button enters the panel. Inside it the arrows follow the
  // layout (the links sit in columns), ArrowUp from the top row goes back to the button, and
  // Home and End jump to the first and last link.
  useEffect(() => {
    const element = itemRef.current;
    if (!element) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const links = [...element.querySelectorAll<HTMLAnchorElement>(".pw-mega a")];
      if (links.length === 0) return;
      const index = links.findIndex((link) => link === document.activeElement);
      const direction = ARROW_DIRECTIONS[event.key];
      let target: HTMLElement | null | undefined;
      if (index < 0) {
        if (event.key === "ArrowDown") target = links[0];
      } else if (direction) {
        target = nearestLink(links[index], links, direction);
        if (!target && event.key === "ArrowUp") target = buttonRef.current;
        // "Shop all dogs" sits alone in its column, so Down from it moves on to the categories.
        if (!target && event.key === "ArrowDown" && index === 0) target = links[1];
      } else if (event.key === "Home") {
        target = links[0];
      } else if (event.key === "End") {
        target = links[links.length - 1];
      }
      if (!target) return;
      event.preventDefault();
      if (!element.hasAttribute("data-open")) {
        dismissedRef.current = false;
        // The panel's links can't take focus until it's visible.
        flushSync(() => setOpen(true));
      }
      target.focus();
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <li
      ref={itemRef}
      className="pw-nav-item flex h-full items-stretch"
      data-open={open ? "" : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <NavLinkItem item={item} position={position} hasMenu />
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${item.title} categories`}
        onClick={onToggle}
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

/**
 * ArrowLeft and ArrowRight move between the top-level links ("Shop All", "Dogs", "Cats"),
 * as in the WAI-ARIA disclosure navigation example. Inside an open panel they do nothing,
 * so they never pull focus out of it by surprise.
 */
function moveBetweenTopLevelItems(list: HTMLUListElement, event: globalThis.KeyboardEvent) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active.closest(".pw-mega")) return;
  const items = [...list.children];
  const index = items.findIndex((item) => item.contains(active));
  if (index < 0) return;
  const step = event.key === "ArrowRight" ? 1 : -1;
  const link =
    items[(index + step + items.length) % items.length]?.querySelector<HTMLElement>(":scope > a");
  if (!link) return;
  event.preventDefault();
  link.focus();
}

function DesktopNav({ menu }: { menu: readonly NavItem[] }) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => moveBetweenTopLevelItems(list, event);
    list.addEventListener("keydown", onKeyDown);
    return () => list.removeEventListener("keydown", onKeyDown);
  }, [menu.length]);

  if (menu.length === 0) return null;

  return (
    <nav
      aria-label="Main navigation"
      className="hidden h-full justify-center xl:flex"
      data-desktop-nav
    >
      <ul role="list" className="flex h-full items-stretch" ref={listRef}>
        {menu.map((item, index) => {
          const position = { index, total: menu.length };
          return item.items.length > 0 ? (
            <DesktopNavDisclosure key={item.id} item={item} position={position} />
          ) : (
            <li key={item.id} className="h-full">
              <NavLinkItem item={item} position={position} />
            </li>
          );
        })}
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
            className="text-on-surface focus-visible:outline-accent -mx-2 hidden min-h-12 items-center rounded-sm px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 xl:inline-flex"
          >
            {/* Sized by width, so every logo font takes the same room next to the menu. */}
            <Wordmark className="h-auto w-40 2xl:w-44" decorative />
          </Link>
        </div>

        <Link
          to="/"
          aria-label={`${shopInfo.name} home`}
          className="text-on-surface focus-visible:outline-accent inline-flex min-h-12 max-w-full min-w-0 items-center justify-self-center rounded-sm px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 xl:hidden"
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
                <span className="bg-interactive text-interactive-text absolute end-0 top-0 flex h-5 min-w-5 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-xs leading-none font-semibold">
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
