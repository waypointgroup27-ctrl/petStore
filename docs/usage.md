# Counting how the shop is used

Every shop counts the same things in the same way, so they can be compared and so the adviser
(`WaypointGroup/observability`) can say what to change. This file is the same in every shop. It is
copied from `WaypointGroup/shared`; change it there.

## What happens

1. After a page is up, the browser loads `app/lib/usage/tracker.ts`. It counts what came into view,
   what was pressed, how far people scrolled, page speed and errors.
2. When the shopper leaves a page, it sends one small batch of counts to `/api/usage` on this shop.
3. `server.ts` passes that on to the collector with the shop's private key
   (`app/lib/usage/relay.server.ts`). The collector adds it to that day's totals.

It is **off** unless the deployment has `USAGE_ENDPOINT` and `USAGE_KEY`. Without them no tracker is
loaded, `/api/usage` and `/usage-statistics` answer 404, and the footer has no link to the page.

## Rules that must not be broken

These are what let a UK shop count without asking first (PECR, Schedule A1). Breaking one makes the
counting unlawful, not just untidy.

- **Totals only.** No cookie, no ID, no IP address, nothing typed, no search words.
- **Say so, and make "no" easy.** The footer of every page links to `/usage-statistics`, which has the
  switch. Never remove or hide that link.
- **Obey every "no":** the switch, "decline" in the cookie message, and Global Privacy Control.
- **Only for improving this site.** Never for advertising, and never shared with an ad company.
- **Journeys need a yes.** The order of one visit is recorded only with `USAGE_JOURNEYS=on` and after
  analytics cookies are accepted. A shop selling anything intimate or health-related leaves it off
  until a written risk assessment is done.
- If you change what is counted, change the words in `app/lib/usage/notice.ts` in the same pull
  request.

## Give everything a name

Each control and each part of a page needs a name that stays the same when its words change. Names look
like `area.control`, in lower case with hyphens: `hero.shop-now`, `bag.checkout`.

**In a new component**, write the names on the elements:

```tsx
<section data-track-area="hero" aria-labelledby="hero-heading">
  <button type="button" data-track="play-video">…</button>
</section>
```

- `data-track-area` names a part of the page. Everything inside it belongs to it.
- `data-track` names a control. With a dot (`data-track="product.sticky-add"`) it is the whole name.
- **A link usually needs nothing**: its name is where it goes, such as `footer.policies/refund-policy`.

**In a component that already exists**, a line in `app/lib/usage-names.ts` does the same job from a
selector, without touching the component.

Then run the check, with `npm run dev` going in another terminal:

```
npm run usage              # fails if anything a shopper can use has no name
npm run usage -- --list    # prints every name it found
```

### Use the same words in every shop

The dashboards compare shops by name, and some names mean something to the tracker. Use these where they
fit, and make up new ones only for parts no other shop has.

| Area                    | What it is                                                    |
| ----------------------- | ------------------------------------------------------------- |
| `header`, `menu`        | The bar at the top, and the burger menu                       |
| `search`                | The search panel, and the form on the search page             |
| `bag`                   | The bag panel, and the bag page                               |
| `footer`, `email`       | The footer, and the email sign-up                             |
| `hero`                  | The first thing on a landing page                             |
| `categories`, `filters` | The row of categories, and the filters and sort               |
| `products`              | The grid of products on a collection or search page           |
| `gallery`, `product`    | A product's photos, and its price, options and add button     |
| `details`, `related`    | A product's folding sections, and "you may also like"         |
| `quick-add`             | The panel that adds a product without opening its page        |

| Name                                         | Why it must be exactly this                    |
| -------------------------------------------- | ---------------------------------------------- |
| `bag.section`                                | Counted as "opened the bag" when it is seen    |
| `bag.checkout`                               | Counted as "started checkout"                  |
| `email.submit`                               | Counted as "signed up for emails"              |
| anything starting `filters.`                 | Counted as "used a filter"                     |
| `header.menu`, `header.search`, `header.bag` | Compared between shops                         |
| `product.add-to-bag`                         | Compared between shops, and used by the check  |

`product_added_to_cart` is counted from the shop's own analytics event, not from the button, so quick
add and the product page both count, and a press that failed doesn't.

### The other lists in `usage-names.ts`

- `everywhere`: areas that are the same on every page, counted once for the whole shop.
- `pages`: pages with an address of their own, such as `/delivery`. Products, collections, policies and
  `/pages/…` are already known.
- `repeatable`: controls people press quickly on purpose, such as a quantity button, so they are never
  taken for an angry click.

## Files

| File                                                           | Whose                            |
| -------------------------------------------------------------- | -------------------------------- |
| `app/lib/usage/*`                                              | Shared: change in `WaypointGroup` |
| `app/lib/usage-names.ts`                                       | This shop's                      |
| `app/components/UsageSwitch.tsx`, `app/routes/usage-statistics.tsx` | This shop's look, shared words   |
| `scripts/usage-check.mjs`                                      | Shared                           |
| `__test__/usage-relay.test.ts`, `__test__/shared-files.test.ts` | Shared                           |

`__test__/shared-files.test.ts` fails if a shared file was edited in the shop.
