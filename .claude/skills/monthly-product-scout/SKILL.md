---
name: monthly-product-scout
description: Find new products for Skye & Yogi to sell, from Shopify Collective (first choice) and TeemDrop (gadgets only). Scores candidates against the owner's taste, calibrated from their own 1-5 ratings, and presents them with price, margin, profit, delivery time and images for the owner to rate. Use this for the monthly product review, or whenever the owner asks to find, source, scout or suggest products, look at Collective or TeemDrop, fill a category from the product research sheet, or asks "what should we sell", even if they don't say "scout".
---

# Monthly product scout

Every month or so the owner reviews new products to add to Skye & Yogi, a premium dogs-and-cats lifestyle shop
("A better everyday for pets"; clay palette, DM Sans and Figtree, Two doors homepage, Dogs and Cats landers).
This skill finds candidates, scores them the way the owner does, shows them for rating, and records the ratings
so the scoring keeps getting more accurate.

Read the ratings log before you start. It holds every past rating and the lessons drawn from them. Never
suggest a product that's already been rated, imported or rejected.

**The log is kept in the private `waypointgroup27-ctrl/waypointgroup` repo**, at
`research/skye-and-yogi/product-scout/ratings-log.md`. On the owner's PC this repo is cloned inside that one, in
`PetStore/`. If you can't open the log, stop and tell the owner. Don't start a new one, and don't add ratings to this
repo, which is public.

## 1. What the owner wants (from their ratings)

This is in order of weight. The evidence is in the ratings log.

1. **A real brand that's premium or well made comes first, ahead of margin.** Named UK or European makers
   (Ralph & Co, The Artisan Dog Co, Swish Dogs, CAT JOY, Chow Bella, Country Barn, Duke and Milo, Hounds of
   Eden) have all scored 4 or 5, even at a 15% margin. The owner says: "if it's a bit low on the margin side
   it's okay as long as the products are good."
2. **Natural materials and a look that sits in a home.** Leather, tweed, herringbone, bouclé, sherpa,
   lambswool, ceramic, kraft card. Muted and earthy colours suit the clay palette best. A bright, playful
   print from a good UK boutique costs about one point (Pup Chic's otter-print harness scored 4), so it
   isn't a deal-breaker.
3. **Unbranded factory stock scores low, however pretty or profitable, including when a UK shop resells it.**
   Image file names starting `O1CN01` (1688 or Alibaba) mean factory stock under a shop's name, which scores
   about 3 (the Unique Dog Shop bowl). TeemDrop's soft goods and furniture
   scored 2 to 2.5: a "soft leather" harness that was probably PU, at 58% margin, and good-looking wooden wall
   shelves at 52%. Watch for another brand's logo in the photos, vague materials, blank descriptions or
   missing safety specs. Each is a red flag.
4. **TeemDrop gadgets are the one exception, and only middling.** The stainless wireless fountain scored 4 and
   the electric paw cleaner 3.5. Only consider TeemDrop for electronics and gadgets with a strong demo, and
   only when Collective has nothing comparable.
5. **Social proof helps.** Prefer products with reviews (for example the Balmoral collar, 4.6★ from 17, or
   Chow Bella, 5★ from 11). A product with no reviews can still pass if the brand is strong.

### Score each candidate (out of 5) before showing it

| Factor | Weight | 5 looks like | 1 looks like |
| --- | --- | --- | --- |
| Brand and quality | 40% | A named UK or EU maker, handmade, real materials | Unbranded, another brand's logo in photos, vague materials |
| Look and palette | 20% | Natural, muted, earthy; looks good in a styled room | Neon, cartoonish, plastic-looking |
| On the research sheet | 15% | A category and angle the owner listed | Off-list, no demo angle |
| Commercials | 15% | 40%, or £15+ profit, UK dispatch | Under 10%, or under £3 profit; 2+ weeks to arrive |
| Proof and photos | 10% | Reviews, lifestyle shots we can use | No reviews, factory white-background shots only |

Only show candidates that score **3.5 or above**. Hard floors (skip without showing):

- **Out of stock, or low stock.** A product with 0 stock is rated 0 straight away (the Chow Bella bowl, 5★
  from 86, still got 0). Collective search doesn't return stock, but the shelf card the owner sees does. So for
  each one-product shelf, ask the owner to glance at the stock on the card, and warn them that made-to-order and
  personalised products are the most likely to show 0.
- Margin under 10% on Collective, or profit under £3 a sale.
- TeemDrop: anything that isn't a gadget, delivery over 14 days, or UK shipping over 40% of the selling price.
- Safety-critical products (wall-mounted, suction, car restraints, ramps) with no weight limit or
  fixing spec in the listing.
- Medical or safety claims the listing can't back up (ENGINEERING.md §8, "Claims").

Rules of the shop:

- Never more than 2 products from one supplier in a batch of 10, unless the owner asks.
- **Only suppliers named on the owner's research sheet, and never MichanDirect** (owner, 13 December 2026). On
  Collective that means Ralph & Co, The Artisan Dog Co, Baker & Bray, Pup Chic Boutique, BTactical, PupClub Couture,
  Cat Joy, Findsworth, Dofos Pet Centre, Massive Discounts, Fido's Trails, Hugo and Ted, Pets Raw, Pawpaw of London
  (the sheet also spells it "Pawdaw"), Vitrax and Bow Wow London. Search with the supplier's name in the query (for
  example "Ralph & Co dog bed") and drop every candidate whose vendor isn't on this list. Before suggesting a new
  supplier, ask the owner to add it to the sheet. If the owner shares a newer sheet, read the list from that instead.
- **TeemDrop is off** (31 December 2026): the owner had all its products removed from the shop. Don't suggest any unless the
  owner asks for TeemDrop again. This overrides the TeemDrop parts of §1, §2 and §3.
- CAT JOY is off too: the owner refused it over delivery of up to 30 days.

## 2. Where to look

The owner's research sheet lists the categories and their preferred suppliers. Ask for it if it isn't in the
conversation. Its categories: interactive cat toys, premium dog harnesses, grooming, enrichment feeders,
orthopaedic beds, cat fountains, cat furniture, window perches, litter, cat carriers, automatic feeders, walking
accessories, car travel, dog clothing, cooling, home and containment, pet cameras, pet hair cleaning, paw
cleaning, ramps, blankets, trackers.

Fill the categories the store is thinnest in first. The cat side has been weaker. Check the live store
(Admin GraphQL, products by tag) before searching.

### Shopify Collective (first choice)

Use the Shopify connector's `search-collective-product-candidates`, then `show-collective-products`.

- One initial call per batch, with up to 3 lanes of concrete 2–5 word product nouns ("ceramic dog bowl",
  "herringbone dog collar"). Allow one correction only if the whole batch is off-brief. You get 4 queries in total.
- Search with material and brand words ("leather", "handmade", "herringbone", or a supplier's name) to pull up
  the UK makers.
- The candidate search returns price, margin %, rating and whether a product is already `IMPORTED`. It doesn't
  return supplier delivery times or shipping rates: the owner checks those on the import page. Say so every time.
- Products can only be shown through the shelf (`show-collective-products`), never as your own list, table or
  cards. To show one at a time, render a one-product shelf, then add your notes in prose.
- Profit on Collective = price × margin % − card fees (about 2% + 20p). The supplier's own shipping rate is
  charged at checkout, so shipping doesn't come out of the margin.
- If the connector asks you to sign in again, tell the owner to reconnect Shopify in their claude.ai connector
  settings. The Collective app in admin (`/apps/merchant-to-merchant`) runs in a cross-origin frame, so you
  can't read it with browser scripting.

### TeemDrop (gadgets only)

The owner keeps TeemDrop signed in, in the browser panel (`seller.teemdrop.com`). Its seller API works from
inside that tab with the page's own session. Build the headers from `localStorage.token`, and **never print the
token, return it from an evaluate call, or write it anywhere**. The full method is in `teemdrop-api.md`.

- Search: `POST /gateway/product/productSeach/searchProduct`
- Detail: `POST /gateway/product/productSeach/getProductDetail` with `{id}`
- UK shipping quote: `POST /gateway/logistics/estimate/route/price-range` with `countryCode: "GB"`
- Prices are in US dollars. Convert at a stated rate (about 1 US dollar = £0.79 in December 2026; check it), and show
  your workings.
- Delivery time = processing (1–3 days) + the line's quoted range (usually 6–10 days, or 4–6 on
  "Yun-Clothing Link").
- Bulky items cost £25–45 to ship to the UK, which kills the margin. Don't source beds, cat trees, stairs or
  carriers from TeemDrop.

## 3. How to present products

The owner wants them **one at a time** unless they ask for a batch. For each one, give:

- images (TeemDrop: render a card with `html_render`, using the gallery and variant images with
  `referrerpolicy="no-referrer"`; Collective: a one-product shelf)
- the supplier and whether it's a brand the owner has already rated
- price, margin %, profit per sale after card fees, and a suggested price for TeemDrop items
- delivery time, or "not shown by Collective, check the import page"
- reviews
- why it fits, and the watch-outs (materials, photos, sizes, returns, safety specs, VAT if registered)
- stock: "not shown until imported", unless it's already in the store (then give the variant counts)
- then ask for a 1 to 5 rating, with a reason if they have one

After each rating, add it to the ratings log with the lesson it teaches. Each month, show 1 or 2 deliberate
"test" products that probe something the log hasn't settled yet. Say what each test is for.

## 4. After the review

1. Add the session's ratings to the ratings log, in a pull request into `main` of the private repo. Adjust the weights
   in §1 if the new ratings disagree with them, and note in the log what changed and why.
2. **Import.** The owner imports with the Import button on the shelf cards. When the owner asks you to import, do
   it in their signed-in admin tab: open
   `admin.shopify.com/store/<store>/apps/merchant-to-merchant/discovery/brand/<supplierShopifyShopId>/products/<shopifyProductId>`
   (both IDs come back from the candidate search), wait for the "Import product" button, then click it. The browser
   panel must be visible: the button only responds when the tab is drawing frames. Wait about 8 seconds before you
   open the next page, or the import is cancelled. Check each import with Admin GraphQL (products created since
   you started). Never recreate a Collective product with product-creation tools.
3. **The stock rule (owner, 13 December 2026).** A product's **total** stock must be at least 10. Don't import it if
   the card shows under 10; if one gets through, delete it after asking (`productDelete`). One or two low sizes are
   fine when the other sizes are well stocked. Never remove products that were already live because of stock.
   Made-to-order products don't track stock (Shopify shows 0 and `tracked: false`). Keep those.
4. Once they've imported, run the `onboard-imported-products` skill so the products get collection tags and show
   on the site.
5. **Check the stock.** The owner wants plenty of stock behind every product. Collective search doesn't show
   stock, so check it right after import: query the imported products' variants (`inventoryQuantity`,
   `inventoryItem.tracked`) with Admin GraphQL, following the connector's `references/inventory.md`. Apply the stock rule in step 3: a product total under
   10 goes, while one or two low sizes are fine. Suppliers sync stock to Collective, so
   recheck monthly. Treat round, identical numbers across every variant (5,000 or 31,000 each) as a placeholder
   rather than real stock, and say so.
6. Changes to this skill are a repo change: commit them on a `docs/` or `chore/` branch, following ENGINEERING.md §3.
