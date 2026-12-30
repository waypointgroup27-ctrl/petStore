// Navigation menus from the Storefront API, normalised for the layout.
//
// Menus are managed in Shopify admin (Content › Menus). The handles below are the storefront
// menus (they keep the legacy `pawven-` prefix); renaming one in admin means updating it here.

export const MAIN_MENU_HANDLE = "pawven-main-menu";
export const FOOTER_SHOP_MENU_HANDLE = "pawven-footer-shop";
export const FOOTER_HELP_MENU_HANDLE = "pawven-footer-help";

export type NavItem = {
  id: string;
  title: string;
  /** Root-relative path for links on this storefront, or an absolute URL for external links. */
  to: string;
  external: boolean;
  /** Set when the link goes to a collection with no products: see `withoutEmptyCollections`. */
  empty?: true;
  items: NavItem[];
};

type RawMenuItem = {
  id: string;
  title: string;
  url?: string | null;
  /** What the link points at. Only a collection has `products`, and only the first is asked for. */
  resource?: { __typename?: string; products?: { nodes: readonly unknown[] } } | null;
  items?: readonly RawMenuItem[] | null;
};

const HOME = { to: "/", external: false };

/** A placeholder origin for resolving root-relative paths. It's never shown or fetched. */
const PATH_BASE = "https://storefront.invalid";

/** Schemes an external menu link may use. `javascript:`, `data:` and the rest go home. */
const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * Converts a Storefront API menu URL to a link target. Menu URLs are absolute and
 * point at the shop's own domain (myshopify.com or the primary domain); those become
 * root-relative paths so they route inside Hydrogen. Other http(s), mailto and tel
 * links stay external. Anything else, or anything that can't be parsed, goes home.
 *
 * Paths are parsed, not prefix-checked: browsers read `//host`, `/\host` and
 * `/<tab>/host` as another site, so those must never come back as internal paths.
 */
export function toLinkTarget(
  url: string | null | undefined,
  shopHosts: readonly string[],
): { to: string; external: boolean } {
  if (!url) return HOME;

  let parsed: URL;
  try {
    parsed = url.startsWith("/") ? new URL(url, PATH_BASE) : new URL(url);
  } catch {
    return HOME;
  }

  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const isWeb = parsed.protocol === "http:" || parsed.protocol === "https:";
  const host = parsed.hostname.toLowerCase();
  const internal =
    parsed.origin === PATH_BASE ||
    (isWeb && (host.endsWith(".myshopify.com") || shopHosts.includes(host)));

  // A path starting `//` is another site to the browser, so it can't be an internal link.
  if (internal) return path.startsWith("//") ? HOME : { to: path, external: false };
  if (!LINK_PROTOCOLS.has(parsed.protocol)) return HOME;
  // A protocol-relative input (`//host/x`) is made absolute; absolute inputs are kept as given.
  return { to: url.startsWith("/") ? parsed.href : url, external: true };
}

export function normalizeMenu(
  items: readonly RawMenuItem[] | null | undefined,
  shopHosts: readonly string[],
): NavItem[] {
  return (items ?? []).map((item) => ({
    id: item.id,
    title: item.title,
    ...toLinkTarget(item.url, shopHosts),
    ...(item.resource?.products?.nodes.length === 0 ? { empty: true } : {}),
    items: normalizeMenu(item.items, shopHosts),
  }));
}

/**
 * The menu as shoppers see it, without links to collections that have nothing in them yet. An
 * empty collection stays while it still has a sub-menu to show. The full menu stays available for
 * working out where a page sits (`findMenuBranch`), so an empty collection keeps its breadcrumb.
 */
export function withoutEmptyCollections(menu: readonly NavItem[]): NavItem[] {
  return menu
    .map((item) => ({ ...item, items: withoutEmptyCollections(item.items) }))
    .filter((item) => !item.empty || item.items.length > 0);
}

/** Whether a link goes to a sale collection (`dog-sale`, `cat-sale`), which the menus show in red. */
export function isSaleLink(item: Pick<NavItem, "to">): boolean {
  return /^\/collections\/(?:[\w-]+-)?sale$/.test(item.to);
}

/** The collection behind "New Arrivals", newest first (tag: `new-trending`). */
export const NEW_ARRIVALS_HANDLE = "new-trending";
export const NEW_ARRIVALS_PATH = `/collections/${NEW_ARRIVALS_HANDLE}`;

const ABOUT_PATH = "/pages/about";

/**
 * Adds "New Arrivals" to the main menu, just before About (last when About isn't there). Left
 * alone when the menu is empty, or when admin already has a top-level link to the collection, so
 * adding it there takes over from this one. `hasProducts` is whether the collection has any: like
 * the links from admin, this one is marked `empty` without.
 */
export function withNewArrivals(menu: readonly NavItem[], hasProducts: boolean): NavItem[] {
  if (menu.length === 0 || menu.some((item) => item.to === NEW_ARRIVALS_PATH)) return [...menu];
  const newArrivals: NavItem = {
    id: "new-arrivals",
    title: "New Arrivals",
    to: NEW_ARRIVALS_PATH,
    external: false,
    ...(hasProducts ? {} : { empty: true }),
    items: [],
  };
  const about = menu.findIndex((item) => item.to === ABOUT_PATH);
  const at = about < 0 ? menu.length : about;
  return [...menu.slice(0, at), newArrivals, ...menu.slice(at)];
}

/**
 * The main menu's collections, without Shop All or any that's empty: the shortcuts the search
 * panel offers.
 */
export function menuShortcuts(menu: readonly NavItem[]): NavItem[] {
  return menu.filter(
    (item) =>
      !item.external &&
      !item.empty &&
      item.to.startsWith("/collections/") &&
      item.to !== "/collections/all",
  );
}

/**
 * Finds where a path sits in the main menu: the top-level item that owns it (itself
 * or as a child), and whether the path is that top-level item. Used for collection
 * breadcrumbs and sub-category links.
 */
export function findMenuBranch(
  menu: readonly NavItem[],
  path: string,
): { parent: NavItem; isParent: boolean } | null {
  for (const item of menu) {
    if (item.to === path) return { parent: item, isParent: true };
    if (item.items.some((child) => child.to === path)) return { parent: item, isParent: false };
  }
  return null;
}
