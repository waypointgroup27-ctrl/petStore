// Gives every link, button and field on a page a steady name, such as `footer.policies/refund-policy`
// or `bag.checkout`, so its use can be counted. In order:
//
//   1. `data-track="name"` on the control itself. New shops write this in the component.
//   2. The shop's own table (app/lib/usage-names.ts), which matches selectors the page already has.
//   3. For a link, where it goes: `/collections/dog-beds` is `collections/dog-beds`.
//   4. Otherwise `unnamed-button`, which `npm run usage` reports as a fault.
//
// The part before the dot is the area the control sits in (`data-track-area`, or the shop's table).
// Names never come from the words on the page: those are edited in Shopify, and would split one
// control's history in two.

export type NameTable = {
  /** Parts of the page: [name, selector]. The closest one around a control wins. */
  areas: readonly (readonly [name: string, selector: string])[];
  /** Controls with no address of their own: [name, selector]. The first match wins. */
  controls: readonly (readonly [name: string, selector: string])[];
  /** Areas that are the same on every page. They are counted once for the shop, not page by page. */
  everywhere: readonly string[];
  /** Pages with a fixed address, besides the patterns every shop shares. */
  pages: readonly string[];
  /** Controls people press quickly on purpose, such as a quantity button: never an angry click. */
  repeatable: readonly string[];
};

/** Everything a shopper can press, follow, choose or type in. */
export const CONTROL_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [data-track]';

const PATTERNS: readonly (readonly [pattern: RegExp, page: string])[] = [
  [/^\/products\/[^/]+$/, "/products/:handle"],
  [/^\/collections\/[^/]+\/products\/[^/]+$/, "/products/:handle"],
  [/^\/collections\/[^/]+$/, "/collections/:handle"],
  [/^\/policies\/[^/]+$/, "/policies/:handle"],
  [/^\/account(\/.*)?$/, "/account"],
];
const SHARED_PAGES = ["/", "/collections", "/cart", "/search", "/usage-statistics"];

/** Shopify draws its cookie message the same way in every shop. */
const COOKIE_AREA = ["cookies", "#shopify-pc__banner, #shopify-pc__prefs"] as const;
/** Controls every shop has. */
const SHARED_CONTROLS: NameTable["controls"] = [
  ["header.skip-link", "a[href='#main-content']"],
  ["cookies.accept", "#shopify-pc__banner__btn-accept"],
  ["cookies.decline", "#shopify-pc__banner__btn-decline"],
  ["cookies.manage", "#shopify-pc__banner__btn-manage-prefs"],
  ["cookies.preference", "#shopify-pc__prefs button, #shopify-pc__prefs input"],
  ["cookies.other", "#shopify-pc__banner button, #shopify-pc__banner a"],
];

/** The areas to look for on a page: the shop's own, and the cookie message. */
export const areasIn = (table: Pick<NameTable, "areas">): NameTable["areas"] => [
  COOKIE_AREA,
  ...table.areas,
];

/** The pattern of the page at `pathname`, so that 200 products count as one kind of page. */
export function pagePattern(pathname: string, table: Pick<NameTable, "pages">): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (SHARED_PAGES.includes(path) || table.pages.includes(path)) return path;
  for (const [pattern, page] of PATTERNS) if (pattern.test(path)) return page;
  return /^\/pages\/[^/]+$/.test(path) ? "/pages/:handle" : "/other";
}

/** The product handle in a product page's path, or null. */
export function productHandle(pathname: string): string | null {
  return /^(?:\/collections\/[^/]+)?\/products\/([a-z0-9-]+)\/?$/.exec(pathname)?.[1] ?? null;
}

/** A link's name from where it goes. Products share one name: their own totals are kept apart. */
export function linkName(href: string, origin: string): string {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return "link";
  }
  if (url.protocol === "mailto:") return "email-address";
  if (url.protocol === "tel:") return "phone-number";
  if (url.origin !== origin) return slug(url.hostname.replace(/^www\./, ""));
  const path = url.pathname.replace(/^\/+|\/+$/g, "");
  if (/(^|\/)products\/[^/]+$/.test(path)) return "product";
  if (path === "") return url.hash ? slug(url.hash) : "home";
  return slug(path);
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9/._#-]+/g, "-")
      .slice(0, 60) || "link"
  );
}

/** The closest area around `element`, or `page`. */
export function areaOf(element: Element, table: Pick<NameTable, "areas">): string {
  let area = "page";
  let closest: Element | null = null;
  const consider = (name: string, holder: Element | null) => {
    if (!holder || (closest && !closest.contains(holder))) return;
    if (holder === closest) return;
    closest = holder;
    area = name;
  };
  const marked = element.closest<HTMLElement>("[data-track-area]");
  if (marked?.dataset.trackArea) consider(marked.dataset.trackArea, marked);
  for (const [name, selector] of areasIn(table)) consider(name, element.closest(selector));
  return area;
}

/** The control's full name: its area, a dot, and what it is. */
export function nameOf(control: Element, table: NameTable, origin: string): string {
  const own = control instanceof HTMLElement ? control.dataset.track : undefined;
  const isIt = ([, selector]: readonly [string, string]) => control.matches(selector);
  const listed = own ?? (SHARED_CONTROLS.find(isIt) ?? table.controls.find(isIt))?.[0];
  // A listed name with a dot is complete: the same control can sit in more than one place.
  if (listed?.includes(".")) return listed;
  const area = areaOf(control, table);
  if (listed) return `${area}.${listed}`;
  const href = control.getAttribute("href");
  if (control.tagName === "A" && href) return `${area}.${linkName(href, origin)}`;
  return `${area}.unnamed-${control.tagName.toLowerCase()}`;
}

/** The name a section of the page is counted under when it comes into view. */
export const sectionName = (area: string): string => `${area}.section`;

/** The page a name is counted under: `*` for the parts every page has. */
export function countedPage(
  name: string,
  page: string,
  table: Pick<NameTable, "everywhere">,
): string {
  const area = name.split(".")[0] ?? "";
  return area === COOKIE_AREA[0] || table.everywhere.includes(area) ? "*" : page;
}
