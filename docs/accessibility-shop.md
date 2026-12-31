# Accessibility: this shop

This file holds what is true of this shop only: where each rule is implemented, measured values, wording and known exceptions. The rules are in [docs/accessibility.md](accessibility.md), the shared standard, and the section numbers here are its numbers. ENGINEERING.md §12 lists the other known gaps.

## 2. Our standard (house rules)

### 2.2 Pointer and touch targets

- Header, drawer and dialog icons use `size-icon-target` and `size-icon-glyph`, from `app/tokens.css`.
- The header's icon buttons are menu, search, account and cart. The other 48px ones are the drawer and dialog close buttons, quantity steppers, remove, the carousel and gallery arrows, and quick add.
- A product card's focus ring is `.card-link:focus-visible::after` in `app/tokens.css`, 6px out, with the title underlined too. The product grids' wrappers carry 0.5rem of padding (offset by a negative margin) so the ring isn't clipped.

### 2.3 Units

- `--input-font-size` in `app/app.css` sets form fields to 1rem. `npm run a11y` checks it.

### 2.5 Focus

- The base ring is in `app/app.css`. On dark surfaces it flips to cream.
- The sticky header and the mobile add-to-cart bar are what stick. `scroll-padding-top` and `scroll-padding-bottom` on `html` in `app/app.css` keep focus clear of them.

## 4. WCAG 2.2 success criteria

| SC | How this shop meets it |
| --- | --- |
| 1.1.1 | Icons are in `Icons.tsx`, hidden, and named on the button. |
| 1.2.x | No audio, video or live media. |
| 1.3.5 | The newsletter email has `autocomplete="email"` and `type="email"`. |
| 1.4.3, 1.4.6 | The palette meets 4.5:1 and aims for 7:1 body text. `app/app.css` documents its targets. |
| 1.4.11 | Input borders use `--color-border-control`. |
| 1.4.13 | The desktop mega menu (5.7). |
| 2.1.1 | Menus, drawers, gallery, variant picker, stepper, filters, sort, Load more. |
| 2.2.2 | The announcement bar and any carousel must not auto-rotate without a pause control. |
| 2.3.3 | `app/app.css` has the reduced-motion safety net. |
| 2.4.11 | Sticky header and mobile add-to-cart bar: `scroll-padding` in `app/app.css`. |
| 2.5.1 | The gallery's swipe also has buttons and thumbnails. |
| 2.5.3 | The cart link's name starts with the visible count. |
| 2.5.7 | Carousels and scroll rows have buttons, except as 5.11 says. The price filter's slider has a Min and a Max field under it, and arrow keys move its handles. |
| 3.2.4 | "Add to cart" everywhere. |
| 3.2.6 | Contact and delivery/returns links live in the shared footer. |
| 3.3.1 | Newsletter and cart errors in text, `role="alert"`. |
| 3.3.3 | e.g. "Enter an email address like name@example.com". |
| 4.1.3 | Cart updates, search counts, Load more and form results use `role="status"`. |

## 5. Deep dives

### 5.1 Target size

- The header holds four 48px icons and a logo in about 360px. The icon tokens are in `app/tokens.css`.
- Each top-level desktop item with a sub-menu has its own 48px disclosure button, so the full desktop menu starts at `xl` (80rem, 1280px at the default font size). Below that the header uses the menu button.
- Underlined text links are `.pw-text-link` in `app/app.css`.

### 5.4 Text spacing

- The sticky add-to-cart bar truncates the product's name. The h1 on the same page has it in full.

### 5.6 Contrast

- At 60% opacity, body text drops to about 3.7:1, so nothing fades while it loads. The cart says "(updating)", orders say "Loading orders…", and `.loading-bar` (`app/app.css`) runs along the top of the search suggestions and the product lists (`Results` in `CollectionBrowse.tsx`).
- The brand layer in `app/app.css` records the palette's targets.

### 5.7 Content on hover or focus

- The desktop mega menu opens on hover and on focus within, and follows the three rules.
- **Known exception:** a product card fades to a second photo on hover only (`ProductCard.tsx`), and Escape doesn't put the first photo back. It is decorative, isn't drawn where the pointer can't hover, and isn't shown with reduced motion. Focus doesn't show it.

### 5.8 Forms and errors

- The newsletter form (`NewsletterForm.tsx`) checks the address itself. Without JavaScript, Postbox checks it, on its own page.
- The form adds a no-break space on every other submit, so a repeated message is read again.

### 5.9 Dialogs and drawers

- **A press outside:** spread `lightDismiss` (`lib/light-dismiss.ts`) onto the `<dialog>`.
- **The page behind:** every dialog calls `useTouchScrollLock` (`app/lib/touch-scroll-lock.ts`).
- **The cart's description** is a summary such as "2 items, estimated total £78.00".
- **The menu's Account link** sits inside the menu's `<nav>`.
- **Bottom sheets** are `BottomSheet.tsx`: filters and quick add. They open with focus on the heading. Their bar can be dragged, and is also a button that changes the height.

### 5.10 Navigation menus and groups of controls

- The desktop menu is in `Header.tsx`. Tabbing onto "Dogs" shows what's under it. The lesson about stale state came from "Dogs categories, button, expanded".
- **Arrow-key groups:** the category row, product option values, the gallery thumbnails, filter values and chips, the search shortcuts, the 404 suggestions, and the pet, need and collection tiles. `useArrowGroups` (`lib/arrow-groups.ts`) is called once in `root.tsx`. The predictive search results have their own keys.
- **Not in a group:** product cards (each holds several controls), the footer columns, the mobile menu's sections and a page's contents list.
- **Place in the list:** `ListPosition` (`lib/list-position.ts`), as in "Dogs, 2 of 4". It is on the desktop and mobile menus, the footer menus, the category row, filter values and product option values.
- **Known exception, sold-out options:** when the product has one option, its sold-out values are `disabled` buttons, not `aria-disabled` ones. They stay on screen with "(Sold out)", are read in the group as unavailable and keep their place in the count, but Tab and the arrow keys skip them and they can't be chosen. With two or more options a sold-out value stays a link marked "(Sold out)" that Tab and the arrow keys reach. The selected value always stays a link.

### 5.11 Carousels and horizontal rows

- Some rows have no buttons on phones, by the owner's choice: ENGINEERING.md §12 lists them.

### 5.13 Live announcements

- The cart says "<line> added to your cart.", "<line>, quantity 2. Estimated total £40.00." or "<line> removed. Your cart is empty.".
- `announce()` is in `app/lib/live-announcer.ts`. It writes to the `LiveAnnouncer` region.
- When a filter's chip or a cart line goes away, focus moves on: for chips, `useFocusAfterRemoval` in `CollectionBrowse.tsx`.
- Regions rendered by React: search suggestions, the variant price, Load more.

### 5.14 Motion

- The safety net is in `app/app.css`. The accordions (`.pw-disclosure`) gate their own animation, because it runs on `::details-content`.

### 5.15 Moving between pages

- `usePageFocus` (`lib/page-focus.ts`) is called once in `root.tsx`.

## 6. How to test

### 6.1 Automated

- CI runs `npm run a11y` on every release PR.
- `scripts/a11y-check.mjs` covers 22 page views in full (desktop and mobile). It then opens every collection, product and page linked from the header, footer, `/collections` and `/collections/all`. A new import is covered without editing the script.
- `scripts/a11y-keyboard.mjs`, with this shop's details:
  - **Sheets:** the filter and quick add sheets open with focus on the heading. Quick add's photo row is a tab stop when it has more than one photo.
  - **Quick add is on phones only:** product cards show the button at 390px, and none at 768px or 1440px.
  - **The phone footer:** its link groups start closed.
  - **The product page:** Shift+Tab from Add to cart goes back to Increase quantity. The message is "<product>, <chosen option> added to your cart.".
  - **The desktop menu** has sub-menus, so the disclosure checks run.
  - **The newsletter form:** every request to Postbox is answered in the browser.
  - **Arrow keys in groups:** the category row checked is the Dogs page's.
- Its description doesn't list these checks from the shared standard, so test them by hand: quick add's choice and failure steps, a dialog whose opener has gone, a sold-out option's behaviour, a second newsletter failure, and several presses of the newsletter button.

### 6.3 NVDA

- The flows are `product`, `cart`, `menu`, `desktopNav` and `newsletter`. There is none for quick add.
- **The product page:** Tab reaches the option values, with their group name and "current". Add to cart gives "Cart, dialog, 1 item, estimated total …", then "<product> added to your cart.". Escape gives "Add to cart, button". A forced failure gives "alert, Something went wrong updating your cart. Please try again.".
- **The cart drawer:** Increase gives "<line>, quantity 2. Estimated total …"; Remove gives "<line> removed. Your cart is empty.".
- **The phone menu and search:** the menu opens as "Menu, dialog"; a summary reads "Dogs, button, collapsed", then "expanded"; typing reads "3 suggestions for <term>".
- **The desktop menu:** Escape from the panel reads "Dogs categories, button, collapsed".
- **The newsletter form:** no sign-up ever reaches Postbox.

### 6.4 VoiceOver

- The menu and search run at 1024px wide. The flows don't cover quick add.
- No sign-up reaches Postbox. A stray VO+Space on the cart's Checkout or Shop Pay link goes nowhere.
