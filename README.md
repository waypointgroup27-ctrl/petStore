# PetStore (Skye & Yogi)

The Skye & Yogi storefront: a modern pet lifestyle shop for dogs, cats and the homes they share.

The shop was called PAWVEN until December 2026. `pawven` survives only as an internal prefix: Shopify menu
handles, metaobject types, the `pawven` metafield namespace and `pawven:` storage keys.
Renaming those would break the links to store data and reset shoppers' saved state, so leave them.
Hydrogen 2026-10 + React Router 7, deployed to Shopify Oxygen.
Shopify store: isav7f-d5.myshopify.com · Oxygen storefront ID 1000186713.

**Before changing anything, read [ENGINEERING.md](ENGINEERING.md)**: the workflow, code standard and checks every change must pass.

## Quick start

Needs Node.js 22.18 or later in the 22 line, or 24.

```bash
npm install
npm run dev          # http://localhost:5173 (the real shop needs a .env: see "Running it locally")
npm run check        # everything CI runs: formatting, lint, route types, tsc, tests, build, GraphQL validation
npm run format       # format every file with Prettier
npm run a11y         # automated accessibility check (needs `npm run dev` running)
npm run flows        # filter, Load more and checkout hand-off in a browser (needs `npm run dev` running)
```

> On Windows, `npm run typecheck`'s final GraphQL step (`hydrogen gql check`) fails with "fetch failed": gql.tada treats the `C:\` schema path as a URL. It runs fine on Linux/macOS and in CI.

## Where content lives (Shopify admin)

| What | Where |
| --- | --- |
| Homepage hero, "shop by pet" tiles, "shop by need" tiles, brand statement | Content › Metaobjects › **PAWVEN homepage** (entry `home`); "shop by need" tiles are **PAWVEN collection tile** entries; "Shop by pet" is two big dog and cat tiles with the label and collection of the hero's panel 1 and panel 2. Their photos are stand-ins in the code for now (`app/lib/placeholder-photos.ts`); the panels' own photos show on the About page. The *Edit* fields are no longer read. The band of three claims under the hero is in code (`app/components/TrustBar.tsx`) |
| Header mega menu | Content › Menus › `pawven-main-menu` (nested items become dropdown columns and collection sub-category pills). A link to a collection with no products is hidden, and comes back within an hour of the first one being added. "New Arrivals" is added in code just before About (`withNewArrivals` in `app/lib/menu.ts`) and links to the `new-trending` collection (hidden like the others while that has no products); a top-level link to that collection in the admin menu replaces it |
| Dogs and Cats "What does your dog need?" page | The page is the product list itself, with Filter and Sort. The line under the heading is the collection's description; the photo beside it (from 48rem) is the collection's image. The category buttons are the collections listed under Dogs or Cats in `pawven-main-menu`, in menu order, with their product counts; collections with no products are hidden. Each button's photo is the collection's image, else its first product's. Sub-collection pages (e.g. Dog beds) use the same layout without photos. "Before you buy" under the products lists `pawven-footer-help` |
| Search panel photo tiles (before typing) | The collections in `pawven-main-menu`, then the homepage's "shop by need" tiles (title, photo, collection), then Feeding (`feeding-stations`). New Arrivals and Feeding use the collection's image, else a product's photo; Dogs and Cats use the stand-ins in `app/lib/placeholder-photos.ts`. Any other collection added to the menu shows without a photo unless it's also a "shop by need" tile. Needs with no products are hidden. Built in `app/lib/search-tiles.ts`; an edit takes up to an hour to show |
| Filters on collection and search pages | Availability and Price come from Shopify by default. **On sale** is worked out from the prices (`app/lib/listing-filters.ts`). Pet, Type, Size, Colour and Brand are product metafields in the `custom` namespace. They, and any other filter, are added in the **Search & Discovery** app › Filters, and then show here without a code change (while On sale is ticked, a filter on anything else, such as a tag, still counts every product). Filters it hasn't been given are ignored by the Storefront API |
| `/collections` page | Every collection with products, in Shopify's order. The photo is the collection's image, else its first product's; Dogs and Cats use the stand-ins in `app/lib/placeholder-photos.ts` until they have an image |
| Footer links | Menus `pawven-footer-shop` (links to empty collections are hidden, as in the header) and `pawven-footer-help`. "Accessibility" is added to the Help list in code (`components/Footer.tsx`). A menu link to a policy that isn't published in admin is left out everywhere, and comes back within about an hour of publishing it (`lib/policy.ts`). The product page's lines about delivery and returns do the same |
| Accessibility statement | In code, not admin: `routes/accessibility.tsx` (`/pages/accessibility`). Update it in the same PR as anything that makes a line of it untrue |
| Product descriptor, summary, key benefits, specs, FAQs | Product metafields in the `pawven` namespace (FAQs are **Product FAQ** metaobjects) |
| About page, policies | Online Store › Pages (`/pages/:handle`) and Settings › Policies (`/policies/:handle`). The About page (handle `about`) is laid out with photos: its first paragraph is the intro and each heading starts a section. Its photos come from the homepage entry (statement and "shop by need" tile photos), and it ends with the same dog and cat tiles, using the panels' own photos |
| Search result titles and descriptions | "Search engine listing" on the product, collection or page. Left blank, the title is its name and the description is the start of its own text. Built in `app/lib/meta-description.ts` and `app/lib/seo.ts`, with the picture shown when a link is shared: the page's own first photo. Dogs and Cats share no picture until each has an image in admin, because their first product can be for the other pet |
| Sitemap (`/sitemap.xml`) | Every published product, page and policy, and each collection with a product in it, listed by itself. A product or page hidden from search engines in admin is left out |
| Google's product list (`/google-products.xml`) | Every product and each of its variants, for Google Merchant Center to read once a day. The description is the product's summary, benefits and specs (the `pawven` metafields); without them it's only the name. Barcodes are sent when their check digit is right. Built in `app/lib/product-list.ts`, which also has each supplier's delivery price (`DELIVERY_PRICES`): add a new supplier there, and update it when one changes its price |
| Product brand, type and colour in search results and Google's list | The product's **Brand**, **Type** and **Colour** metafields (`custom` namespace), which are the shop's filters too. Fill in Brand only once you've checked who makes the product; until then it names no brand |

The storefront caches what it reads from Shopify, so an admin edit takes a moment to show: seconds for products, collections and the homepage, about a minute for pages, and up to an hour for menus, policies and shop settings ([ENGINEERING.md](ENGINEERING.md) §9).

Collections are tag-driven smart collections (`dogs-walking`, `cats-beds`, `home-feeding`, `featured`, `new-trending`, ...): tag a product and it appears in the right places. `/collections/all` is a real collection of every active product.

## Brand

The site has one design, set in code rather than in admin:

- **Colours:** the clay palette, in the "Skye & Yogi brand layer" in `app/app.css` (body text 7:1+, secondary text 4.5:1+, control borders and focus rings 3:1+). Radius is 2px.
- **Type:** DM Sans for headings and Figtree for body text, self-hosted through `@fontsource-variable` (imported at the top of `app/app.css`).
- **Logo:** `app/components/Logo.tsx` shows the brand SVG files in `public/brand`, unchanged copies of `brand/skye-and-yogi/skye-and-yogi-logo-colour.svg` and `-white.svg` in the WaypointGroup repo: colour on cream, white in the footer.
- **Icon:** the gold ampersand on brown, for browser tabs, Google's results and a phone's home screen. The files are in `public` (`favicon.ico`, `apple-touch-icon.png`, `site.webmanifest`) and `public/icons`, linked from every page by `app/lib/site-icons.ts`; the manifest names the large ones. Browsers keep these files for a year: that file says how to change one. Shopify's checkout keeps its own icon: changing that needs the Shopify Plus plan.
- **Homepage hero:** Full-bleed. One photo fills the first screen, with the headline, intro and two buttons over a dark wash at the bottom: the first panel's label ("Shop dogs") as the primary button and the second's ("Shop cats") as the secondary, outlined one. The photo is *Hero: image* from the homepage metaobject, else the first panel's photo. With no photo at all, the homepage shows the headline on a tinted panel.

The *PAWVEN design settings* metaobject in admin is no longer read and can be deleted.

## Accessibility

Target: WCAG 2.2 AA. Every focusable element gets a visible 2px ring (charcoal on light surfaces, cream on dark) from the base layer in `app/app.css`; control borders use `--color-border-control` (3.7:1). The desktop mega menu follows the WAI-ARIA disclosure pattern (link + `aria-expanded` button): it opens on hover and when focus reaches its link, the arrow keys move into and around the panel and between top-level items, and Escape closes it. The arrow keys also move between items in groups such as the category row, product options and filter chips (`data-arrow-group`, `lib/arrow-groups.ts`); Tab still reaches each one. 404s render inside the layout. After UI changes, run `npm run a11y` and the manual keyboard and screen-reader checks in [ENGINEERING.md](ENGINEERING.md) §6.

## Pages

| Address | What it is |
| --- | --- |
| `/` | Homepage |
| `/collections` | Every collection that has products |
| `/collections/:handle` | A collection, with filters, sort and Load more. `/collections/all` is every product |
| `/products/:handle` | A product: photos, options, Add to cart, Shop Pay |
| `/search` | Search results, with the same filters. Also where the search panel leads without JavaScript |
| `/cart` | The cart page. Also where the cart drawer leads without JavaScript |
| `/account` | Sign in, order history, log out. Shopify runs the sign-in itself (`app/lib/customer-account.ts`) |
| `/pages/:handle`, `/policies/:handle` | Pages and policies from admin. `/pages/accessibility` is in code |
| `/sitemap.xml`, `/robots.txt` | For search engines |
| `/google-products.xml` | For Google Merchant Center |
| `/api/*` | What the pages call: recently viewed, quick add. The cart and search suggestions use Hydrogen's own handlers |

An address with no page is checked against the URL redirects in admin, then gets the 404 page.

## Running it locally

The tests rely on Node reading TypeScript, which versions before 22.18 don't do without a flag.

To see the real shop, link the Hydrogen storefront once and pull its settings into `.env`:

```bash
npx shopify hydrogen link
npx shopify hydrogen env pull
npm run dev
```

If `env pull` lists secret values it couldn't fetch, add those to `.env` by hand. `.env` is gitignored: never commit it.

Without `PRIVATE_STOREFRONT_API_TOKEN` the site shows [mock.shop](https://mock.shop), Shopify's public demo catalogue, instead of our products. If you see clothes, the token is missing. `MOCK_SHOP=1` does the same on purpose.

### Environment variables

Oxygen sets the Storefront API and customer account ones on a linked storefront. `.env.example` lists what to set locally.

| Variable | Needed for |
| --- | --- |
| `PUBLIC_STORE_DOMAIN` | Which store to read. Defaults to ours (`app/lib/shop.ts`) |
| `PRIVATE_STOREFRONT_API_TOKEN` | Reading the real store. Without it, the demo catalogue shows |
| `PUBLIC_STOREFRONT_ID` | Shopify analytics. Optional |
| `PUBLIC_CHECKOUT_DOMAIN` | Checkout on the shop's own address, such as `checkout.skyeandyogi.co.uk`. Set it on Production only. Without it, Checkout leads to the myshopify.com address |
| `SHOP_ID`, `PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID`, `SESSION_SECRET` | `/account`. All three are needed; `SESSION_SECRET` signs the session cookie and should be at least 32 random characters |
| `APP_ENV` | `staging` turns on the staging safeguards ([ENGINEERING.md](ENGINEERING.md) §1). Leave it unset everywhere else |
| `MOCK_SHOP` | `1` shows the demo catalogue even with a token |

### Customer accounts

Sign-in only works over HTTPS, so it needs its own command:

```bash
npm run dev:https
```

Then open <https://local.tryhydrogen.dev:5173>. The first run installs a local certificate and may ask for your password. It also adds this address to the storefront's Customer Account API settings in Shopify.

## Newsletter

The footer's sign-up form posts from the browser straight to [Postbox](https://postbox.help), which keeps the list, sends the welcome email and handles unsubscribing. The address it posts to is `NEWSLETTER_ENDPOINT` in `app/lib/newsletter.ts`. The key in it is public by design, so there's no secret to set.

**A sign-up from `npm run dev` is real.** Use an address you're happy to have on the list. Staging sends nothing, and the scripts in `scripts/` answer the request themselves.

## Announcement bar

The line above the header is `ANNOUNCEMENTS` in `app/components/AnnouncementBar.tsx`. An empty list hides the bar. Each entry's `content` is a React element, so it can hold a link. Keep it factual: no countdowns, invented offers or delivery promises.

## Other commands

[ENGINEERING.md](ENGINEERING.md) §1 has the full list. These two aren't in it:

| Command | Does |
| --- | --- |
| `npm run dev:https` | The dev server over HTTPS, for customer accounts |
| `npm run typecheck` | Route types, `tsc` and the GraphQL check, without the rest of `npm run check` |

Merging deploys the site, so there is no deploy step to run by hand: `staging` goes to the staging environment and `main` to production ([ENGINEERING.md](ENGINEERING.md) §1).

## Licence

The code started from Shopify's Hydrogen React Router template, which is under the MIT licence in [LICENSE](LICENSE).
