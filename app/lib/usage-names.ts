// What each part of this shop is called when its use is counted (docs/usage.md). The names stay the
// same when the words on the page change, so a control's history isn't broken by an edit.
//
// `npm run usage` fails when something a shopper can use isn't covered here. A link needs a line only
// when where it goes doesn't say what it is.
import type { NameTable } from "~/lib/usage/names";

export const USAGE_NAMES: NameTable = {
  areas: [
    ["header", "header:has([data-testid='cart-trigger'])"],
    ["menu", "#mobile-nav-drawer"],
    ["announcement", "[role='region'][aria-label='Announcement']"],
    ["search", "[data-testid='search-drawer'], main form[role='search']"],
    ["bag", "[data-testid='cart-drawer'], main:has(#cart-page-title)"],
    ["quick-add", "#quick-add-sheet"],
    ["footer", "body footer"],
    ["email", "[aria-labelledby='newsletter-heading']"],
    // Home
    ["hero", "[aria-labelledby='hero-heading']"],
    ["pets", "[aria-labelledby='pets-heading']"],
    ["explore", "[aria-labelledby='explore-heading']"],
    ["statement", "[aria-labelledby='statement-heading']"],
    ["trending", "[aria-labelledby='trending-heading']"],
    ["why-us", "[aria-label='Why shop with us']"],
    // Product
    ["gallery", "[data-testid='product-gallery']"],
    ["product", "[data-product-form]"],
    ["details", "main details:not([data-facets] details)"],
    ["related", "[aria-labelledby='related-products-heading']"],
    ["recently-viewed", "[aria-labelledby='recently-viewed-heading']"],
    // Collection and search
    ["categories", "main nav[aria-label$=' categories']"],
    ["filters", "[data-facets], #collection-filter-drawer, [aria-label='Active filters']"],
    ["products", "[aria-labelledby='products-heading'], [data-testid='product-grid']"],
    ["help", "[aria-label='About our products']"],
    // Policies and pages
    ["contents", "[aria-labelledby='doc-contents-heading']"],
  ],
  controls: [
    ["header.menu", "[data-testid='nav-trigger']"],
    ["header.search", "[data-testid='search-trigger'], header a[href='/search']"],
    ["header.bag", "[data-testid='cart-trigger']"],
    ["header.categories", "header button[aria-label$=' categories']"],
    ["close", "button[aria-label^='Close'], [data-sheet-close]"],
    ["sheet-size", "button[aria-label^='Make panel']"],
    ["filters.toggle", "[data-facets] summary"],
    ["toggle", "summary"],
    // Bag
    ["bag.checkout", "a[href*='/checkout'], a[href*='/cart/c/']"],
    ["fewer", "button[aria-label^='Decrease quantity']"],
    ["more", "button[aria-label^='Increase quantity']"],
    ["quantity", "#quantity, input[aria-label^='Quantity']"],
    ["set-quantity", "button[value='set']"],
    ["remove", "[data-testid='cart-line'] button[aria-label^='Remove']"],
    // Product
    ["product.add-to-bag", "#product-add-to-cart"],
    ["gallery.photo", "[data-testid='product-gallery'] button"],
    ["option", "[data-product-form] [data-arrow-group] :is(a, button)"],
    ["quick-add-open", "[data-testid='product-card'] a[aria-label^='Choose options']"],
    ["quick-add-now", "[data-testid='product-card'] form button"],
    ["quick-add.option", "input[name^='quick-add-']"],
    ["quick-add.add", "#quick-add-sheet form button"],
    ["photos", "button[aria-label='Previous photo'], button[aria-label='Next photo']"],
    ["arrows", "button[aria-label='Previous products'], button[aria-label='Next products']"],
    // Collection and search
    ["filters.open", "[data-filter-button]"],
    ["filters.sort", "#sort-by"],
    ["filters.price", "[data-facets] input:is([type='number'], [type='range'])"],
    ["filters.option", "[data-testid='facet-option'] input"],
    ["filters.show", "#collection-filter-drawer button[command='close']:not([aria-label])"],
    ["filters.remove", "[aria-label='Active filters'] a"],
    ["products.load-more", "main a[href*='after=']"],
    ["field", "#search-q, #not-found-search, [data-testid='search-drawer'] input"],
    ["clear", "[aria-label='Clear search']"],
    ["submit", "form[role='search'] button"],
    // Email sign-up
    ["email.submit", "[aria-labelledby='newsletter-heading'] form button"],
    ["email.field", "[aria-labelledby='newsletter-heading'] input[type='email']"],
    ["email.trap", "[aria-labelledby='newsletter-heading'] input"],
  ],
  everywhere: ["header", "menu", "announcement", "search", "bag", "quick-add", "footer", "email"],
  pages: ["/pages/accessibility"],
  repeatable: [
    "bag.fewer",
    "bag.more",
    "product.fewer",
    "product.more",
    "gallery.photo",
    "quick-add.photos",
    "trending.arrows",
    "related.arrows",
  ],
};
