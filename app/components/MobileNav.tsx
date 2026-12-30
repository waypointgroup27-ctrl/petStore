import { Link } from "react-router";

import { closeMobileNavDrawer, MOBILE_NAV_DRAWER_ID, openDialogFallback } from "~/lib/cart-drawer";
import { lightDismiss } from "~/lib/light-dismiss";
import { isSaleLink, type NavItem } from "~/lib/menu";
import { useTouchScrollLock } from "~/lib/touch-scroll-lock";

import { ArrowIcon, CloseIcon, MenuIcon, PlusIcon, UserIcon } from "./Icons";
import { ListPosition } from "./ListPosition";
import { Wordmark } from "./Logo";

const topLinkClass =
  "text-on-surface flex min-h-14 w-full items-center justify-between font-heading text-xl font-semibold tracking-tight no-underline";

function MobileNavLink({
  item,
  className,
  index,
  total,
}: {
  item: NavItem;
  className: string;
  index: number;
  total: number;
}) {
  if (item.external) {
    return (
      <a
        href={item.to}
        className={className}
        rel="noreferrer"
        onClick={() => closeMobileNavDrawer()}
      >
        {item.title}
        <ListPosition index={index} total={total} />
      </a>
    );
  }
  return (
    <Link to={item.to} className={className} onClick={() => closeMobileNavDrawer()}>
      {item.title}
      <ListPosition index={index} total={total} />
    </Link>
  );
}

export function MobileNav({ menu }: { menu: readonly NavItem[] }) {
  useTouchScrollLock(MOBILE_NAV_DRAWER_ID);
  return (
    <dialog
      id={MOBILE_NAV_DRAWER_ID}
      className="drawer-left bg-surface text-on-surface"
      aria-labelledby="mobile-nav-title"
      data-testid="mobile-nav"
      {...lightDismiss}
    >
      <div className="flex h-full flex-col">
        <div className="border-border flex min-h-16 shrink-0 items-center justify-between border-b px-4">
          <h2 id="mobile-nav-title" className="text-on-surface">
            <span className="sr-only">Menu</span>
            <Wordmark className="w-28" />
          </h2>
          <button
            type="button"
            commandfor={MOBILE_NAV_DRAWER_ID}
            command="close"
            className="button-icon focus-visible:outline-accent -me-3 inline-flex size-icon-target cursor-pointer items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            aria-label="Close menu"
            onClick={() => closeMobileNavDrawer()}
          >
            <CloseIcon />
          </button>
        </div>
        {/* The nav holds the Account link too. NVDA reads a dialog's loose text and links when it
            opens ("Menu, dialog, Account Account"), but not what's inside a landmark. */}
        <nav aria-label="Mobile navigation" className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-2">
            <ul role="list" className="divide-border flex flex-col divide-y">
              {menu.map((item, index) =>
                item.items.length > 0 ? (
                  <li key={item.id}>
                    <details className="pw-disclosure">
                      <summary className={`${topLinkClass} cursor-pointer`}>
                        <span>
                          {item.title}
                          <ListPosition index={index} total={menu.length} />
                        </span>
                        <PlusIcon className="pw-disclosure-icon size-3.5 shrink-0" />
                      </summary>
                      <div>
                        <ul role="list" className="flex flex-col pb-4">
                          <li>
                            <Link
                              to={item.to}
                              className="text-on-surface flex min-h-11 items-center gap-2 text-base font-medium no-underline"
                              onClick={() => closeMobileNavDrawer()}
                            >
                              Shop all {item.title.toLowerCase()} <ArrowIcon />
                              <ListPosition index={0} total={item.items.length + 1} />
                            </Link>
                          </li>
                          {item.items.map((child, childIndex) => (
                            <li key={child.id}>
                              <MobileNavLink
                                item={child}
                                index={childIndex + 1}
                                total={item.items.length + 1}
                                className={`${isSaleLink(child) ? "text-sale font-semibold" : "text-on-surface-secondary hover:text-on-surface"} flex min-h-11 items-center text-base no-underline`}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  </li>
                ) : (
                  <li key={item.id}>
                    <MobileNavLink
                      item={item}
                      className={topLinkClass}
                      index={index}
                      total={menu.length}
                    />
                  </li>
                ),
              )}
            </ul>
          </div>
          <div className="border-border shrink-0 border-t px-4 py-4">
            <Link
              to="/account"
              className="text-on-surface flex min-h-11 items-center gap-3 text-sm font-medium no-underline"
              onClick={() => closeMobileNavDrawer()}
            >
              <UserIcon className="size-5" />
              Account
            </Link>
          </div>
        </nav>
      </div>
    </dialog>
  );
}

export function MobileNavTrigger() {
  return (
    <button
      type="button"
      commandfor={MOBILE_NAV_DRAWER_ID}
      command="show-modal"
      className="button-icon focus-visible:outline-accent inline-flex size-icon-target cursor-pointer items-center justify-center gap-2 rounded font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[color,background-color,border-color,opacity,transform] motion-safe:active:scale-[0.97]"
      aria-label="Menu"
      aria-controls={MOBILE_NAV_DRAWER_ID}
      aria-haspopup="dialog"
      data-testid="nav-trigger"
      onClick={() => openDialogFallback(MOBILE_NAV_DRAWER_ID)}
    >
      <MenuIcon />
    </button>
  );
}
