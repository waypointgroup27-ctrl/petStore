// Navigation menus from the Storefront API, normalised for the layout.
//
// Menus are managed in Shopify admin (Content › Menus). The handles below are
// the PAWVEN menus; renaming a menu handle in admin means updating it here.

export const MAIN_MENU_HANDLE = "pawven-main-menu";
export const FOOTER_SHOP_MENU_HANDLE = "pawven-footer-shop";
export const FOOTER_HELP_MENU_HANDLE = "pawven-footer-help";

export type NavItem = {
  id: string;
  title: string;
  /** Root-relative path for links on this storefront, or an absolute URL for external links. */
  to: string;
  external: boolean;
  items: NavItem[];
};

type RawMenuItem = {
  id: string;
  title: string;
  url?: string | null;
  items?: readonly RawMenuItem[] | null;
};

/**
 * Converts a Storefront API menu URL to a link target. Menu URLs are absolute and
 * point at the shop's own domain (myshopify.com or the primary domain); those become
 * root-relative paths so they route inside Hydrogen. Anything else stays external.
 */
export function toLinkTarget(
  url: string | null | undefined,
  shopHosts: readonly string[],
): { to: string; external: boolean } {
  if (!url) return { to: "/", external: false };
  if (url.startsWith("/")) return { to: url, external: false };

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const internal = host.endsWith(".myshopify.com") || shopHosts.includes(host);
    if (internal)
      return { to: `${parsed.pathname}${parsed.search}${parsed.hash}`, external: false };
    return { to: url, external: true };
  } catch {
    return { to: "/", external: false };
  }
}

export function normalizeMenu(
  items: readonly RawMenuItem[] | null | undefined,
  shopHosts: readonly string[],
): NavItem[] {
  return (items ?? []).map((item) => ({
    id: item.id,
    title: item.title,
    ...toLinkTarget(item.url, shopHosts),
    items: normalizeMenu(item.items, shopHosts),
  }));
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
