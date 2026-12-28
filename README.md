# PetStore (Skye & Yogi)

The Skye & Yogi storefront: a modern pet lifestyle shop for dogs, cats and the homes they share.

The shop was called PAWVEN until December 2026. `pawven` survives only as an internal prefix: Shopify menu
handles, metaobject types, the `pawven` metafield namespace and `pawven:` storage keys.
Renaming those would break the links to store data and reset shoppers' saved state, so leave them.
Hydrogen 2026-10 + React Router 7, deployed to Shopify Oxygen.
Shopify store: isav7f-d5.myshopify.com · Oxygen storefront ID 1000186713.

**Before changing anything, read [ENGINEERING.md](ENGINEERING.md)**: the workflow, code standard and checks every change must pass.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173 (uses .env from `npx shopify hydrogen env pull`)
npm run check        # everything CI runs: formatting, lint, route types, tsc, tests, build, GraphQL validation
npm run format       # format every file with Prettier
npm run a11y         # automated accessibility check (needs `npm run dev` running)
```

To use a demo catalog instead of the real store, set `MOCK_SHOP=1` in `.env`.

> On Windows, `npm run typecheck`'s final GraphQL step (`hydrogen gql check`) fails with "fetch failed": gql.tada treats the `C:\` schema path as a URL. It runs fine on Linux/macOS and in CI.

## Where content lives (Shopify admin)

| What | Where |
| --- | --- |
| Homepage hero, "shop by pet" tiles, "shop by need" tiles, brand statement | Content › Metaobjects › **PAWVEN homepage** (entry `home`); "shop by need" tiles are **PAWVEN collection tile** entries; "Shop by pet" is two big dog and cat tiles with the label and collection of the hero's panel 1 and panel 2. Their photos are stand-ins in the code for now (`app/lib/placeholder-photos.ts`); the panels' own photos show on the About page. The *Edit* fields are no longer read. The band of three claims under the hero is in code (`app/components/TrustBar.tsx`) |
| Header mega menu | Content › Menus › `pawven-main-menu` (nested items become dropdown columns and collection sub-category pills). "New Arrivals" is added in code just before About (`withNewArrivals` in `app/lib/menu.ts`) and links to the `new-trending` collection; a top-level link to that collection in the admin menu replaces it |
| Dogs and Cats "What does your dog need?" page | The page is the product list itself, with Filter and Sort. The line under the heading is the collection's description; the photo beside it (from 48rem) is the collection's image. The category buttons are the collections listed under Dogs or Cats in `pawven-main-menu`, in menu order, with their product counts; collections with no products are hidden. Each button's photo is the collection's image, else its first product's. Sub-collection pages (e.g. Dog beds) use the same layout without photos. "Before you buy" under the products lists `pawven-footer-help` |
| Search panel photo tiles (before typing) | The collections in `pawven-main-menu`, then the homepage's "shop by need" tiles (title, photo, collection), then Feeding (`feeding-stations`). New Arrivals and Feeding use the collection's image, else a product's photo; Dogs and Cats use the stand-ins in `app/lib/placeholder-photos.ts`. Any other collection added to the menu shows without a photo unless it's also a "shop by need" tile. Needs with no products are hidden. Built in `app/lib/search-tiles.ts`; an edit takes up to an hour to show |
| Filters on collection and search pages | Availability and Price come from Shopify by default. Any other filter (size, brand, colour) is added in the **Search & Discovery** app › Filters, and then shows here without a code change. Filters it hasn't been given are ignored by the Storefront API |
| Footer links | Menus `pawven-footer-shop` and `pawven-footer-help`. "Accessibility" is added to the Help list in code (`components/Footer.tsx`) |
| Accessibility statement | In code, not admin: `routes/accessibility.tsx` (`/pages/accessibility`). Update it in the same PR as anything that makes a line of it untrue |
| Product descriptor, summary, key benefits, specs, FAQs | Product metafields in the `pawven` namespace (FAQs are **Product FAQ** metaobjects) |
| About page, policies | Online Store › Pages (`/pages/:handle`) and Settings › Policies (`/policies/:handle`). The About page (handle `about`) is laid out with photos: its first paragraph is the intro and each heading starts a section. Its photos come from the homepage entry (statement and "shop by need" tile photos), and it ends with the same dog and cat tiles, using the panels' own photos |
| Search result titles and descriptions | "Search engine listing" on the product, collection or page. Left blank, the title is its name and the description is the start of its own text. Built in `app/lib/meta-description.ts` and `app/lib/seo.ts`, with the picture shown when a link is shared: the page's own first photo. Dogs and Cats share no picture until each has an image in admin, because their first product can be for the other pet |
| Sitemap (`/sitemap.xml`) | Every published product, page and policy, and each collection with a product in it, listed by itself. A product or page hidden from search engines in admin is left out |
| Product brand in search results | In code: `BRANDS_BY_VENDOR` in `app/lib/seo.ts` lists the vendors that are real brands. Add a new supplier there once you've checked that it makes what it sells; until then its products name no brand |

The storefront caches what it reads from Shopify, so an admin edit takes a moment to show: seconds for products, collections and the homepage, about a minute for pages, and up to an hour for menus, policies and shop settings ([ENGINEERING.md](ENGINEERING.md) §9).

Collections are tag-driven smart collections (`dogs-walking`, `cats-beds`, `home-feeding`, `featured`, `new-trending`, ...): tag a product and it appears in the right places. `/collections/all` is a real collection of every active product.

## Brand

The site has one design, set in code rather than in admin:

- **Colours:** the clay palette, in the "Skye & Yogi brand layer" in `app/app.css` (body text 7:1+, secondary text 4.5:1+, control borders and focus rings 3:1+). Radius is 2px.
- **Type:** DM Sans for headings and Figtree for body text, self-hosted through `@fontsource-variable` (imported at the top of `app/app.css`).
- **Logo:** `app/components/Logo.tsx` shows the brand SVG files in `public/brand`, unchanged copies of `brand/skye-and-yogi/skye-and-yogi-logo-colour.svg` and `-white.svg` in the WaypointGroup repo: colour on cream, white in the footer.
- **Homepage hero:** Full-bleed. One photo fills the first screen, with the headline, intro and two buttons over a dark wash at the bottom: the first panel's label ("Shop dogs") as the primary button and the second's ("Shop cats") as the secondary, outlined one. The photo is *Hero: image* from the homepage metaobject, else the first panel's photo. With no photo at all, the homepage shows the headline on a tinted panel.

The *PAWVEN design settings* metaobject in admin is no longer read and can be deleted.

## Accessibility

Target: WCAG 2.2 AA. Every focusable element gets a visible 2px ring (charcoal on light surfaces, cream on dark) from the base layer in `app/app.css`; control borders use `--color-border-control` (3.7:1). The desktop mega menu follows the WAI-ARIA disclosure pattern (link + `aria-expanded` button): it opens on hover and when focus reaches its link, the arrow keys move into and around the panel and between top-level items, and Escape closes it. The arrow keys also move between items in groups such as the category row, product options and filter chips (`data-arrow-group`, `lib/arrow-groups.ts`); Tab still reaches each one. 404s render inside the layout. After UI changes, run `npm run a11y` and the manual keyboard and screen-reader checks in [ENGINEERING.md](ENGINEERING.md) §6.

## Environment

Oxygen injects the Storefront API variables for the linked storefront. One optional extra:

- `PRIVATE_ADMIN_API_TOKEN`: Admin API token from a custom app with `write_customers`, used only by the footer newsletter (`/api/newsletter`). Without it the form tells visitors sign-up isn't available yet.

---

# Hydrogen React Router template


A React Router 7 (framework mode, SSR) storefront built on
[`@shopify/hydrogen`](https://www.npmjs.com/package/@shopify/hydrogen) and the
Oxygen runtime through Vite and Mini Oxygen. It's a starting point you can clone
and build your store on top of — five pages on a shared layout, with a real cart,
analytics, and a consent banner wired up.

## Pages

- `/` — home (editorial hero, new arrivals, shop by category)
- `/products/:handle` — product detail (gallery, variants, add to cart, Shop Pay)
- `/collections` — all collections
- `/collections/:handle` — collection with filters, sort, and pagination
- `/search` — product search with the same filtering (also the no-JS fallback for the
  predictive search drawer)
- `/cart` — cart with Shop Pay (also the no-JS fallback for the cart drawer)
- `/account` — Customer Account sign-in, log out, and order history

## What it demonstrates

- Server `loader`s as the data path; each route owns its GraphQL query (typed via
  `gql.tada`).
- A real cart: storefront client + request handlers + `/api/cart` + an accessible
  cart drawer wired to Shopify Standard Actions.
- A shared layout (header with mobile nav, footer, optional announcement bar).
- Predictive search: Hydrogen's `/api/predictive-search` handler + an accessible
  search drawer that suggests products as you type and falls back to the
  `/search` page without JavaScript.
- Analytics + a consent banner.
- Customer Accounts: Hydrogen's `/account/login`, `/account/authorize`,
  `/account/refresh`, and `/account/logout` handlers, backed by a signed cookie
  session (`app/lib/session.ts`). Needs a real store, `SHOP_ID`,
  `PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID`, `SESSION_SECRET`, and HTTPS.
- The design tokens in `app/tokens.css` and the icons in `app/components/Icons.tsx` (a few small ones are still files in `public/icons/`).

## Run it

Requires Node.js 22 (22.12 or later) or Node.js 24.

```bash
npm install
```

**Zero-config demo** — runs against `mock.shop` (a public mock Storefront API, no
account or token needed):

```bash
cp .env.example .env
# uncomment MOCK_SHOP=1 in .env
npm run dev
```

`mock.shop` is a catalog of fictional stores, each on its own host. The default at
`mock.shop` sells apparel basics; the directory at
[mock.shop/llms.txt](https://mock.shop/llms.txt) lists every other store with what it
sells. To build against one of them, set `PUBLIC_STORE_DOMAIN` to its host (for
example `pets.mock.shop`) and leave the token empty.

**Against a real store** — link a Hydrogen storefront and pull its environment
variables into `.env`, then run normally:

```bash
npx shopify hydrogen link       # skip if the project is already linked
npx shopify hydrogen env pull   # writes the storefront's variables to .env
npm run dev                     # Vite/Mini Oxygen loads .env into the worker environment
```

Oxygen creates `PUBLIC_STORE_DOMAIN`, `PUBLIC_STOREFRONT_ID`, and
`PRIVATE_STOREFRONT_API_TOKEN` for a linked storefront, so you don't copy them by
hand. If `env pull` reports secret values it couldn't pull, set those in `.env`. To
use an existing **private** Storefront API token without linking, copy `.env.example`
to `.env` and set `PUBLIC_STORE_DOMAIN` and `PRIVATE_STOREFRONT_API_TOKEN`.
`PUBLIC_STOREFRONT_ID` is optional; providing it enables Shopify analytics for real
stores.

Customer Account OAuth requires trusted local HTTPS. Run:

```bash
npm run dev:https
```

Open <https://local.tryhydrogen.dev:5173>.

The local HTTPS plugin provisions and reuses a trusted certificate under `~/.shopify/hydrogen/certs/` (on first run, it may prompt to install the local certificate authority), links an unlinked Hydrogen storefront, and pushes the Customer Account callback, JavaScript origin, and logout URLs. See the `hydrogen-local-https` skill for CI and manual fallback behavior.

Mode is **auto-detected**: when a `PRIVATE_STOREFRONT_API_TOKEN` is present the
app talks to the real store (`PUBLIC_STORE_DOMAIN`, falling back to the default in
`app/lib/shop.ts`); with none it falls back to the `mock.shop` demo, so a fresh
deploy always renders. **On Oxygen, a linked storefront injects these env vars
automatically** — the deployed site connects to your store with no extra config
(and shows the `mock.shop` demo until it's linked). `MOCK_SHOP=1` forces mock, and so
does a `mock.shop` host in `PUBLIC_STORE_DOMAIN`.
(`mock.shop` and the Hydrogen Preview store are different data sources.)

## Announcement bar (optional)

Add entries to `ANNOUNCEMENTS` in `app/components/AnnouncementBar.tsx`. An empty
list hides the bar. Each entry's `content` is a React element, so it can include links:

```tsx
import { Link } from "react-router";

const ANNOUNCEMENTS: Announcement[] = [
  {
    content: (
      <p>
        Discover our <Link to="/collections" className="underline">latest collections</Link>.
      </p>
    ),
  },
];
```

You can connect metafields or a CMS later with your own data loading and rendering.
No specific metafield format is required.

## Scripts

| Script | Does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with Mini Oxygen. |
| `npm run dev:https` | Start the Vite dev server with trusted local HTTPS. |
| `npm run build` | Production React Router build for Oxygen. |
| `npm run preview` | Build and preview locally with Vite and Mini Oxygen. |
| `npm run deploy` | Deploy to Oxygen with the Shopify CLI. |
| `npm run typecheck` | React Router typegen + TypeScript + Hydrogen GraphQL checks. |

## Where to start

- Swap the store in `app/lib/shop.ts` + `.env`.
- Routes live in `app/routes/`; shared UI in `app/components/`; data/query helpers
  in `app/lib/`.
- The design is yours to change — `app/tokens.css` holds the design tokens; the
  components use them via semantic classes.

## License

MIT — see [LICENSE](./LICENSE).
