# Resilience and staging

Research for two questions from the owner:

1. *"What if the connection drops or the server errors while someone is mid-task? Do we hold their collection first in a local database and then check it against what's live? How do we keep their progress saved?"*
2. *"A staging environment with its own database, maybe a Docker Postgres spin-up."*

Written against `staging` at `a09cda2`. Paths are relative to the repo root. Library citations name the
installed version: `@shopify/hydrogen@2026.10.3`, `react-router@7.15.1` (development build; the production
build has the same code on different lines), `@shopify/cli@4.8.1`.

**How this was checked.** Behaviour in §1a was traced through the source of this repo and of the installed
Hydrogen and React Router packages. None of it was reproduced in a browser, so treat §1a as "what the code
does", and confirm the important rows with DevTools offline mode before fixing them. Anything not read in
code or docs is marked *(inferred)*. Statements about Oxygen come from shopify.dev *(docs)* and from running
the read-only `npx shopify hydrogen env list`.

---

## Executive summary

**Progress is already saved where it matters.** The cart lives in Shopify, not in the browser or in this repo.
Its ID is in the `cart` cookie for 14 days, so every change that reaches Shopify survives a dropped
connection, a closed tab or a server error. When the shopper comes back, they get the same cart. We don't need
a local database copy of the cart, and we don't need a server database. A server database couldn't help in
the offline case anyway, because an offline browser can't reach it either.

**What's actually wrong is how we fail, not where we store things.** Traced in code:

- **Some failures blank the page.**
  - A failed newsletter submit replaces the whole site with a bare "Oops!" page, and the typed email is lost.
  - A failed "Recently viewed" request replaces the product page the shopper is reading.
  - A failed "Load more" replaces the collection page and loses the loaded products.
  - Six routes have no error boundary, so an error on them shows a page with no header, footer or cart.
- **The `/cart` page fails silently.** A quantity change that fails offline snaps back with no message.
- **Add to cart can fail with no message at all.** This happens if Shopify's cart script didn't load.
- **Shopify errors show as "Page not found"** on product, collection and content pages.
- **There's no offline indicator** anywhere.
- **The one change that failed isn't remembered.** The shopper has to notice and redo it.

**Recommendation:**

1. **Phase 1, "fail softly" (2–3 days).**
   - Keep failures inside the page.
   - Distinguish offline from server errors, and add "Try again".
   - Show cart errors on `/cart`.
   - Add an accessible online/offline status.
2. **Phase 2, "remember failed cart changes" (3–4 days).** This is what the owner asked for.
   - Keep a tiny `localStorage` queue of cart changes that failed for network reasons.
   - When the shopper is back online, **check each one against the live Shopify cart**: already applied? line
     still there? still in stock? price changed?
   - Then apply it, skip it, or ask the shopper.
   - Only the cart gets this. A newsletter sign-up must never be replayed automatically, because consent has to
     be a fresh action.
3. **Don't build** a service worker, Background Sync, IndexedDB, an offline catalogue or any server database.
   §1c says why.

**Staging:** use option 1, the same Shopify store as production, with safeguards.

- **Admin steps (a person does these):** create a private "Staging" Oxygen environment bound to the `staging`
  branch, and keep the Admin API token out of it.
- **Small code PR:** turns off checkout and newsletter writes on staging and adds `noindex`.

A separate development store is worth it only when we start customising checkout or payments. Docker Postgres
adds no value today: the repo has no data of its own to put in it.

---

## 1. Connection drops and server errors

### 1a. What happens today, action by action

#### Background: three mechanisms decide every outcome

1. **Cart changes go through Hydrogen's cart store, not React Router.**
   - The forms are intercepted on the client, and the change is applied *optimistically*.
   - It's sent through Shopify's Standard Actions script as a `fetch` POST to `/api/cart`, with a 30 s timeout
     (`hydrogen dist/core/cart/cart.mjs:27`, `:1662-1672`).
   - **On failure,** the optimistic change is removed: a rollback (`cart.mjs:1014-1029`). One of two things is
     written to `errors.network`:
     - the browser's raw error message (`cart.mjs:398-404`, `:411-420`), or
     - for a non-2xx response, "Something went wrong updating your cart. Please try again." (`cart.mjs:35-43`,
       `:1671`).
   - Nothing retries the change, and nothing persists it.
   - The Standard Actions script loads from `cdn.shopify.com` via `ShopifyScripts`
     (`dist/core/shopify-scripts/index.mjs:71`, rendered at `app/root.tsx:136-147`).
2. **React Router fetchers send failures to an error boundary, not to `fetcher.data`.**
   - A rejected `fetch`, a thrown loader or action, or a non-React-Router response (such as the worker's
     plain-text 500 at `server.ts:38-40`) becomes an error result (`chunk-4N6VE7H7.mjs:5099-5100`).
   - `setFetcherError` hands it to the nearest `ErrorBoundary` at or above the route that *renders* the fetcher
     (`chunk-4N6VE7H7.mjs:3025-3038`, `:5403-5406`, `:10864-10865`).
   - Data an action *returns* with `data(..., { status: 502 })` is fine: it reaches `fetcher.data`.
3. **Error boundaries.**
   - Only product, collection, page and policy re-export `RouteErrorBoundary` (`app/routes/product.tsx:1239`,
     `collection.tsx:369`, `page.tsx:61`, `policy.tsx:67`). It renders inside the layout as "Something went
     wrong loading this page. Please try again." (`app/components/NotFound.tsx:16-49`).
   - Home, collections, cart, search, account and settings have none (ENGINEERING.md:438). Their errors reach
     `root.tsx`'s `ErrorBoundary`. That replaces `App`, so the header, footer, cart drawer and search drawer
     disappear, and shows "Oops!" / "An unexpected error occurred." (`app/root.tsx:166-215`).

**Where state lives.**

| State | Where it's stored | Notes |
| --- | --- | --- |
| Cart | Shopify | Keyed by the `cart` cookie: `Path=/; SameSite=Lax; Max-Age=1209600`, no `HttpOnly` (`hydrogen dist/core/cart/cookie.mjs:2-3`, `:42-45`) |
| Design preview | `pawven_design` cookie | `app/lib/design.ts:336-342` |
| Recently viewed handles | `localStorage` key `pawven:recently-viewed` | `app/routes/product.tsx:1110-1136` |
| Search term, variant, filters | The URL | |
| Everything else | Nothing | |

There's no service worker, web app manifest or `online`/`offline` listener anywhere in `app/` or `public/`
(searched).

#### Per-action table

| # | Action | State lives in | If offline | If the server or Shopify errors | Input lost? |
| --- | --- | --- | --- | --- | --- |
| 1 | **Add to cart, product page**: `useProductForm` (`product.tsx:735-787`) | Shopify cart; optimistic copy in memory | <ul><li>The line is added optimistically, then rolled back.</li><li>The raw browser message shows in a `role="alert"` under the button (`product.tsx:766-784`). Chrome says "Failed to fetch", Safari "Load failed" *(inferred: exact text depends on the browser and on Standard Actions wrapping the error)*.</li><li>The drawer doesn't open, because `afterSubmit` only runs on success (`hydrogen dist/react/product.mjs:38`).</li><li>The button is `disabled` while pending (`product.tsx:749`). On a hanging connection that lasts up to 30 s, and focus drops (ENGINEERING.md:415).</li></ul> | <ul><li>A 5xx from `/api/cart` shows "Something went wrong updating your cart. Please try again."</li><li>If the Standard Actions script never loaded, `getShopifyStandardActions()` rejects *before* any transaction exists (`cart.mjs:1126`, `:1689-1709`). Nothing is written to the error state, and the form only logs it (`react/product.mjs:38-39`). The button re-enables and **nothing visible happens**.</li></ul> | <ul><li>The variant (in the URL) and the quantity stay on screen.</li><li>The add itself isn't remembered.</li></ul> |
| 2 | **Quick add, product cards** (`ProductCard.tsx:79-120`) | Same | <ul><li>`afterSubmit` opens the drawer immediately (`ProductCard.tsx:106`; `react/cart.mjs:337-343`), showing the optimistic line.</li><li>The line then disappears, and the error shows in the drawer's `CartErrorBanner` (`CartDrawer.tsx:11-41`, `role="alert"`).</li></ul> | <ul><li>As row 1.</li><li>If Standard Actions is missing, the rejection is swallowed by `.catch(() => {})` (`react/cart.mjs:342`). The drawer opens on an unchanged cart with **no message**.</li></ul> | The add isn't remembered |
| 3 | **Change quantity or remove, cart drawer** (`CartDrawer.tsx:80-204`) | Same | <ul><li>Increase, decrease, remove and set all become absolute quantities (`cart.mjs:1568-1596`).</li><li>The change is optimistic, then rolled back, with the banner in the drawer.</li><li>A typed quantity (`interactive: true`, `CartDrawer.tsx:172`) reverts.</li></ul> | As offline, with the generic message | The change isn't remembered |
| 4 | **The same on `/cart`** (`app/routes/cart.tsx`) | Same | <ul><li>**No visible error.** `/cart` doesn't render `CartErrorBanner`, which lives inside the closed `<dialog>` (`CartDrawer.tsx:333`).</li><li>`CartLineItem` only shows `errors.lines` (`CartDrawer.tsx:89`, `:196-200`), but network failures go to `errors.network`.</li><li>The live region says "Updating cart totals", then clears without explaining (`CartDrawer.tsx:51-65`).</li><li>The quantity silently snaps back.</li></ul> | Same silence | The change isn't remembered |
| 5 | **Cart and layout on page load** (root loader, `root.tsx:92-114`) | Shopify | Not reachable: a full page load offline shows the browser's own offline page | <ul><li>An HTTP error or timeout from the Storefront API throws `StorefrontApiError` (`hydrogen dist/client/client.mjs:138-154`). `loadRootLayout` throws too (`app/lib/root-layout.ts:120-129`).</li><li>Either way, the bare root error page shows: no header, footer or navigation.</li><li>A GraphQL-level error on the cart query returns `cart: null` (`dist/core/cart/get-cart.mjs:57-61`). The page then probably renders an empty cart until the next load, even though the cart still exists in Shopify *(inferred UI consequence)*.</li></ul> | Nothing is lost: the cart is in Shopify |
| 6 | **Search drawer** (`SearchDrawer.tsx`) | The term is in the input. Submitting puts it in the URL. | <ul><li>A failed suggestion fetch sets `status: "error"` (`dist/core/predictive-search/store.mjs:127-158`).</li><li>The drawer shows "Suggestions are unavailable right now. Use the full search page instead." in a `role="alert"` (`SearchDrawer.tsx:139-144`).</li><li>Submitting navigates on the client (`SearchDrawer.tsx:60-63`). `/search` has no boundary, so a failed submit shows the bare root error page.</li></ul> | As offline | <ul><li>The drawer input is cleared on close (`SearchDrawer.tsx:43-49`).</li><li>The term survives in the URL of the failed navigation *(inferred)*.</li></ul> |
| 7 | **Search page form** (`search.tsx:118-153`) | URL (plain `GET` form) | A full document request, so the browser's offline page. The term is in the URL, so reload recovers. | <ul><li>`data.search` missing throws a `502` Response (`app/lib/search.ts:143-145`), which reaches the root boundary.</li><li>The root boundary shows "Error / An unexpected error occurred." because the Response has no `statusText` (`root.tsx:190-193`) *(inferred)*.</li></ul> | No |
| 8 | **Load more, collection and search** (`useLoadMore`, `CollectionBrowse.tsx:727-765`) | Loaded pages are React state only | <ul><li>`fetcher.load` fails and the error reaches the route's boundary.</li><li>On a collection, `RouteErrorBoundary` replaces the whole page (`collection.tsx:369`).</li><li>On search, it's the bare root error page.</li></ul> | As offline | **Yes:** the loaded products and the scroll position |
| 9 | **Newsletter** (`NewsletterForm.tsx`, `api/newsletter.ts`) | Nothing. The email is only in the input. | <ul><li>The `fetcher.Form` is rendered by `Footer` inside root's `App` (`Footer.tsx:69`, `root.tsx:174`), so its error reaches **the root boundary**.</li><li>The whole site is replaced by "Oops!".</li></ul> | <ul><li>Admin API failures, a missing token and bad input are handled. The action returns `data()` with 502, 503 or 400, and the message shows in `role="status"` (`api.newsletter.ts:61-75`, `:113-118`; `NewsletterForm.tsx:38-45`).</li><li>A worker crash or timeout gives the same root-boundary result as offline.</li><li>Retrying is safe. If `customerCreate` fails because the email exists, the action updates consent instead (`api.newsletter.ts:91-110`).</li></ul> | **Yes:** the typed email is lost when the page is replaced |
| 10 | **`/settings` design preview** (`design.ts:371-399`, `settings.tsx`) | `pawven_design` cookie | <ul><li>The choice previews optimistically from `fetcher.formData` (`design.ts:375-381`).</li><li>The submit fails. `/settings` has no boundary, so the bare root error page shows.</li><li>The preview reverts and the cookie is unchanged.</li></ul> | Unlikely: the action only sets a cookie (`settings.tsx:59-74`) | Yes, the choice |
| 11 | **Recently viewed** (`product.tsx:1112-1163`, `api/recently-viewed.ts`) | Handles in `localStorage` (offline-safe); card data fetched | `fetcher.load` fails, and **`RouteErrorBoundary` replaces the product page** the shopper was already reading (`product.tsx:1139`, `:1239`) | <ul><li>The loader doesn't catch anything (`api.recently-viewed.ts:35-40`).</li><li>A Storefront 5xx or timeout throws, with the same page-replacing result. A non-essential widget takes down the page.</li></ul> | <ul><li>Handles: no.</li><li>The product page: yes, until reload.</li></ul> |
| 12 | **Ordinary navigation** (route loaders via `.data` fetches) | Nothing, apart from URL params | <ul><li>On product, collection, page or policy routes, "Something went wrong loading this page. Please try again." shows inside the layout. There's no retry button, and offline isn't distinguished from a server error.</li><li>On the six routes without a boundary, the bare root error page shows.</li><li>If the target route's JavaScript chunk isn't loaded yet, React Router **reloads the page** (`chunk-4N6VE7H7.mjs:8663-8687`), giving the browser's offline page.</li></ul> | <ul><li>An HTTP error from Storefront throws, giving the same boundaries.</li><li>A **GraphQL-level error is reported as a 404** "Page not found" (`product.tsx:243-247`, `app/lib/collection.ts:106-108`, `page.tsx:37-38`). That also triggers a Shopify redirect lookup (`root.tsx:77-85`).</li><li>`home.tsx:137-138` ignores errors and renders fallbacks.</li></ul> | No, but the shopper is told the wrong thing |
| 13 | **No JavaScript** | — | <ul><li>Cart forms post natively to `/api/cart` (`react/cart.mjs:345-346`) and are redirected back (`dist/core/cart/server-handlers.mjs:90`, `:143-145`).</li><li>Offline gives the browser's offline page.</li></ul> | Redirects back | Only the click |

**Summary of 1a.**

- **Durable state:** the cart (in Shopify), the design cookie and the recently-viewed `localStorage` are all
  already durable.
- **Lost state:** a failed cart change, a typed newsletter email, loaded "Load more" pages and the `/settings`
  choice.
- **What hurts most:** the blast radius. Three fetchers and six routes turn a small failure into a whole-page
  failure.

### 1b. Options evaluated

| Option | Verdict | Why |
| --- | --- | --- |
| **Server-side database** (our own) for carts or progress | **No** | <ul><li>The Shopify cart already *is* the server-side source of truth. Every successful change is saved there and found again through the cookie.</li><li>In the offline case, the browser can't reach any server, so a server database can't capture the intent.</li><li>For 5xx errors, server-side replay would change a shopper's cart behind their back.</li><li>Oxygen gives the worker only the Cache API (`server.ts:31`), not durable storage. A database would mean a new hosted service, a new secret and more personal-data footprint, for no gain.</li></ul> |
| **Local "shadow" copy of the whole cart**, reconciled later | **No** | It duplicates Shopify's cart and invites two sources of truth (prices, stock, discounts). Only the *pending change* needs keeping, not the cart. |
| **Client-side queue of pending intents** | **Yes, cart only, in `localStorage`** | <ul><li>Small: a few hundred bytes per intent, capped at 10.</li><li>Synchronous, and already used here (`product.tsx:1110-1136`).</li><li>Easy to test with an injected `Storage` stub.</li><li>IndexedDB only pays off if a service worker must read the queue, and we're not building one.</li><li>Safari's 7-day eviction of script-written storage for sites without interaction *(inferred)* is harmless with a 24 h time-to-live.</li></ul> |
| **Replay on the `online` event, with reconciliation** against the live cart | **Yes**: this is "check it against what's live" | <ul><li>`navigator.onLine === false` is reliable, but `true` doesn't prove connectivity. So also try on `visibilitychange`, on `pageshow` and after any successful cart request, and treat the replay attempt itself as the real test.</li><li>Reconcile before every apply (§1c) so replay is safe even if the original request did reach Shopify.</li></ul> |
| **Draft-saving form inputs** | **Mostly no** | <ul><li>The only real typed input is the newsletter email. Saving it to storage is personal data we don't need to keep.</li><li>Not unmounting the form already keeps the value, because the input is uncontrolled.</li><li>Search terms already live in the URL.</li></ul> |
| **React Router fetcher retry** | **Not as-is** | <ul><li>React Router has no built-in retry, and fetcher errors bypass `fetcher.data` and reach boundaries (§1a mechanism 2). So "retry" can't be bolted on.</li><li>Instead, use a small `fetch` wrapper with `try`/`catch` where a failure must stay local (newsletter, recently viewed, settings).</li><li>For "Load more", optionally use a route `clientLoader` that wraps `serverLoader()` and turns a failed `?after=` request into data *(inferred: prototype it, and check the generated route types)*.</li></ul> |
| **Service worker + Background Sync** | **No** | <ul><li>Background Sync is Chromium-only *(inferred: Safari, including iOS, and Firefox haven't shipped it)*, so most UK mobile shoppers on iPhone get nothing.</li><li>Its only advantage over the `online` event is replaying after the tab closes. For a cart that's undesirable: we'd change someone's cart while they aren't looking.</li><li>A service worker also brings cache-invalidation risk across deploys, CSP work (`worker-src` falls back to `script-src 'self'`, `hydrogen dist/core/csp/index.mjs:52-60`), and JavaScript-budget cost.</li></ul> |
| **Offline page caching** | **No** | Serving cached product pages offline shows stale prices and stock, which is a trading-standards risk for a shop. The in-app offline banner and in-layout error pages cover client-side navigation. A cached offline page would only help full reloads. |
| **Optimistic UI with rollback** | **Already there for the cart** (Hydrogen) and `/settings` (`design.ts:371-382`) | Keep it. The gap is *explaining* the rollback, and remembering the change. |
| **Online/offline banner announced to screen readers** | **Yes** | One persistent `role="status"` region, polite, with no focus movement. Details in §1c. |

### 1c. Recommended design

#### Phase 1: fail softly (no persistence), about 2–3 days

> **Status (2026-12-03):** 3 is done, and 4 except `/settings`. 2 was done earlier, as
> `missingRecordResponse` (`lib/missing-record.ts`). Checked in a browser with forced loader errors and
> offline mode.
>
> - **3, error boundaries.** All ten page routes re-export `RouteErrorBoundary`. It tells "not found",
>   "offline" and "unavailable" apart (`lib/route-error.ts`). Try again is a link to the current URL: with
>   JavaScript it's a client navigation to the same URL, which re-runs the loaders; without it, a reload.
>   `useRevalidator` isn't used. The root boundary has plain copy, Try again and a home link, both plain `<a>`s.
> - **Found while testing:** offline, a client navigation reached the *root* boundary (no header or footer),
>   even on routes with their own. React Router fetches every loader in one `.data` request, and the root's
>   share of the failure went to the root. So row 12's "inside the layout" was only true for server errors.
>   The root loader now re-runs only after an action (`shouldRevalidate` in `root.tsx`).
> - **4, widgets.** The newsletter was done earlier. Recently viewed: the loader returns an empty list when the
>   Storefront API fails (`lib/recently-viewed.ts`), and the product page fetches it with a plain `fetch`.
>   Load more fetches JSON from `/api/products/<page path>` with a plain `fetch`. A failure stays next to the
>   button, and the products already shown stay. A plain `fetch` of a resource route does get JSON: React
>   Router answers a returned object with `Response.json`.
> - **Not done:** design changes still save through a fetcher. On `/settings` a failed save shows its error
>   page inside the layout, with Try again. The announcement bar's "Reset to store defaults" uses the same
>   fetcher on every page: offline, on a page that hasn't loaded `/settings` yet, React Router reloads to
>   fetch that route's code, so the browser shows its own offline page. Items 1, 5 and 6 are still to do.

1. **`app/lib/network-errors.ts`** (pure, tested).
   - `classifyFailure(error: unknown): "offline" | "timeout" | "server" | "rejected" | "unknown"`. It recognises:
     - `TypeError` fetch failures ("Failed to fetch", "Load failed", "NetworkError when attempting…") together
       with `navigator.onLine`;
     - `DOMException` `TimeoutError`, while ignoring `AbortError`;
     - `CartNetworkError.status`, `StorefrontApiError.status`, `StorefrontTimeoutError`, and `Response` status.
   - `failureMessage(kind, action)` returns UK-English copy. For example: "You're offline. Nothing has
     changed in your cart. Try again when you're back online."
2. **`app/lib/storefront-errors.ts`** (pure, tested). `requireData(result, pick)`:
   - throws `new Response("Temporarily unavailable", { status: 503 })` when `result.errors` is set;
   - throws a 404 only when data came back and the resource is `null`.
   - Use it in `product.tsx:243-247`, `collection.ts:106-108` and `page.tsx:37-38`. That stops Shopify errors
     appearing as "Page not found", and stops pointless redirect lookups.
3. **Error boundaries.**
   - Add `RouteErrorBoundary` to the six routes that lack one. That's the existing known gap, ENGINEERING.md:438.
   - Give it three variants: not found, offline ("You're offline…") and unavailable ("We couldn't reach the
     shop just now…").
   - Add a **Try again** button that re-runs the loaders with `useRevalidator().revalidate()`
     *(inferred: confirm it retries the failed navigation; else use `navigate(0)`)*.
   - In the root `ErrorBoundary`, add Try again and a plain `<a href="/">` home link.
4. **Keep widget failures local.**
   - **Newsletter, recently viewed, settings:** swap `useFetcher` for a small hook (`useSafeFetch` in
     `app/lib/safe-fetch.ts`) that calls `fetch` inside `try`/`catch` and returns
     `{ state, data, failure }`. *(Inferred: a plain `fetch` to a resource route gets JSON for a `data()`
     result. Confirm, or return `Response.json` from those two routes.)*
     - The newsletter keeps the typed email and shows the failure in its existing status paragraph, switched to
       `role="alert"` for errors.
     - **It never resubmits by itself.**
   - **Recently viewed:** catch `StorefrontApiError` in the loader too (`api.recently-viewed.ts:35`) and return
     `{ products: [] }`. Then a Shopify blip just hides the row.
   - **Load more:** at minimum, the improved boundary plus an `if (!navigator.onLine)` check that shows
     "You're offline" next to the button instead of fetching. Optionally, use the `clientLoader` wrap from §1b.
5. **Cart messages.**
   - Render `CartErrorBanner` on `/cart` too (export it from `CartDrawer.tsx`).
   - Map `errors.network` messages through `failureMessage`, so shoppers never see "Failed to fetch".
   - Make the cart status region say "Couldn't update your cart" when a pending change ends in a network error
     (`CartDrawer.tsx:51-65`).
   - When Standard Actions failed to load (rows 1–2), detect `window.Shopify?.actions?.updateCart` missing at
     submit and show the offline/unavailable message. *(Inferred: needs a `beforeSubmit` check, because
     Hydrogen swallows the rejection.)*
6. **`app/components/ConnectionStatus.tsx`**, mounted once in `App`.
   - `useSyncExternalStore` over `online`/`offline` events.
   - A thin bar that says "You're offline. Your cart is saved, and we'll send changes when you're back." When
     the connection returns, it says "Back online" for 5 s.

#### Phase 2: remember failed cart changes, about 3–4 days (including a half-day spike)

The idea is a **write-ahead log** of cart intents in `localStorage`, plus **reconciliation against the live
cart**:

- Every cart submit records its intent before it's sent.
- An entry leaves the log when the live cart shows it's been applied, or when Shopify rejected it with a user
  error.
- If the transport failed (offline, timeout or 5xx), the entry stays, and is replayed on reconnect after a
  check against the live cart.

Because every replay re-checks the live cart first, it doesn't matter if we sometimes can't tell which of two
concurrent requests failed. Any intent that already landed is skipped.

**Files**

- **`app/lib/offline-queue.ts`** (pure; `Storage` and `now()` are injected; every storage call is wrapped in
  `try`/`catch` for private mode and full storage):
  - `type CartIntent = { id; kind: "add" | "set"; merchandiseId; lineId?; quantity; baselineQty; unitPrice?; cartId; title; createdAt; attempts }`.
    Product titles and IDs only. **No personal data.**
  - `readQueue`, `record`, `remove`, `prune`.
    - Key `pawven:pending-cart:v1`.
    - Capped at 10 entries, with a 24 h time-to-live.
    - Several `set` entries for one line collapse to the last one.
    - Corrupt JSON reads as an empty queue.
  - `reconcile(intent, liveCart, now)` returns `"apply" | "already-applied" | "line-gone" | "ask" | "expired"`,
    plus the delta to apply.
- **`app/components/PendingCartChanges.tsx`**, inside `CartProvider` in `App`:
  - records intents through `formProps({ beforeSubmit })`;
  - watches cart state (`pending`, `errors.network`/`networkUpdatedAt`, `errors.lines`/`linesUpdatedAt`, from
    `dist/core/cart/state.mjs:31-47`);
  - runs replay;
  - renders the "1 change waiting to send" row in the drawer and on `/cart`.
- **Replay goes through Hydrogen's own form path.** Use a hidden `<form {...formProps()}>` with `register()`ed
  fields, submitted with `form.requestSubmit(button)`. The store requires a real submitter
  (`cart.mjs:1560-1567`). This keeps optimistic UI, analytics and error projection identical to a click.
  *(Inferred. The half-day spike proves this, and the correlation via error timestamps, before the rest is
  built.)*

**Reconciliation rules**

These live in `reconcile()`. First call `useCartActions().refresh()` (`hydrogen dist/react/cart.mjs:159-161`)
to load the live cart. The cart fragment has `id`, `updatedAt`, line quantities and `amountPerQuantity`
(`dist/core/cart/queries.mjs:10`). `findCartLineByMerchandiseId` is exported by Hydrogen.

| Intent | Live cart shows | Result |
| --- | --- | --- |
| `add` (relative: `cartLinesAdd` adds) | quantity of that variant ≥ `baselineQty + quantity` | `already-applied`: the original request did reach Shopify, so drop it and announce "already in your cart" |
| `add` | less than that | Apply the **difference**, `baselineQty + quantity − liveQty`. That's safe if another tab changed the cart, or if replay runs twice. |
| `set` (absolute: increase, decrease, remove and set are all absolute, `cart.mjs:1568-1596`) | the line is gone | Drop it. If the target wasn't 0, tell the shopper. |
| `set` | live quantity already equals the target | `already-applied` |
| any | the cart ID differs from `intent.cartId` (checked out elsewhere, or the cookie expired) | `set`: drop. `add`: **ask**, because the baseline is meaningless. |
| any | the intent is older than 30 min | **ask**: "While you were offline you tried to add *Harness*. Add it now?" with *Add* and *Discard* buttons |
| any | the intent is older than 24 h | expire it silently |

After an apply:

- **Rejected by Shopify** (sold out, limited stock, variant removed): Hydrogen already shows the message from
  the response's user errors. Drop the intent.
- **Price changed** (`amountPerQuantity` differs from the stored `unitPrice`): say so, for example "Price is now
  £24.00".
- **Transport failed again:** increment `attempts`. After 3 attempts, switch to "ask".

**Concurrency**

Wrap replay in `navigator.locks.request("pawven:cart-replay", { ifAvailable: true }, …)` so only one tab
replays at a time *(inferred support: Chrome, Firefox and Safari 15.4+)*. Where locks aren't available, the
live-cart check before each apply is the safety net. Replay runs entries one at a time, in order.

**Which actions get it**

| Action | Treatment |
| --- | --- |
| Add to cart (product page, quick add) | **Queue.** Phase 2 adds the "we'll add this when you're back" message. |
| Quantity, remove | **Queue.** |
| Newsletter | **Never queue or replay.** Consent must be explicit and current (UK GDPR / PECR, ENGINEERING.md §8). Keep the input value; the shopper presses Subscribe again. |
| `/settings` | Phase 1 only. It's a staff testing page, removed before launch. |
| Search, Load more, recently viewed, navigation | Phase 1 only. Their state is in the URL, or is re-fetchable. |

**Testing (`node:test`, following `__test__/root-layout.test.ts` and ENGINEERING.md:288-289)**

- `__test__/network-errors.test.ts`. Table-driven cases:
  - the three browser `TypeError` messages, with `onLine` true and false;
  - `TimeoutError`, and `AbortError` (ignored);
  - `CartNetworkError(502)`;
  - `StorefrontApiError` with and without a status;
  - `Response` 404 and 503.
- `__test__/storefront-errors.test.ts`: `requireData` throws 503 on `errors`, 404 on `null`, and passes data
  through.
- `__test__/offline-queue.test.ts`, with a `Map`-backed fake `Storage` and a throwing one:
  - record, collapse, the cap of 10, time-to-live pruning;
  - corrupt JSON;
  - `setItem` throwing (storage full or private mode);
  - the whole reconciliation table above, including "apply the difference" and the changed-cart-ID case.
- **Recently viewed.** `api.recently-viewed.ts` imports a `.tsx` fragment, so Node can't load it under
  `node:test`. Put the catch in a small `lib` helper that takes the `graphql` function, and test that.
- **Manual checks, recorded in the PR:**
  - Chrome DevTools **Offline** and **Slow 3G** on product, collection, `/cart`, the drawer and the footer
    newsletter.
  - iPhone Safari with Wi-Fi off mid-session.
  - Block `cdn.shopify.com/storefront/standard-actions.js` in DevTools (rows 1–2).
  - Stop the dev server mid-session to simulate a 5xx.
  - Two tabs open, with replay racing.

**Accessibility requirements (WCAG 2.2 AA, ENGINEERING.md §6)**

- **Live regions.**
  - Use exactly **one** connection `role="status"` region, rendered always and empty when online.
  - Use `role="alert"` only for a failure caused by the shopper's own action, placed next to that control
    (as `product.tsx:767` and `CartDrawer.tsx:22` already do).
  - Announce replay results through the existing cart status region (`CartDrawer.tsx:294-302`). Don't add a
    competing one.
- **Focus.**
  - Never move focus on connection changes or replay.
  - "Try again", *Add* and *Discard* are real `<button>`s. Their names start with their visible text, for
    example "Add Y-Front Harness now".
  - After *Discard* removes a row, move focus as `CartDrawer.tsx:98-117` does.
- **Don't disable controls because the shopper is offline.** Let them press, then explain and queue. Never
  `disabled` a focused button: use `aria-disabled` (ENGINEERING.md:227-228).
- **Visual.**
  - State is shown in text, not colour alone ("Waiting to send").
  - The banner reflows at 320 px.
  - Any slide-in respects `motion-safe:`.

**What not to build**

- A server database, or a Docker Postgres, for carts or "progress".
- A full local copy of the cart or catalogue, or IndexedDB.
- A service worker, Background Sync or offline page caching.
- Automatic newsletter re-submission, or storing typed emails.
- Persistence for `/settings`.
- Blanket retry loops in the worker or client. Retries happen once per reconnect trigger, with reconciliation.
- Disabling the site, or its buttons, while offline.

**Effort**

| Work | Estimate |
| --- | --- |
| Phase 1 | 2–3 days |
| Phase 2 | 3–4 days, including the spike |
| Accessibility and screen-reader passes | about 1 day across both |
| **Total** | **about 1½ weeks**, in two PRs into `staging` |

---

## 2. Staging environment and "staging database"

### 2a. Oxygen environments today and how staging gets one

**Today** (from the read-only `npx shopify hydrogen env list`):

```text
Production (handle: production, branch: main)   https://petstore-b73148dd876992de224a.o2.myshopify.dev
Preview    (handle: preview)
```

There's no Staging environment yet.

**How a push to `staging` deploys:**

1. `.github/workflows/oxygen-deployment-1000186713.yml:5-8` deploys pushes to `main` and `staging` with
   `npx shopify hydrogen deploy --assets-dir dist/client --worker-dir dist/server` (`:45`).
2. With no `--env` or `--preview`, the CLI tags the deployment with the git branch: `environmentTag || branch`,
   in `@shopify/cli` `dist/chunk-J3PS4JF2.js`, function `ys`.
3. Oxygen routes a deployment to the environment bound to that branch. Branches with no environment go to
   **Preview** *(docs)*.

So `staging` deploys currently land in Preview, as the workflow comment says (`:2-4`). Once an environment is
bound to `staging`, the same workflow fills it with no change. In CI the CLI rejects `--env`; `--env-branch` is
the explicit form if ever wanted *(docs)*.

**How environments work** *(docs: shopify.dev "Manage Oxygen environments and variables")*:

- **Branch binding.** Production follows the default branch. Each custom environment is bound to one branch.
  Preview takes everything else.
- **Variables.** Each environment has its own values (up to 110). A variable is edited once and given
  per-environment values.
- **Deployments are immutable.** After changing a variable, redeploy that environment.
- **Visibility.** Environments are private by default: viewers must be logged in to the store admin, and
  private URLs load more slowly.
  - Public environments are limited by plan. The store is on **Basic, which allows 1 public environment**
    (production uses it), so **Staging will be private**.
  - Individual deployments can get a shareable link for people without a login.
  - For CI end-to-end tests, `hydrogen deploy --auth-bypass-token` gives a token valid for up to 12 h. It works
    on `*.myshopify.dev` URLs only.

**What the CLI can and can't do** (checked with `--help` on 4.8.1):

| Task | Who |
| --- | --- |
| List environments | CLI: `hydrogen env list` |
| Pull an environment's variables to `.env` | CLI: `hydrogen env pull --env <handle>` |
| Push variables | CLI: `hydrogen env push --env <handle> [--dry-run]`. A write, so the owner runs it. |
| Deploy to a branch's environment, or make an auth-bypass token | CLI: `hydrogen deploy` |
| **Create, rename or delete an environment; bind a branch; set public/private; make a shareable link** | **Shopify admin only.** The `env` topic has only `list`, `pull` and `push`. |

### 2b. The "staging database" question

The repo has **no database**. The catalogue, cart, customers, content (metaobjects `pawven_homepage`,
`pawven_tile`, `pawven_design`, `pawven_faq`), menus and policies all live in Shopify. So "staging's database"
means "which Shopify store staging reads".

| | 1. Same production store | 2. Separate Shopify development store | 3. Docker Postgres, spun up and torn down |
| --- | --- | --- | --- |
| **Cost and effort** | Nothing beyond the admin steps below | High. Recreate the metaobject and metafield definitions, menus, tag-driven smart collections, pages and policies, the Hydrogen storefront, Customer Account API, the Hydrogen publication, a second deployment token and workflow. Then keep them in sync, with no built-in sync. | Low to set up, but it holds nothing |
| **Real catalogue** | Yes, exactly what customers see | Probably not. Shopify Collective imports are supplier-linked and may not be importable into a development store *(inferred)*, so staging would test a different catalogue. | n/a |
| **Risks** | <ul><li>Real orders, if someone checks out.</li><li>Real customer records, if the newsletter or sign-up runs.</li><li>Staging traffic in Shopify analytics *(inferred)*.</li><li>Content edits in admin are live in production at once: there's no per-environment content.</li></ul> | <ul><li>Drift: staging passes while production differs.</li><li>Development stores get 0 public environments *(docs)*.</li></ul> | None, and no benefit |
| **Can test checkout end to end** | No, not safely. A live store can't use test payments without affecting real customers *(inferred)*. | Yes, with test or Bogus payments | No |

**Does option 3 add value today?** No.

- There's no schema, no server code that reads or writes a database, and nothing to migrate or seed.
- Oxygen workers can't reach a container on a laptop or a CI runner.
- The offline design in §1 doesn't need a server store either (§1b).

It *would* add value the day the repo gets data of its own that Shopify or an app doesn't hold. For example:

- wish lists for logged-out shoppers across devices;
- rate-limit counters for the newsletter endpoint (ENGINEERING.md:319);
- custom back-in-stock alerts or Q&A.

That data would live in a hosted Postgres reached from the worker over HTTP *(inferred: Oxygen workers need an
HTTP or serverless driver, not a raw TCP one)*. At that point, CI would spin up a Postgres service container or
a per-PR database branch for migration tests, and the Staging environment would get its own database URL as a
per-environment variable. Revisit then.

**Recommendation: option 1, plus safeguards.** Move to option 2 only when we customise checkout (Checkout UI
extensions, Functions, payment or shipping rules) and must test real checkout end to end.

### 2c. Exact human steps in Shopify admin

**1. Create the Staging environment.**

- Go to Shopify admin › **Sales channels › Hydrogen › PetStore › Storefront settings › Environments and
  variables › Add environment**.
- **Branch:** `staging`. **Name:** `Staging`. **URL privacy:** Private.
- **Copy environment variables from:** Production. Save.

**2. Check the variables Staging got.** On the same page, under *Custom variables*:

- If `PRIVATE_ADMIN_API_TOKEN` exists, edit it and **untick Staging**. Staging must never write to customers.
  Without the token, the newsletter already answers "Sign-up isn't available just yet"
  (`api.newsletter.ts:69-75`).
- Add `APP_ENV` = `staging`, ticked for **Staging only**. It's used by the safeguards PR below.
- The read-only Storefront, Customer Account and `SHOP_ID` variables are set by Shopify *(docs)*.

**3. Customer Account API.** In the storefront's **Customer Account API › Application setup**, check whether the
Staging URL is listed. If not, add:

- **Callback URI:** `https://<staging-host>/account/authorize`
- **JavaScript origin:** `https://<staging-host>`
- **Logout URI:** `https://<staging-host>`

*(Inferred: Shopify may add Oxygen URLs automatically. Check first.)*

**4. Deploy into it.** Push to `staging`, or run the deploy workflow with *Run workflow* on `staging`.
Deployments are immutable, so this step is also needed after any variable change.

**5. Verify.**

- `npx shopify hydrogen env list` now shows `Staging (handle: …, branch: staging)` with its URL.
- Open the URL while logged in to admin.
- To test on a phone, log in to admin there, or create a **shareable link** from that deployment's page.

**6. Access.** Testers need a staff account on the store, or a shareable link. Staff seats are limited by plan:
check *Settings › Users*.

The steps above are for a person in Shopify admin. Changing Oxygen settings or the deploy workflow needs the
owner's approval (ENGINEERING.md:76).

### 2d. Safeguards for option 1 (one small PR into `staging`)

All of these sit behind `APP_ENV === "staging"`:

> **Status (2026-12-03):** 1 to 5 and 7 are done. 6 is a working practice, not code.
>
> - `isStaging` is in `lib/env.ts` (#16), and the root loader passes `staging` to the client.
> - The newsletter guard is in `lib/newsletter.server.ts` (#16).
> - `X-Robots-Tag` is set in `server.ts`, so it covers every response the worker sends, including redirects and
>   errors. The staging robots body is in `lib/staging.ts`.
> - No checkout: the cart drawer, `/cart` and the product page show "Checkout is turned off on staging." in
>   place of the Checkout link and the Shop Pay buttons (`components/StagingNotices.tsx`). The root middleware
>   also answers `/checkout`, cart permalinks (`/cart/<id>:<qty>`) and buy links (`/buy/…`) with a 403, instead
>   of Hydrogen's redirect into checkout (`isCheckoutRedirectPath` in `lib/staging.ts`).
> - The banner, "Staging: not the live shop", sits above the announcement bar on every page.
>
> **This guards against accidents. It doesn't enforce anything.** The cart's `checkoutUrl` still comes from the
> Storefront API, so a tester could still reach Shopify's checkout from Shopify's own URLs. A signed-in tester
> can also open an order's status page from `/account`, which is Shopify's, and may offer "Buy again". Test
> checkout on production, as item 3 says.
>
> None of it takes effect until `APP_ENV=staging` is set on the Staging environment (§2c).

1. **Env.** Add `APP_ENV?: string` to `Env` (`app/lib/env.ts:3-14`) and an `isStaging(env)` helper. The root
   loader passes `isStaging` to the client.
2. **No indexing.**
   - Add `X-Robots-Tag: noindex, nofollow` to every response in the root middleware (`root.tsx:74-88`).
   - Make `robots.ts` return `Disallow: /` on staging.
   - This is defence in depth: the environment is private anyway, but it might be made public later.
3. **No checkout.** On staging, replace the Checkout link and the Shop Pay buttons (`CartDrawer.tsx`,
   `routes/cart.tsx`, `routes/product.tsx`) with "Checkout is turned off on staging". Carts can still be
   created; that's harmless.
   - Test checkout on production after a release, with a low-value order that's then refunded, or a staff-only
     discount *(inferred practice)*.
4. **No newsletter writes.** `api.newsletter.ts` returns `{ ok: false, message: "Sign-up is turned off on
   staging." }` before calling the Admin API. That's a second lock on top of removing the token in admin
   step 2.
5. **Visible banner.** A banner shows "Staging: not the live shop", so screenshots and testers can't
   mistake it for production. It sits above `AnnouncementBar`, so it stays up while a design preview
   replaces the announcements.
6. **Content edits are shared.** Admin changes to metaobjects and menus appear in production immediately.
   Preview content changes in admin *before* saving. If that becomes painful, have staging read
   staging-specific entries (for example metaobject handle `home-staging`) behind the same flag.
7. **Tests.** Unit-test `isStaging`, the robots body, the newsletter short-circuit (move the guard into
   `lib`) and the checkout path guard. `__test__/staging.test.ts` checks the guard's paths against
   Hydrogen's own `handleShopifyRoutes`. It fails if Hydrogen stops redirecting a listed path, or starts
   redirecting a listed near miss; a pattern widened to some other path would pass, so recheck the patterns
   in `lib/staging.ts` when Hydrogen is upgraded. Add a
   line to ENGINEERING.md §1 pointing at this section.

Customer sign-in on staging uses real customer accounts. That's acceptable, because only staff can reach a
private environment.

---

## Verification notes

**Read in code:**

- this repo at `staging` `a09cda2`;
- Hydrogen 2026.10.3: cart store, server handlers, cookie, predictive search, CSP, Shopify scripts, storefront
  client;
- React Router 7.15.1: fetcher errors, boundaries, route-module reload;
- Shopify CLI 4.8.1: the deploy environment tag.

**Ran:** `shopify hydrogen deploy --help`, `env --help`, `env list --help`, `env pull --help`, `env push --help`,
and `env list`. All are read-only.

**Not run:**

- the app;
- any offline or 5xx reproduction in a browser;
- any Shopify admin change.

**Inferred** (marked in place):

- exact browser error strings;
- browser support for Background Sync and Web Locks;
- Safari storage eviction;
- plain-`fetch` JSON from resource routes;
- `revalidate()` retrying a failed navigation;
- the Collective import limits and test-payment limits;
- Customer Account API URL auto-registration;
- staging traffic appearing in analytics.
