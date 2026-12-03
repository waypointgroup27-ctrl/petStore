# Engineering standards: PAWVEN storefront

How we plan, build, check, test, review, ship, and what the code must look like.
Every person and every AI agent follows this before any change, review, PR or merge.
If a request conflicts with a rule here, say so before you start, not after.

"Must" and "never" are hard rules. Anything not done must be stated in the PR.

---

## 1. Project at a glance

| | |
| --- | --- |
| What | PAWVEN, a premium dogs and cats lifestyle shop. Catalogue is Shopify Collective imports only |
| Stack | Hydrogen 2026.10 (a library) + React Router 7 framework mode (SSR), React 19, TypeScript strict, Tailwind 4, gql.tada-typed GraphQL |
| Runtime | Shopify Oxygen workers (`server.ts`). Node `^22.18 \|\| ^24` locally (the tests need 22.18+). The Checks workflow uses Node 22; the deploy job builds on the current LTS |
| Store | `isav7f-d5.myshopify.com`, Oxygen storefront `1000186713` |
| Repo | `waypointgroup27-ctrl/petStore`, public; default branch `staging`, production branch `main`. Package manager: npm (`package-lock.json`) |

**Folders**

| Path | What lives there |
| --- | --- |
| `app/root.tsx` | Middleware (storefront client, customer account, session) and the root loader (cart, layout, design settings) |
| `app/routes.ts` | Route registry. Every route must be registered here |
| `app/routes/*.tsx` | One file per page. Each owns its `loader`/`action`/`meta` and its GraphQL. Resource routes are `api.*.ts` |
| `app/lib/*.ts` | Data and helpers (kebab-case). Shared loaders, e.g. `collection.ts`. Server-only modules end in `.server.ts` |
| `app/components/*.tsx` | UI components (PascalCase, named exports). GraphQL fragments live with the component that renders them |
| `app/app.css`, `app/tokens.css` | Tailwind, the PAWVEN brand layer, the colour schemes, focus rings |
| `__test__/*.test.ts` | Tests (`node:test`) |
| `scripts/` | `check.mjs` (everything CI runs), `a11y-check.mjs` (automated accessibility) |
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
| `npm run a11y` | Automated accessibility check against a running app (start `npm run dev` first) |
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
  Don't place real orders or sign up real emails from staging. See `docs/resilience-and-staging.md` once it lands.
- Never edit the deploy workflow, branch protection or Oxygen settings without the owner's explicit approval.

---

## 2. Workflow for every change

**Before**
- Read this file, then the code you will touch **and its callers** (`grep` the export name).
- Look for an existing helper before writing one. Common ones:
  - Images: `imageAtWidth` and `imageSrcSet` (`lib/image.ts`).
  - Money: `formatPrice` and `salePercent` (`lib/money.ts`).
  - Dialogs: `openDialog` and `closeDialog` (`lib/cart-drawer.ts`).
  - Page titles: `formatPageTitle` and `getShopNameFromRootMatch` (`lib/storefront-shop.ts`).
  - Menus: `normalizeMenu` and `findMenuBranch` (`lib/menu.ts`).
  - Not found: `RouteErrorBoundary` (`components/NotFound.tsx`).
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
  - no `PRIVATE_ADMIN_API_TOKEN`
  - logged out
  - slow network or JavaScript not yet loaded
  - 320px width
  - a dark colour scheme
- What did I assume without checking? Check it now.

**Verify**
- `npm run check` passes: formatting, lint, types, tests, build and GraphQL. If formatting fails, run `npm run format`.
- Run the app and use the change for real, on desktop and at 390px.
- UI changes: `npm run a11y` passes, plus the manual keyboard and screen-reader checks in §6.
  Check one light scheme and one dark scheme. Preview any scheme from `/settings`.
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
  - screenshots for UI: desktop and mobile, light and dark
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
  - Missing resources `throw new Response("Not Found", { status: 404 })`.
  - Page routes re-export `export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";`.
  - `meta` uses `formatPageTitle(title, getShopNameFromRootMatch(matches[0]))`.
  - Actions return `data<T>()` with an exported result type that the component imports (`api.newsletter.ts` ↔ `NewsletterForm.tsx`).
- **Errors:**
  - Check GraphQL `errors` and empty `data`. Never render a half-empty page silently.
  - Show the user a clear message. Log server-side without personal data.
- **Types:**
  - No `any`.
  - No `as` casts on external data (request bodies, cookies, API responses). Validate the data instead.
  - Avoid `!`.
  - Read root data with `useRouteLoaderData<typeof rootLoader>`.
- **Design settings:** options live in `app/lib/design.ts`. To add one, follow "To add an option" in `README.md`
  (an option list entry, the CSS in `app/app.css`, and the admin metaobject choices).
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
- Every input has a visible `<label>`. Group related controls in `<fieldset>` + `<legend>` (variant pickers, filters, `/settings`).
- Drawers and modals use native `<dialog>` opened with `showModal()` through the helpers in `lib/cart-drawer.ts`.
  Header links must still work without JavaScript. Mobile sub-menus use `<details>`.
- Use a wrapper `div` only for layout, never for something that has a native element.

---

## 6. Accessibility: WCAG 2.2 AA minimum

**Keyboard**
- Everything works with Tab, Shift+Tab, Enter, Space, Escape and the arrow keys (mega menu). Tab order follows the visual order. No traps.
- Focus is always visible. The base rule in `app/app.css` gives every focusable element a 2px ring that flips colour on dark
  surfaces (`html[data-tone="dark"]`). Never set `outline: none` without an equal replacement.
  Never animate the ring: use `transition-[color,background-color]`, not Tailwind's `transition-colors`.
- Dialogs trap focus, close on Escape, and return focus to the control that opened them.
- Never `disabled` a button while it has focus (e.g. during a pending fetch). Focus drops to `<body>`.
  Use `aria-disabled="true"` and guard the handler.
- After content changes (Load more, removing a cart line), move focus somewhere sensible, as `CartDrawer.tsx` does.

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
- Contrast: 4.5:1 for text and 3:1 for large text, controls and focus rings. The scheme block in `app/app.css` documents each
  scheme's targets (7:1 body text, 4.5:1 secondary, 3:1 borders). A new scheme must meet them in light and dark.
- Never use colour alone to show state (sale, sold out, selected).
- Pages work at 200% zoom and at 320px with no horizontal scroll.
- Touch targets are at least 24×24px, unless they're inline text or spaced well apart.
- Respect `prefers-reduced-motion`: animate with `motion-safe:` classes. The global fallback is in `app/app.css`.

**Testing.** Automated checks are the floor, not proof.
1. `npm run a11y` (with `npm run dev` running) covers 13 page views (light and dark, desktop and mobile). It runs:
   - axe WCAG 2.2 A/AA: serious or critical violations fail; best-practice rules only warn
   - structure: one h1, heading order, one `<main>`, named navs, alt attributes, lang, title
   - a keyboard sweep: every tab stop must look visibly different focused than unfocused
   - a 320px reflow check

   `KNOWN_NO_FOCUS_RING` in the script lists temporary exceptions, each with a reason and a fix.
   Never add one to get a pass. Fix the issue instead, and remove the entry when it's fixed (the script warns about unused entries).
2. Manual keyboard pass on the page you changed. Unplug the mouse mindset: reach and use every control,
   watch the focus ring, open and close every dialog with the keyboard, and confirm focus returns.
3. Screen reader, before a release and for any change to forms, dialogs, the cart, variant pickers or navigation.
   - **VoiceOver, macOS (Safari):**
     1. Cmd+F5 to start. VO means Ctrl+Option.
     2. VO+U opens the rotor. Check the Headings list (one h1, sensible order), Landmarks (banner, navigation, main, contentinfo) and Links (no "click here", no duplicates without context).
     3. Tab to the variant picker, change a size, and hear the new price.
     4. Activate "Add to cart". Hear the cart update, land in the drawer, then Escape back to the button.
     5. Submit the newsletter form empty, then with an email, and hear the error and the result.
   - **VoiceOver, iOS (Safari):** Settings › Accessibility › VoiceOver. Swipe right through the home, collection and product pages.
     Use the rotor (two-finger twist) for Headings. Double-tap to open the menu, search and cart. Check nothing is read twice or skipped.
   - **NVDA, Windows (Firefox or Chrome):**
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
- Mock network calls by stubbing `fetch` or passing a fake `graphql` function (see `storefront.test.ts` and `root-layout.test.ts`).
  Fixtures must match the current query shape. Update them when you change a query.
- What must have tests:
  - pure logic in `app/lib`: parsing, formatting, cookie and redirect validation, money, menus, design option matching
  - every `api.*.ts` action, happy path and each error path
  - every bug fix, as a regression test
- There's no component or end-to-end test framework yet. UI behaviour is verified with `npm run a11y` plus the manual browser checks in §2 and §6.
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
- **Cookies:** `HttpOnly; Secure; SameSite=Lax`, unless client JavaScript must read the cookie. If so, write the reason in a comment.
- **Personal data:**
  - No emails, names or addresses in logs, analytics, test fixtures or screenshots.
  - Newsletter sign-ups need explicit consent (UK GDPR and PECR). Never re-subscribe someone who unsubscribed.
- **Abuse:** public write endpoints (`api.newsletter.ts`) need an Origin check and bot or rate protection.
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

- **Caching:** every `storefrontClient.graphql()` call passes a `cache` strategy from `Cache` in `@shopify/hydrogen`.
  The client caches nothing without one.
  - `Cache.long()`: layout, menus, policies, metaobject content.
  - `Cache.short()`: product, collection, search.
  - `Cache.none()`: anything buyer-specific (cart, customer).
- **Images:**
  - Never put a raw `image.url` in `src`. Use `imageAtWidth` and `imageSrcSet` (`lib/image.ts`) with an accurate `sizes`.
  - Set width and height, or use an aspect-ratio box.
  - Use `loading="lazy"` below the fold.
  - Use exactly one `fetchPriority="high"` per page: the LCP image.
- **Queries:**
  - `first:` stays at 50 or below unless you justify it in the PR.
  - Never fetch data you don't render. Return counts, not lists of IDs, to the browser.
  - Defer below-the-fold data such as recommendations.
- **Fonts:**
  - Only the active scheme's families load (`@fontsource-variable`, set as `--font-heading` / `--font-body` on `<html>`).
  - Don't add a font family without removing one or updating `design.ts`.
  - No third-party font hosts.
- **Budgets** (gzip; the build prints sizes, so compare before and after when you add a dependency):
  - JS shared by all pages: 155 KB or less (now 149).
  - JS per storefront page: 170 KB or less (now 155–163). `/settings` is exempt while it's a noindex testing page.
  - Render-blocking CSS: 25 KB or less (now about 21).
  - Server bundle: 2 MB raw or less (now 1.5).
- **Core Web Vitals (p75):** LCP 2.5 s or less, CLS 0.1 or less, INP 200 ms or less.
- No new third-party scripts without the owner's approval and a CSP review.

---

## 10. Skills and agents

Only `verify-ui` and `onboard-imported-products` ship with this repo (`.claude/skills/`). The rest are Claude Code
skills installed on the owner's machine. If one isn't available to you, follow the same steps by hand and say so in the PR.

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
- [ ] UI: keyboard pass done (reach everything, visible focus, Escape closes, focus returns)
- [ ] UI: checked in one light and one dark colour scheme
- [ ] UI: screen-reader check done, or listed under "Not verified"
- [ ] No secrets, tokens or personal data in code, logs, fixtures or screenshots
- [ ] `README.md` / `ENGINEERING.md` updated if behaviour or workflow changed
- [ ] I re-read the whole diff as a hostile reviewer and fixed what I found

---

## 12. Known gaps

The code doesn't meet every rule above yet. Don't copy these patterns. Fix each one in its own PR,
and delete its line here in that PR.

- **§9 caching:** no `storefrontClient.graphql()` call passes `cache:` yet (e.g. `lib/root-layout.ts`, every route loader).
- **§9 images:** raw `image.url` in `src` in these places:
  - `CartDrawer.tsx`, `CollectionCard.tsx`, `ProductCard.tsx` (hover image), `SearchDrawer.tsx`
  - the collection hero in `routes/collection.tsx`

  Also, `CollectionCard.tsx` counts products with `first: 100`, and several pages mark more than one image `fetchPriority="high"`.
- **§6 keyboard:**
  - Add to cart (`routes/product.tsx`), `ProductCard.tsx` and `NewsletterForm.tsx` disable the button while it has focus.
  - Tailwind's `transition-colors` animates focus rings in about 10 places.
  - Load more (`CollectionBrowse.tsx`) doesn't move focus or announce new products.
  - Shopify's cookie banner button has no focus ring (`KNOWN_NO_FOCUS_RING` in `scripts/a11y-check.mjs`).
- **§6 screen readers:**
  - The variant live regions in `routes/product.tsx` are never written to.
  - Sold-out swatches lose "Sold out" to an `aria-label`.
  - The header cart link's name doesn't start with its visible text.
  - The product gallery has a focusable element with no name (lint warns: `jsx-a11y/no-noninteractive-tabindex`).
  - Every cart quantity field is named just "Quantity".
- **§5:** the newsletter and search inputs use visually hidden labels (`NewsletterForm.tsx`, `SearchDrawer.tsx`).
- **§8 security:**
  - The `redirectTo` check in `routes/settings.tsx` can be bypassed (`/\t/evil.com`). Resolve it with `new URL` and compare origins.
  - `api.newsletter.ts`:
    - no Origin check or bot/rate protection
    - re-subscribes customers who unsubscribed
    - doesn't escape or confirm the email in its customer search
  - The design cookie isn't `HttpOnly`.
  - `/settings` and its footer link are public. Remove the link before launch (`Footer.tsx`).
  - Modules that read secrets (`lib/env.ts`, `lib/shop.ts`, `lib/customer-account.ts`) aren't named `.server.ts`.
- **§4 code:**
  - `as` casts on external data (`CollectionBrowse.tsx`, `api.newsletter.ts`).
  - Six page routes don't re-export `ErrorBoundary`.
  - The `Home` and `Settings` default exports break the `<Name>Route` pattern.
  - Most files have no `//` header.
  - `BreadcrumbJsonLd` is duplicated three times.
  - Five effects call `setState` directly (`CartDrawer.tsx`, `CollectionBrowse.tsx`, `Header.tsx`, `routes/product.tsx`,
    `routes/settings.tsx`). Lint warns (`react-hooks/set-state-in-effect`). See react.dev's "You Might Not Need an Effect".
  - Template leftovers: "Account · CORE" in `routes/account.tsx`, US date format.
- **§7 tests:**
  - No tests for the `api.*` actions, `lib/design.ts` or `lib/menu.ts`.
  - `__test__` isn't in `tsconfig.json`'s `include`, so fixtures aren't type-checked.
