# Engineering standards: Skye & Yogi storefront

How we plan, build, check, test, review, ship, and what the code must look like.
Every person and every AI agent follows this before any change, review, PR or merge.
If a request conflicts with a rule here, say so before you start, not after.

"Must" and "never" are hard rules. Anything not done must be stated in the PR.

---

## 1. Project at a glance

| | |
| --- | --- |
| What | Skye & Yogi, a premium dogs and cats lifestyle shop. Catalogue is Shopify Collective imports only |
| Stack | Hydrogen 2026.10 (a library) + React Router 7 framework mode (SSR), React 19, TypeScript strict, Tailwind 4, gql.tada-typed GraphQL |
| Runtime | Shopify Oxygen workers (`server.ts`). Node `^22.18 \|\| ^24` locally (the tests need 22.18+). The Checks workflow uses Node 22; the deploy job builds on the current LTS |
| Store | `isav7f-d5.myshopify.com`, Oxygen storefront `1000186713` |
| Repo | `waypointgroup27-ctrl/petStore`, public; default branch `staging`, production branch `main`. Package manager: npm (`package-lock.json`) |

**Folders**

| Path | What lives there |
| --- | --- |
| `app/root.tsx` | Middleware (storefront client, customer account, session) and the root loader (cart, layout) |
| `app/routes.ts` | Route registry. Every route must be registered here |
| `app/routes/*.tsx` | One file per page. Each owns its `loader`/`action`/`meta` and its GraphQL. Resource routes are `api.*.ts` |
| `app/lib/*.ts` | Data and helpers (kebab-case). Shared loaders, e.g. `collection.ts`. Server-only modules end in `.server.ts` |
| `app/components/*.tsx` | UI components (PascalCase, named exports). GraphQL fragments live with the component that renders them |
| `app/app.css`, `app/tokens.css` | Tailwind, the brand layer (colours, fonts, radius), focus rings |
| `__test__/*.test.ts` | Tests (`node:test`) |
| `scripts/` | `check.mjs` (everything CI runs), `a11y-check.mjs` and `a11y-keyboard.mjs` (automated accessibility), `shop-flows.mjs` (filter and Load more, and the checkout hand-off, in a browser), `nvda/` and `voiceover/` (the scripted NVDA and VoiceOver runs, docs/accessibility.md §6.3 and §6.4) |
| `.claude/skills/` | Project skills (see §10) |

Content (homepage, menus, product copy, design defaults) lives in Shopify admin, not code.
See the "Where content lives" table in `README.md`. Collections are driven by product tags.

**Commands**

| Command | Does |
| --- | --- |
| `npm install` | Install (CI uses `npm ci`) |
| `npx shopify hydrogen env pull` | Pull the store's env into `.env` (gitignored). Never commit or print it |
| `npm run dev` | Dev server at http://localhost:5173 against the real store |
| `npm test` | All tests. One file: `node --test __test__/<name>.test.ts` |
| `npm run check` | Formatting, lint, route types, `tsc`, tests, production build, GraphQL validation. **Run before every push** |
| `npm run format` | Format every file with Prettier (`prettier.config.js`). `npm run format:check` only checks |
| `npm run lint` | ESLint (`eslint.config.js`): JavaScript, TypeScript, React hooks and jsx-a11y accessibility rules |
| `npm run a11y` | Automated accessibility checks against a running app (start `npm run dev` first): the page checks, then the keyboard and announcement flows |
| `npm run usage` | Checks against a running app that everything a shopper can use has a name to be counted under (docs/usage.md). `-- --list` prints them all |
| `npm run flows` | Browser checks of the paths that cross several parts of the shop, against a running app: filter then Load more, the checkout hand-off, the account page and the Content-Security-Policy (§7) |
| `npm run build` / `npm run preview` | Production build / build and serve it locally |

`npm run check` validates every GraphQL query against the Storefront and Customer Account schemas;
`tsc` does not catch an unknown field. On Windows, `npm run typecheck`'s last step (`hydrogen gql check`)
fails with "fetch failed" (an upstream path bug), so use `npm run check` there. It runs the same validation a different way.

After cloning, run `git config blame.ignoreRevsFile .git-blame-ignore-revs` so `git blame` skips the bulk Prettier
reformat. Add any future reformat-only commit to that file, using its SHA as merged on `staging`.

**What deploys where**

Work flows **feature branch → `staging` → `main`**. `staging` is the default branch.

| Branch | Deploys to | How code gets in |
| --- | --- | --- |
| `main` | Production | Only a PR from `staging` (one batched release), with every check green |
| `staging` | The Oxygen environment bound to `staging` (a private preview until a "Staging" environment exists in Shopify admin) | PRs from feature branches, with "Typecheck, test, build" green |
| feature branches | Nothing (test locally with `npm run dev`) | Your commits |

- `.github/workflows/oxygen-deployment-1000186713.yml` deploys pushes to `main` and `staging` only.
- `.github/workflows/nvda.yml` ("Screen reader (NVDA)") runs `scripts/nvda/flows.mjs` on a Windows runner: by hand before a release,
  and on PRs that change the NVDA script. It isn't a required check.
- `.github/workflows/voiceover.yml` ("Screen reader (VoiceOver)") runs `scripts/voiceover/flows.mjs` with WebKit on a macOS runner,
  the same way. It isn't a required check either.
- `.github/workflows/checks.yml` runs on PRs:
  - "Typecheck, test, build" (`npm run check`) on every PR.
  - On PRs into `main`, it also runs "Main accepts staging only" and "Accessibility". The Accessibility job runs `npm run a11y` against a dev server, using the Storefront API secrets stored in GitHub.
  - The accessibility job runs only on the release PR to keep CI time down. Run `npm run a11y` locally before you open a UI PR into `staging`.
- **Branch protection:**
  - Both branches require a PR and green checks.
  - Neither can be force-pushed or deleted.
  - The rules apply to admins too.
  - Merged feature branches are deleted automatically.
- Staging reads the **same Shopify store** as production; there is no separate database.
  Don't place real orders or sign up real emails from staging. With `APP_ENV=staging` set on that environment,
  `isStaging(env)` (`lib/env.ts`) turns on the safeguards:
  - `noindex` and a block-all robots.txt (`lib/staging.ts`, `server.ts`);
  - no newsletter sign-ups: the footer form sends nothing (`components/NewsletterForm.tsx`);
  - no checkout buttons, and a 403 for this site's checkout redirects (`/checkout`, `/cart/<id>:<qty>`, `/buy/…`);
  - a "Staging: not the live shop" banner on every page (`components/StagingNotices.tsx`).

  Components read the flag with `useIsStaging()` (`lib/staging.ts`). These guard against accidents. They don't
  stop someone who goes to Shopify's checkout URL directly, so test checkout on production. Status and the rest
  of the plan: `docs/resilience-and-staging.md` §2d.
- Never edit the deploy workflow, branch protection or Oxygen settings without the owner's explicit approval.

---

## 2. Workflow for every change

**Before**
- Read this file, then the code you will touch **and its callers** (`grep` the export name).
- Look for an existing helper before writing one. Common ones:
  - Images: `imageAtWidth`, `imageSrcSet` and `fixedWidthImage` (`lib/image.ts`).
  - Storefront API caching: the strategies in `lib/storefront-cache.ts` (see §9).
  - Money: `formatPrice` and `salePercent` (`lib/money.ts`).
  - An option's name as shoppers see it ("Size", "Colour"): `optionLabel` (`lib/option-label.ts`).
  - Dialogs: `openDialog` and `closeDialog` (`lib/cart-drawer.ts`), with `lightDismiss` (`lib/light-dismiss.ts`) on the `<dialog>` so a press outside closes it. Sheets that rise from the bottom: `components/BottomSheet.tsx`.
  - Rows of product cards that scroll sideways: `components/ProductCarousel.tsx`.
  - Screen-reader announcements: `announce` (`lib/live-announcer.ts`). It speaks from inside the open dialog. Cart changes go through `recordCartChange` (`lib/cart-announcements.ts`).
  - Page titles, descriptions, canonical links and sharing tags: `pageMeta` (`lib/seo.ts`). Structured data:
    `components/JsonLd.tsx`. A product's is built in `lib/structured-data.ts`, which Google's product list
    (`lib/product-list.ts`) shares.
  - Merchant HTML as plain text: `textFromHtml` (`lib/html-text.ts`), or `summariseHtml` (`lib/summary.ts`) for its
    first words. Call them in a loader. Don't use Shopify's plain `description`: it runs headings into the text.
  - Menus: `normalizeMenu` and `findMenuBranch` (`lib/menu.ts`).
  - Not found: `missingRecordResponse` (`lib/missing-record.ts`) and `RouteErrorBoundary` (`components/NotFound.tsx`).
- For anything bigger than a one-file fix, write the plan first: the files, the approach, how you'll verify it.
- If the change needs Shopify admin data (metaobject fields, menus, tags), check that the data exists before coding against it.

**During**
- Small, focused commits. Follow the patterns in §4. No drive-by refactors or unrelated formatting.
- Never add demo, mock or placeholder products or content to the store.

**Self-check loop.** Repeat this after every step. Read your own diff as a hostile reviewer and ask:
- What breaks, and who else calls this?
- Edge cases in this shop:
  - empty collection, empty cart
  - sold-out variant, single-variant product
  - product with no images or no alt text
  - very long Collective product titles
  - a blank metaobject or metafield in admin
  - logged out
  - slow network or JavaScript not yet loaded
  - 320px width
  - text on a dark surface or a photo (footer, the Full-bleed hero, collection tiles)
- What did I assume without checking? Check it now.

**Verify**
- `npm run check` passes: formatting, lint, types, tests, build and GraphQL. If formatting fails, run `npm run format`.
- Run the app and use the change for real, on desktop and at 390px.
- UI changes: `npm run a11y` passes, plus the manual keyboard and screen-reader checks in §6.
  Check the dark surfaces too: the footer and text over photos.
- Every bug fix gets a regression test that fails without the fix (where §7 makes that possible).

**Done means** checks green, behaviour seen working, accessibility checked, docs updated if behaviour
or workflow changed (`README.md`, this file). Anything you couldn't do goes in the PR's "Not verified".
Never write "tested" for something you didn't run.

---

## 3. Pull requests and merging

- **Branch:** `<type>/<short-kebab-description>` off `staging`, where type is one of `feat`, `fix`, `a11y`, `perf`, `chore`, `ci`, `deps` or `docs`.
  Open the PR into `staging`. Branch protection blocks direct pushes to `staging` and `main`.
- **Releases:** when `staging` has been checked on its deployment, open one PR from `staging` into `main`
  titled "Release: <short summary>". Merge it with a **merge commit**, never squash, so `staging` and `main` keep the same history.
  Feature PRs into `staging` are **squash-merged**.
- **Commits** (match `git log`):
  - Subject: imperative, sentence case, no prefix, about 60 characters
    ("Add design settings page and five homepage hero styles").
  - Body: what changed and why in plain English. `- ` bullets are fine. Wrap at about 72 characters.
  - Commits written with an AI agent end with its `Co-Authored-By:` trailer.
- **Pushing:** push and open PRs as `waypointgroup27-ctrl`. If `gh`'s active account differs, prefix commands with
  `GH_TOKEN=$(gh auth token --user waypointgroup27-ctrl)`.
- **PR description:** `.github/pull_request_template.md` fills in automatically. Complete every section:
  - what and why
  - how it was tested (commands and results)
  - screenshots for UI: desktop and mobile
  - the accessibility checks you did
  - risks and rollback
  - anything not verified
- **Before opening:** self-review the full diff (`git diff staging...`). Then run the review skills in §10:
  - always the `code-review` skill
  - `security-review` when the change touches actions, API routes, cookies, redirects, env or customer data
  - the `accessibility` skill and `npm run a11y` for UI changes
- **Before merging into `staging`:** checks are green, every review comment is resolved,
  and the change worked locally. Agents merge into `staging` only when the owner has asked them to.
- **Before releasing to `main`:**
  - Open the staging deployment and use every change in the release there.
  - Two independent reviews of the release diff (`git diff main...staging`) have been done and their findings resolved.
  - All checks are green, including Accessibility.
  - The owner approves. Agents never merge a release unless the owner asks.
- **After a release:**
  - Watch the "Deploy to Oxygen" run on `main` to success.
  - Open the production pages that changed.
  - If something's broken, revert the release merge commit in a PR from `staging` (`git revert -m 1 <merge-sha>`).
    That redeploys the previous state.

---

## 4. Code standards

- **Names:**
  - Components: PascalCase `.tsx` with named exports only.
  - `lib/` files: kebab-case.
  - Route default exports: `<Name>Route` (`ProductRoute`, `CartRoute`).
  - Resource routes: `api.<name>.ts`.
- **Imports:** packages first, then `~/…`, then `./+types/<route>`. Use the `~/` alias for anything outside the current folder.
- **GraphQL:**
  - Write queries with `gql` from `@shopify/hydrogen`, as `SCREAMING_CASE` constants ending `_QUERY` or `_FRAGMENT`.
  - A fragment sits next to the component that renders it (e.g. `ProductCard.tsx`).
  - A page-only query stays in its route. A query shared by routes goes in `lib/`.
  - Fetch only the fields you render.
- **Loaders and actions:**
  - Get the client with `context.get(storefrontClientContext)` and env with `context.get(envContext)` (`lib/storefront.ts`, `lib/env.ts`).
  - Helpers take `Pick<Env, …>`, not the whole env.
  - A query that returns no record throws `missingRecordResponse(record, errors)` (`lib/missing-record.ts`): 404 when
    the record doesn't exist, 503 when the query failed. Never answer a failed query with a 404: search engines drop
    the page. A bad URL parameter, before any query, throws `new Response("Not Found", { status: 404 })`.
  - Page routes re-export `export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";`.
    It renders inside the layout and tells "not found", "offline" and "unavailable" apart
    (`lib/route-error.ts`), with a Try again link to the current URL.
  - `meta` returns `pageMeta({ rootMatch: matches[0], … })` (`lib/seo.ts`), with `path` built from the record's
    handle, never from the requested URL. A description from admin's words is made in the loader
    (`metaDescription` in `lib/meta-description.ts`), so the browser never downloads that code. When the loader threw (`error` is set, or `data` is missing), `meta`
    returns `[]`: the error boundary renders its own `<title>`, and an error page has no canonical link.
  - The root loader doesn't re-run on navigation, only after an action (`shouldRevalidate` in `root.tsx`). Keep it
    that way: if the root's share of a failed request errors, the root boundary replaces the whole layout.
  - Actions return `data<T>()` with an exported result type that the component imports.
    A form that must also work without JavaScript gets a 303 back to its page for a native post (`Accept: text/html`),
    carrying only a fixed outcome key, never what was typed. The newsletter form has no action: a native post goes to
    Postbox, which shows its own page (§12).
- **Errors:**
  - Check GraphQL `errors` and empty `data`. Never render a half-empty page silently.
  - Show the user a clear message. Log server-side without personal data.
  - A part of a page that makes its own request (a widget, a footer form, Load more) must not take the page down
    when that request fails. Use a plain `fetch` in try/catch to an `api.*` route and validate the JSON, as
    "Recently viewed" (`routes/product.tsx`) and `useLoadMore` (`CollectionBrowse.tsx`) do. `NewsletterForm.tsx`
    calls Postbox the same way, and goes by the HTTP status (`readNewsletterAnswer` in `lib/newsletter.ts`).
    A React Router fetcher sends its failures to the route's error boundary, which replaces the page.
- **Types:**
  - No `any`.
  - No `as` casts on external data (request bodies, cookies, API responses). Validate the data instead.
  - Avoid `!`.
  - Read root data with `useRouteLoaderData<typeof rootLoader>`.
- **Design:** the site has one design, in code: colours and fonts in the brand layer of `app/app.css`, the logo in
  `components/Logo.tsx`, the Full-bleed hero in `routes/home.tsx` (see "Brand" in `README.md`). There are no
  switchable schemes, fonts or hero styles; don't add them back without the owner asking.
- **Comments:**
  - Each file starts with a short `//` header: what it does and where its content lives in Shopify admin.
  - Exports get JSDoc.
  - Comments explain *why*, not what.
  - Write UK English in comments and UI copy.
- Never leave dead code, commented-out code, `console.log` debugging, or template leftovers.
- Never hard-code secrets, tokens, store IDs or customer data.

---

## 5. Semantic HTML (no div soup)

- Every page renders inside the root layout: `<header>`, named `<nav>`s, exactly one `<main id="main-content">` and `<footer>`.
- One `<h1>` per page. Headings go in order, never skipping a level. Never pick a heading level for its size; use classes for that.
- `<button>` for actions, `<a>`/`<Link>` for navigation. Never put `onClick` on a `div` or `span`.
- Use real lists for lists, `<ol>` for breadcrumbs (`aria-current="page"` on the last item), and `<table>` with `<th>` for tabular data.
- Every input has a visible `<label>`. Group related controls in `<fieldset>` + `<legend>` (variant pickers, filters).
- Drawers and modals use native `<dialog>` opened with `showModal()` through the helpers in `lib/cart-drawer.ts`.
  Header links must still work without JavaScript. Mobile sub-menus use `<details>`.
- Use a wrapper `div` only for layout, never for something that has a native element.

---

## 6. Accessibility: WCAG 2.2 AA minimum

WCAG 2.2 AA plus three AAA house rules: 2.5.5 Target Size (Enhanced), 2.4.13 Focus Appearance, 2.3.3 Animation from Interactions.
Read [docs/accessibility.md](docs/accessibility.md) before any UI change.

**Keyboard**
- Everything works with Tab, Shift+Tab, Enter, Space, Escape and the arrow keys (the mega menu, and any group of like
  controls marked `data-arrow-group`; docs/accessibility.md §5.10). Tab order follows the visual order. No traps.
- Focus is always visible. The base rule in `app/app.css` gives every focusable element a 2px ring that flips colour on dark
  surfaces (`.bg-surface-inverse`). Never set `outline: none` without an equal replacement.
  Never animate the ring: use `transition-[color,background-color]`, not Tailwind's `transition-colors` or bare
  `transition` (both include `outline-color`).
- Dialogs trap focus, close on Escape, and return focus to the control that opened them.
- Never `disabled` a button while it has focus (e.g. during a pending fetch). Focus drops to `<body>`.
  Use `aria-disabled="true"` and guard the handler.
- After content changes (Load more, removing a cart line), move focus somewhere sensible, as `CartDrawer.tsx` does.
  After a link changes the page, `usePageFocus` (`lib/page-focus.ts`) moves it to the new page's `<h1>`.

**Screen readers**
- Every control has an accessible name, and it starts with the visible text.
- Icon buttons put the label on the button and hide the icon (`Icons.tsx`).
- Never add an `aria-label` that hides useful visible text, such as "Sold out".
- Images:
  - Meaningful images need alt text that describes the image.
  - Decorative images take `alt=""`.
  - Never fall back to the same product title on every gallery slide.
- Announce async results in a live region: cart updates, search counts, form results, variant price changes.
  Use `role="status"`, and `role="alert"` for errors. Never leave a live region that nothing writes to.
- Use ARIA only when native HTML can't do the job, and get it right:
  - `aria-expanded` and `aria-controls` on disclosure buttons
  - no `aria-label` on a plain `span`
  - no `aria-hidden` on anything focusable; use `inert` with it, as the sticky product bar does

**Visual**
- Contrast: 4.5:1 for text and 3:1 for large text, controls and focus rings. The brand layer in `app/app.css` documents the
  palette's targets (7:1 body text, 4.5:1 secondary, 3:1 borders). A colour change must keep them.
- Never use colour alone to show state (sale, sold out, selected).
- Pages work at 200% zoom and at 320px with no horizontal scroll.
- Targets are at least 44×44 CSS px on every breakpoint (2.5.5, a house rule above AA); icon-only buttons are 48×48 with a 24px glyph.
  Grow the hit area with padding or `::after`, never by scaling the icon. Only links inside a sentence are exempt, and even they meet 2.5.8 (24×24).
- Text is never smaller than `0.75rem` (12px at the default font size; Tailwind's `text-xs`), including badges, captions and form fields. A house rule; WCAG sets no minimum.
- Units: `rem` for font sizes, spacing, component and target sizes; `em` for values that follow the text (icon beside text, letter-spacing);
  unitless line-height. `px` only for hairline borders, outlines, shadows, radius and image sizes. No px or bare viewport-unit font sizes.
- Pages work with the browser default font size at 24px (390px wide) and 32px (768px and wider), and with the WCAG 1.4.12 text-spacing overrides.
- **The detailed standard, with the reasons, code patterns and test recipes, is [docs/accessibility.md](docs/accessibility.md).** It is shared by every shop; this one's own parts are in [docs/accessibility-shop.md](docs/accessibility-shop.md).
- Respect `prefers-reduced-motion`: animate with `motion-safe:` classes. The global fallback is in `app/app.css`.

**Testing.** Automated checks are the floor, not proof.
1. `npm run a11y` (with `npm run dev` running) covers 22 page views (desktop and mobile). It runs:
   - axe WCAG 2.2 A/AA and 2.5.3 Label in Name: serious or critical violations fail; best-practice rules only warn
   - structure: one h1, heading order, one `<main>`, named navs, alt attributes, lang, title
   - a keyboard sweep: every tab stop must look visibly different focused than unfocused
   - a 320px reflow check
   - target sizes: a 44×44 hit-tested square on every target (48×48 for icon buttons), including in the open phone menu
   - large text and text spacing: no sideways scroll with the browser font at 24px (390px) and 32px (768px and 1440px), or with the 1.4.12 overrides
   - text size: no visible text or form field under 12px
   - every page linked from the header, footer, `/collections` and `/collections/all` (each collection and product), at 390px and 1440px, for target size and text size
   - keyboard and announcement flows (`a11y-keyboard.mjs`): real key presses through the menus, search, filter and quick add sheets, footer link groups, moving between pages, product page, cart drawer
     and newsletter, checking focus after every key, that announcements come from inside the open dialog, that failures show in
     words, forced colours and reduced motion. See docs/accessibility.md §6.1.

   `KNOWN_NO_FOCUS_RING` in the script lists temporary exceptions, each with a reason and a fix.
   Never add one to get a pass. Fix the issue instead, and remove the entry when it's fixed (the script warns about unused entries).
2. Manual keyboard pass on the page you changed. Unplug the mouse mindset: reach and use every control,
   watch the focus ring, open and close every dialog with the keyboard, and confirm focus returns.
3. Screen reader, before a release and for any change to forms, dialogs, the cart, variant pickers or navigation.
   - **VoiceOver, macOS (Safari):** the "Screen reader (VoiceOver)" workflow runs the main flows with WebKit and records every
     phrase (docs/accessibility.md §6.4). By hand:
     1. Cmd+F5 to start. VO means Ctrl+Option.
     2. VO+U opens the rotor. Check the Headings list (one h1, sensible order), Landmarks (banner, navigation, main, contentinfo) and Links (no "click here", no duplicates without context).
     3. Tab to the variant picker, change a size, and hear the new price.
     4. Activate "Add to cart". Hear the cart update, land in the drawer, then Escape back to the button.
     5. Submit the newsletter form empty, then with an email, and hear the error and the result.
   - **VoiceOver, iOS (Safari):** Settings › Accessibility › VoiceOver. Swipe right through the home, collection and product pages.
     Use the rotor (two-finger twist) for Headings. Double-tap to open the menu, search and cart. Check nothing is read twice or skipped.
   - **NVDA, Windows (Firefox or Chrome):** run `scripts/nvda/flows.mjs` (docs/accessibility.md §6.3). It records
     every phrase NVDA speaks. By hand:
     1. Insert+F7 lists links, headings and landmarks.
     2. H and Shift+H move by heading, D by landmark.
     3. Tab through forms in focus mode.
     4. Repeat the add-to-cart and newsletter flows above.

   Record what you tested, and with which screen reader and browser, in the PR. If you couldn't run one, say so.

---

## 7. Testing

- Tests use `node:test` + `node:assert/strict` in `__test__/*.test.ts`. Node strips the TypeScript types itself, so there's no build step.
- `npm test` runs them all. `node --test __test__/<name>.test.ts` runs one file.
- App code imports `~/…`. Copy the `registerHooks` resolver and dynamic `import()` pattern from `__test__/root-layout.test.ts`.
  Node can't load `.tsx`, so **put testable logic in `app/lib/*.ts`**, not in a component or route file.
  To test a loader that takes a GraphQL fragment from a component (`lib/collections.ts`), import
  `./helpers/app-modules.ts` instead: it resolves `~/` too, and compiles `.tsx` on the way in.
- Mock network calls by stubbing `fetch` or passing a fake `graphql` function (see `storefront.test.ts` and `root-layout.test.ts`).
  Fixtures must match the current query shape. Update them when you change a query.
- `tsc` (in `npm run check`) type-checks `__test__` too. Type a query fixture as the query's result type
  (`RootLayoutQueryResult` in `root-layout.test.ts`) so it can't drift from the query.
- What must have tests:
  - pure logic in `app/lib`: parsing, formatting, cookie and redirect validation, money, menus
  - every `api.*.ts` action, happy path and each error path
  - every bug fix, as a regression test
- There's no component test framework yet. UI behaviour is verified with `npm run a11y`, `npm run flows` and the manual browser checks in §2 and §6.
- `npm run flows` (`scripts/shop-flows.mjs`) needs a running app. CI doesn't run it, so run it before a release, and after a
  change to filters, Load more, the cart, checkout links or the CSP. It reads where checkout leads and never goes
  there, so it can't place an order.
- Signing in needs HTTPS and a real customer, so no browser check covers it. `__test__/customer-account.test.ts` runs
  Hydrogen's real sign-in, callback and log-out handlers as the site sets them up, with Shopify's answers faked.
  After a change to accounts, sign in by hand on the staging deployment too.
- Enough means every branch of the logic you changed is exercised, and the test fails if you revert your change.

---

## 8. Security and privacy

- **Secrets:**
  - Secrets live only in `.env` (gitignored) and Oxygen's env, read through `context.get(envContext)`.
  - `PRIVATE_*` values are server-only. `PUBLIC_*` values reach the browser.
  - A module that touches a secret ends in `.server.ts`.
  - Never print, log or commit a secret, and never paste one into a PR, issue or screenshot.
- **Input:** validate every `action` and `api.*` input at the boundary (type, length, format). Never trust the shape of `FormData` or JSON.
- **Redirects:** only same-origin. Resolve with `new URL(value, request.url)` and compare its `origin` with the request's.
  A regex on the raw string is not enough.
- **Output:**
  - React escapes text.
  - `dangerouslySetInnerHTML` is only for merchant HTML from Shopify (`descriptionHtml`, page and policy bodies), never user input.
  - The CSP (`app/lib/csp.ts`, `entry.server.tsx`) uses a nonce and blocks inline handlers. Never loosen it without review.
    Besides Shopify, scripts may send data to one URL: the newsletter's (`NEWSLETTER_ENDPOINT`).
  - Every response gets HSTS (on HTTPS), `nosniff`, a referrer policy and a permissions policy (`app/lib/security-headers.ts`).
- **Cookies:** `HttpOnly; Secure; SameSite=Lax`, unless client JavaScript must read the cookie. If so, write the reason in a comment.
- **Usage counting** (docs/usage.md) adds up how pages are used, without a cookie, an ID or an IP address, so the law lets it run without asking first.
  That holds only while `/usage-statistics` says what is counted, its switch works and every footer links to it. It is off unless
  `USAGE_ENDPOINT` and `USAGE_KEY` are set in the Hydrogen environment: set them only after the privacy policy mentions it.
- **Personal data:**
  - No emails, names or addresses in logs, analytics, test fixtures or screenshots.
  - Newsletter sign-ups need explicit consent (UK GDPR and PECR). Never re-subscribe someone who unsubscribed.
    Postbox (postbox.help) holds the list and the consent record: the time, the sender's IP and where it came from (our
    referrer policy tells it the site, not the page). So the form posts to it from the browser (`lib/newsletter.ts`).
    Don't relay it through our server, which would record the server's IP.
    A sign-up from `npm run dev` is real.
- **Abuse:** public write endpoints need an Origin check and bot or rate protection. The newsletter's are Postbox's: its
  rate limit, and two honeypot fields (`website`, `company`) whose names must not change.
- **Dependencies:**
  - Never take a release just because it's new. Pick the newest stable version (no alpha, beta, rc, canary or next)
    published 1 to 3 months ago. If nothing falls in that window, leave the package alone.
  - Security exception: if `npm audit` reports a high or critical advisory, upgrade to the earliest version that fixes it,
    however new, and say so in the PR. When a parent package pins the vulnerable version, add an `overrides` entry in
    `package.json` as a `^` floor, and remove it once the parent ships the fix. Current overrides: `cross-spawn`
    (Hydrogen, Shopify CLI), `body-parser` (mini-oxygen), `sharp`, `undici` and `ws` (miniflare).
  - Each major upgrade gets its own PR. `react-router` and `@react-router/dev` always move together to the same version.
    Hydrogen only takes patches of its calendar release (2026.10.x) until we upgrade it on purpose.
  - Framework packages are pinned to exact versions: `@shopify/hydrogen`, `@shopify/cli`, `react-router`, `@react-router/dev`.
  - Dependabot (`.github/dependabot.yml`) runs this weekly: PRs into `staging`, a 30-day cooldown, minor and patch updates
    grouped into one PR. Security updates skip the cooldown. It can't enforce the 3-month limit,
    so check the release date of anything it proposes.
  - Dependabot ignores majors of `react-router`, `@react-router/*`, `typescript`, `graphql` and `@shopify/cli`. Hydrogen
    2026.10 is built against React Router 7, TypeScript 5, GraphQL 16 and Shopify CLI 4, so those majors move only as
    part of a Hydrogen upgrade, in its own PR, after reading Hydrogen's changelog.
  - Before each release, `npm audit --omit=dev` shows no high or critical advisories. GitHub Actions stay pinned to a commit SHA.
- **Claims:** never publish fake reviews, policies, stock levels or delivery promises. Delivery times must match the supplier's real times.

---

## 9. Performance

- **Caching:** every `storefrontClient.graphql()` call passes a `cache` strategy. The client caches nothing without one.
  Use the named strategies in `lib/storefront-cache.ts`, not `Cache.*` directly, so this table stays true.
  "Fresh" is how long an entry is served as is. After that, for the "stale" window, the first request still gets the
  cached copy while Hydrogen refreshes it in the background, and the next request sees the change.

  | Strategy | Fresh, then stale | Used by | Why |
  | --- | --- | --- | --- |
  | `CATALOGUE_CACHE` (`Cache.short()`) | 1 s, then 9 s | product page (`routes/product.tsx`), collection page (`lib/collection.ts`), `/collections` (`lib/collections.ts`), search (`lib/search.ts`), recently viewed (`routes/api.recently-viewed.ts`), quick add (`routes/api.quick-add.ts`), homepage (`routes/home.tsx`), Google's product list (`lib/product-list.ts`) | Price and stock must stay fresh. The homepage query returns product cards as well as the homepage metaobject, so it takes this stricter strategy, not `CONTENT_CACHE` |
  | `CONTENT_CACHE` (`Cache({ maxAge: 60, staleWhileRevalidate: 600 })`) | 60 s, then 10 min | pages (`routes/page.tsx`), sitemap (`lib/sitemap.ts`) | Content merchants edit in admin. An edit reaches shoppers within about a minute |
  | `SHOP_CACHE` (`Cache.long()`) | 1 h, then 23 h | shop settings, menus and the policy list (`ROOT_LAYOUT_QUERY` in `lib/root-layout.ts`), the search panel's photo tiles (`lib/search-tiles.ts`), policy page (`routes/policy.tsx`) | Rarely changes. A menu or policy edit can take up to an hour to show |
  | none | | cart and predictive search (Hydrogen's handlers), customer account (`routes/account.tsx`, Customer Account API), the redirect lookup on a 404 (Hydrogen) | Buyer-specific, or managed by Hydrogen |

  Never cache a query whose answer depends on who asks (a customer access token,
  a cart ID, `buyer` in `@inContext`): give it no strategy.

  **Why nothing leaks between buyers.** Hydrogen's cache key is a SHA-256 hash of the API URL (store domain and API
  version), the request body (the query text and every variable, including the `@inContext` country and language the
  client fills in), and the SDK headers and storefront token, private or public. It leaves out everything that identifies
  the buyer: cookies, the buyer IP, `X-Shopify-UniqueToken`, `X-Shopify-VisitToken`, `Shopify-Storefront-Y` and `-S`,
  and the request group ID. So buyers asking the same query share one entry, which is why only buyer-independent
  queries are cached. On top of that, Hydrogen never stores mutations, results with GraphQL errors, or responses
  marked `Cache-Control: private` or `no-store`. It throws on a `private` strategy, and it strips `Set-Cookie` from
  what it stores, so one buyer's cookies are never replayed to another. `__test__/storefront-cache.test.ts` checks
  this against Hydrogen's real client.

  **Checking it in dev.** Hydrogen 2026.10 has no subrequest profiler under `vite dev`: the Shopify CLI's
  `/subrequest-profiler` listens for an event this version never sends, and mini-oxygen logs only page requests.
  Each `graphql()` result has a `Cache-Status` header instead: `Hydrogen; hit`, `Hydrogen; fwd=uri-miss; stored`,
  or `Hydrogen; fwd=bypass` (not stored). To check a query, log `result.headers.get("cache-status")` for a moment
  and load the page twice. `bypass` on a query you meant to cache almost always means it returned GraphQL errors.
- **Images:**
  - Never put a raw `image.url` in `src`. Use `imageAtWidth` and `imageSrcSet` (`lib/image.ts`) with an accurate `sizes`,
    or `fixedWidthImage` for an image always drawn at one size, such as a thumbnail. Never ask for more than twice the drawn width.
  - In an `object-cover` box, pass the box's aspect (width / height) to those helpers. The CDN then crops to that shape,
    instead of the browser scaling a differently shaped photo up to fill the box, which looks soft.
  - Pass the image's `width` and `height` from the Storefront API to `imageAtWidth` and `imageSrcSet` as `source` too
    (query them). The CDN never enlarges an upload: when a request needs more, even by one pixel, it drops the crop and
    fits the upload inside the box. With `source`, the helpers ask for no more than the upload can give, so every
    `srcset` width is true and the crop holds. (`fixedWidthImage` thumbnails ask for at most twice a small drawn size,
    well under any upload.)
  - Set width and height, or use an aspect-ratio box.
  - Use `loading="lazy"` below the fold.
  - Use exactly one `fetchPriority="high"` per page: the LCP image.
- **Queries:**
  - `first:` stays at 50 or below unless you justify it in the PR.
  - Never fetch data you don't render. Return counts, not lists of IDs, to the browser.
  - Defer below-the-fold data such as recommendations.
  - Mark a fragment in a component file `/* @__PURE__ */ gql(...)`. Only loaders use its text, and without the
    annotation the browser bundle keeps it.
- **Parts of the layout that start closed** (the search panel, the quick add sheet) load once the page is idle:
  `lazyPart` and `<WhenIdle>` (`components/WhenIdle.tsx`). Whatever opens one must still work before it arrives, or if
  it never does, so make that control a link to a page that does the same job.
- **Our own code that every page needs** is built into one `layout` file (`vite.config.ts`). Left alone, the build made ten
  small ones, which compressed worse. A module joins it by being imported from `root.tsx`, directly or not.
- **Fonts:**
  - Two families: DM Sans (headings) and Figtree (body), through `@fontsource-variable`, set as `--font-heading` /
    `--font-body` in the brand layer. Don't add a family without removing one.
  - No third-party font hosts.
- **Budgets** (gzip; the build prints sizes, so compare before and after when you add a dependency):
  - JS shared by all pages: 155 KB or less (now about 145).
  - JS per storefront page: 170 KB or less (now up to 166).
  - Render-blocking CSS: 25 KB or less (now about 21).
  - Server bundle: 2 MB raw or less (now 1.5).
- **Core Web Vitals (p75):** LCP 2.5 s or less, CLS 0.1 or less, INP 200 ms or less.
- No new third-party scripts without the owner's approval and a CSP review.

---

## 10. Skills and agents

Only `verify-ui` and `onboard-imported-products` ship with this repo (`.claude/skills/`). `monthly-product-scout` is in the
private `waypointgroup` repo, along with its notes: don't add either here.
The rest are Claude Code skills installed on the owner's machine. If one isn't available to you, follow the same steps by hand and say so in the PR.

| When you are… | Invoke |
| --- | --- |
| Designing or restyling UI | `frontend-design:frontend-design` |
| Changing any UI | project skill `verify-ui` (runs §2/§6 checks), plus `accessibility` for anything non-trivial |
| Auditing a page or design for accessibility | `accessibility` or `accessibility-review` |
| Touching actions, API routes, cookies, redirects, env or customer data | `security-review` (branch diff), `owasp-security` or `secure-code-review` for deeper work |
| Finishing a feature | `simplify`, then `code-review` |
| Opening or reviewing a PR | `code-review`; for big PRs `pr-review-toolkit:review-pr` |
| Seeing a change run | `run`, or `agent-browser` for browser automation |
| Restructuring a big module (`product.tsx`, `CollectionBrowse.tsx`) | `codebase-design` |
| Editing GitHub Actions | `github-actions-generator` |
| Storefront API or Admin API work | the Shopify AI Toolkit / Shopify connector skills (see `AGENTS.md`) |
| New Collective imports need to show on the site | project skill `onboard-imported-products` |
| The monthly product review, or finding products to sell (Collective, TeemDrop) | `monthly-product-scout`, in the private `waypointgroup` repo |
| Shipping a branch end to end | the owner types `/ship` (an agent can't start it) |

**Subagents.** Use 2–4 in parallel when the work splits cleanly:
- a wide audit (one per area: accessibility, security, performance, tests)
- a change touching unrelated areas
- an independent review that shouldn't be anchored on your reasoning

Brief each one like a new colleague: the goal, the exact files or paths, what is already known or ruled out, read-only or not,
and the format to report back in (findings with `file:line`). Spot-check their claims before acting on them.
Never run two agents that edit the same files, or two dev servers on port 5173.

---

## 11. Definition of done

Same checklist as `.github/pull_request_template.md`:

- [ ] `npm run check` passes locally (formatting, lint, types, tests, build, GraphQL)
- [ ] New logic has tests; every bug fix has a regression test (or the PR says why not)
- [ ] I ran the app and used the change for real, on desktop and at 390px
- [ ] UI: `npm run a11y` passes against `npm run dev`
- [ ] UI: `npm run usage` passes, if the change adds, renames or removes a link, button, field or section
- [ ] UI: keyboard pass done (reach everything, visible focus, Escape closes, focus returns)
- [ ] UI: checked on the dark surfaces too (footer, text over photos), where text and focus rings turn light
- [ ] UI: every target is 44×44px or larger (48×48 for icon buttons); no text under 12px; large default font, 320px and text-spacing checks pass (docs/accessibility.md §2.3, §2.4)
- [ ] UI: screen-reader check done, or listed under "Not verified"
- [ ] No secrets, tokens or personal data in code, logs, fixtures or screenshots
- [ ] `README.md` / `ENGINEERING.md` updated if behaviour or workflow changed
- [ ] I re-read the whole diff as a hostile reviewer and fixed what I found

---

## 12. Known gaps

The code doesn't meet every rule above yet. Don't copy these patterns. Fix each one in its own PR,
and delete its line here in that PR.

- **§5:** inputs without a visible label:
  - the search input (`SearchDrawer.tsx`) and the product page's quantity field (`routes/product.tsx`): visually
    hidden labels;
  - each cart line's quantity field (`CartDrawer.tsx`): `aria-label` only;
  - the colour swatch checkboxes (`CollectionBrowse.tsx`): the colour is shown, but its name only in a hover `title`.
    The Colour filter is a list of names, not swatches (30 December 2026), so the accessibility statement leaves it out.
- **§6, accessibility audit of 23 December 2026.** Shoppers are told about most of these in `routes/accessibility.tsx`:
  update its "What still isn't right" list when you fix one.
  - **Alt text:** on 14 of the 34 live products linked from `/collections/all` (28 December 2026), gallery photos have no alt text in admin
    and fall back to the product title. `npm run a11y` warns about each; write it as the `onboard-imported-products`
    skill says.
  - **Going back:** Back restores the scroll position but not focus, so in Chrome and Firefox the next Tab starts near
    the top of the page, not at the link that was followed (`lib/page-focus.ts`).
  - **Orders list:** on the last page, "Older orders" disappears while it has focus (`routes/account.tsx`). Tab carries
    on from the same place, but a screen reader can lose it.
- **§6 / docs/accessibility.md §5.11:** the phone category row on collection pages (`CategoryNav` in
  `routes/collection.tsx`) scrolls sideways with its scrollbar hidden and no previous or next buttons, by the
  owner's choice (phones swipe). A mouse user who gets the phone layout (a desktop zoomed in past 48rem) can reach
  the off-screen tiles only with Tab or Shift and the wheel (2.5.7).
- **§6 / docs/accessibility.md §5.11:** the product card rows (`components/ProductCarousel.tsx`) have no previous or next
  buttons below 48rem, by the owner's choice (phones swipe). As above, a mouse user with a desktop zoomed in past 48rem
  can reach the off-screen cards only with Tab or Shift and the wheel (2.5.7). The same goes for the quick add photos
  (`components/QuickAddPhotos.tsx`; the product page's thumbnails show them all by tapping).
- **§6 product page, desktop:** on tall products (a long title, two option groups, or long details), the sticky info
  column is taller than the window, so Add to cart sits below it while the gallery scrolls. A negative sticky `top`
  was tried in release #50 and dropped: it hid focused controls under the header (2.4.11). Likely fix: show the phone's
  sticky Add to cart bar on desktop too while the column's button is off-screen.
- **§6 large text (house rule, docs/accessibility.md §2.4):**
  - The header's cart badge at "99+" with a 24px default font, at 390px: the page is 394px wide, and the badge
    covers most of the bag icon.
- **§1 content in code:** the homepage's "Shop by pet" photos are CC0 stand-ins in `app/assets` (`lib/placeholder-photos.ts`),
  at the owner's request. When the shop has its own dog and cat photos, set them as the homepage entry's panel 1 and panel 2
  images, pass those panels to `PetTiles`, use them in the search panel (`SearchDrawer.tsx`) and on the Dogs and Cats cards
  at `/collections` (`CollectionCard.tsx`), and delete the stand-ins.
- **§9 images:**
  - The full-bleed photos (the homepage and About heroes) and the dog and cat tiles (`components/PetTiles.tsx`) sit in
    boxes whose shape follows the screen, so they need a `<picture>` with one cropped source per shape.
- **Product stock:** the storefront's token lacks the `unauthenticated_read_product_inventory` scope, so `routes/product.tsx`
  skips `quantityAvailable` (`@include(if: false)`) and the "Only N left" message never shows. Asking for it anyway
  fails every product query and stops the page being cached. Grant the scope in admin, then remove the directive.
- **Price slider:**
  - The full range is asked for in the listing's own query, on every page but Load more's, so an error in that part
    alone would answer 503 for the list.
- **Search panel tiles:** the root loader waits for them (`loadSearchTiles` in `root.tsx`) with no time limit, so a slow
  answer on a cold cache holds up the page for content in a closed dialog. A failure is handled: the menu's tiles show.
- **§8 security:**
  - The newsletter subscribes an address as soon as the form is sent, with no confirmation step, so anyone can sign up
    someone else's. Postbox answers the same for a new, subscribed or unsubscribed address, so we can't see here whether it puts
    back someone who unsubscribed. Both are settled in Postbox, not in this code.
  - Without JavaScript, a sign-up ends on a page hosted by Postbox. A malformed address goes to `postbox.help/s/check?e=1`.
    On 29 December 2026 the same page without `?e=1` told people to press a confirmation link, which this list isn't
    meant to send. Only Postbox can change that page.
  - Modules that read secrets (`lib/env.ts`, `lib/shop.ts`, `lib/customer-account.ts`) aren't named `.server.ts`.
- **§4 code:**
  - `as` casts on external data (`CollectionBrowse.tsx`: the filter JSON in `filterValueInputParamEntries`; `mediaImage` in
    `routes/home.tsx`).
  - The `Home` default export breaks the `<Name>Route` pattern.
  - Most files have no `//` header.
  - Two effects call `setState` directly (`CollectionBrowse.tsx`, `Header.tsx`). Lint warns (`react-hooks/set-state-in-effect`). See react.dev's "You Might Not Need an Effect".
