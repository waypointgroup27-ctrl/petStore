> **Before any change, review, PR or merge, read [ENGINEERING.md](ENGINEERING.md) and follow it. If a request conflicts with it, say so before proceeding.**
>
> It is this project's workflow and code standard: commands, the check-before-push rule (`npm run check`, `npm run a11y`), PR and commit conventions, semantic HTML, WCAG 2.2 AA accessibility, testing, security, performance budgets, and which skills to use.

> **Before any change to UI, CSS, markup, copy, images, forms, dialogs or menus, and before any accessibility review or test change, read [docs/accessibility.md](docs/accessibility.md).** It is the detailed accessibility standard: WCAG 2.2 AA plus our house rules (44px targets, 48px icon buttons, rem/em units, large-text and text-spacing tests).
> It is the same in every Waypoint Group shop. What only this shop does is in [docs/accessibility-shop.md](docs/accessibility-shop.md): read both.

> **Before adding or renaming anything a shopper can press, open or see as a section, read [docs/usage.md](docs/usage.md).** Everything is counted under a steady name, and `npm run usage` fails when something has none. The same file has the privacy rules that make the counting lawful.

> **Files listed in `shared.lock.json` are copies.** Change them in the WaypointGroup repository (`shared/`), then run `node shared/sync.mjs` there. A test fails if one is edited here.

@ENGINEERING.md

# Shopify Hydrogen development

This storefront is scaffolded from Shopify's Hydrogen React Router template. See the README for framework-specific details.

Use the [Shopify AI Toolkit](https://shopify.dev/docs/apps/build/ai-toolkit) for all Shopify API and platform work. If missing, install it in the agent host per that page (or `npx skills add Shopify/shopify-ai-toolkit --list` for skill-compatible hosts).

## No store yet?

Until a store is connected, this project reads [mock.shop](https://mock.shop): a public, auth-free Storefront API backed by fictional stores. There are more than 100 sample stores, each on its own host with its own catalog.

- The directory at https://mock.shop/llms.txt lists every store with what it sells and its API URL. The default, `mock.shop` itself, is apparel basics.
- To build against a different store, set `PUBLIC_STORE_DOMAIN` in `.env` to that store's host (for example `pets.mock.shop`) and leave `PRIVATE_STOREFRONT_API_TOKEN` empty. Each store describes its own catalog at `https://<store>.mock.shop/llms.txt`.
- Carts work; checkout is mocked (no payment, no real order), and the Customer Account API isn't available.
- To connect a real store, run `npx shopify hydrogen link`, then `npx shopify hydrogen env pull` to pull its environment into `.env`. Fill in any secret values the command reports it couldn't pull. On Oxygen, a linked storefront injects `PUBLIC_STORE_DOMAIN`, `PUBLIC_STOREFRONT_ID`, and `PRIVATE_STOREFRONT_API_TOKEN` for you. `PUBLIC_STOREFRONT_ID` is optional for Storefront API access; it enables Hydrogen analytics, and no other analytics IDs are needed.
