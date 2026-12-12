# PetStore (Skye & Yogi)

The Skye & Yogi storefront: a modern pet lifestyle shop for dogs, cats and the homes they share.

The shop was called PAWVEN until December 2026. `pawven` survives only as an internal prefix: Shopify menu
handles, metaobject types, the `pawven` metafield namespace, the `pawven_design` cookie and `pawven:` storage keys.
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
| Homepage hero, featured collections, tiles, brand statement | Content › Metaobjects › **PAWVEN homepage** (entry `home`); tiles are **PAWVEN collection tile** entries |
| Header mega menu | Content › Menus › `pawven-main-menu` (nested items become dropdown columns and collection sub-category pills) |
| Footer links | Menus `pawven-footer-shop` and `pawven-footer-help` |
| Product descriptor, summary, key benefits, specs, FAQs | Product metafields in the `pawven` namespace (FAQs are **Product FAQ** metaobjects) |
| About page, policies | Online Store › Pages (`/pages/:handle`) and Settings › Policies (`/policies/:handle`) |

The storefront caches what it reads from Shopify, so an admin edit takes a moment to show: seconds for products, collections and the homepage, about a minute for pages and the design settings, and up to an hour for menus, policies and shop settings ([ENGINEERING.md](ENGINEERING.md) §9).

Collections are tag-driven smart collections (`dogs-walking`, `cats-beds`, `home-feeding`, `featured`, `new-trending`, ...): tag a product and it appears in the right places. `/collections/all` is a real collection of every active product.

## Brand

Design tokens (palette, type, 2px radius) are in the "Skye & Yogi brand layer" in `app/app.css`; fonts are self-hosted via `@fontsource-variable`. The colour scheme, fonts and hero style are chosen in the design settings below. The wordmark (`app/components/Logo.tsx`) is drawn in the chosen logo font. Every logo font option is pre-outlined to an SVG path in `app/components/wordmarks.generated.ts` by `brand/skye-and-yogi/build-wordmarks.mjs` in the WaypointGroup repo.

## Design settings

Colour scheme (15: ten light, five dark), logo font (28), heading font (24), body font (20) and homepage hero style (Split, Arch, Full-bleed, Editorial, Shop by pet, Two doors) are switchable:

- **Store default (what customers see):** Shopify admin › Content › Metaobjects › *PAWVEN design settings* › `default`. Each field is a dropdown of the option names.
- **Preview:** `/settings` (`noindex`; linked as "Design settings" in the footer's bottom bar while testing, remove that link in `app/components/Footer.tsx` before launch). Changes apply to the whole site at once, in that browser only (cookie `pawven_design`), and the announcement bar shows a "Design preview" notice with a reset link.

Options live in `app/lib/design.ts`. Colour schemes are the "Design settings" block in `app/app.css` (every scheme holds 7:1+ body text, 4.5:1+ secondary text, 3:1+ control borders and focus rings; dark schemes share the `html[data-tone="dark"]` rules). Fonts are set as `--font-heading` / `--font-body` on `<html>` by `app/root.tsx`, and each family is an `@fontsource-variable` import at the top of `app/app.css`; browsers only download the families a page uses. The hero photo is the *Hero: image* field on the homepage metaobject.

To add an option: add it to the list in `app/lib/design.ts` (the `id` must be the label in lowercase with hyphens), add a scheme block or font import in `app/app.css`, and add the label to the matching field's choices in the *PAWVEN design settings* metaobject definition. A new logo font also needs an outline: add it to `brand/skye-and-yogi/build-wordmarks.mjs` and regenerate `app/components/wordmarks.generated.ts` (pages only receive the outlines they draw; `/settings` loads the full set).

## Accessibility

Target: WCAG 2.2 AA. Every focusable element gets a visible 2px ring (charcoal on light surfaces, cream on dark) from the base layer in `app/app.css`; control borders use `--color-border-control` (3.7:1). The desktop mega menu follows the WAI-ARIA disclosure pattern (link + `aria-expanded` button, Escape closes). 404s render inside the layout. After UI changes, run `npm run a11y` and the manual keyboard and screen-reader checks in [ENGINEERING.md](ENGINEERING.md) §6.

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
- The design tokens in `app/tokens.css` and SVG icons in `public/icons/`.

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
