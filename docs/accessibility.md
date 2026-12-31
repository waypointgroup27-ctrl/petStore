# Accessibility standard

This is the shared accessibility standard for every Waypoint Group shop. A script copies it into each shop from the WaypointGroup repo, so change it there (`shared/docs/accessibility.md`) and never in a shop. Each shop's own names, measurements and known exceptions are in `docs/accessibility-shop.md`, under the same section numbers.

ENGINEERING.md §6 is the short version; this file is the detail behind it. Everything here comes from the W3C pages listed under [Sources](#sources), fetched on 3 December 2026, except where it says it's our own rule or reasoning.

"Cart" here means the shop's cart, whatever the shop calls it. Where a rule covers something a shop doesn't have, the rule stands for when it's added. ENGINEERING.md §12 lists what a shop's code doesn't meet yet.

## Contents

1. [When to read this](#1-when-to-read-this)
2. [Our standard (house rules)](#2-our-standard-house-rules)
3. [WCAG 2.2 in brief](#3-wcag-22-in-brief)
4. [Every WCAG 2.2 success criterion](#4-every-wcag-22-success-criterion)
5. [Deep dives](#5-deep-dives)
6. [How to test](#6-how-to-test)
7. [Sources](#sources)

## 1. When to read this

Read this file before you:

- change UI, CSS, markup, copy, images, icons, forms, dialogs, drawers or menus;
- add a component or page;
- review a pull request that touches any of those; or
- change `scripts/a11y-check.mjs` or any other accessibility test.

Read `docs/accessibility-shop.md` with it.

## 2. Our standard (house rules)

### 2.1 Conformance target

- **WCAG 2.2 Level AA** on every page, at every screen size. WCAG says a "full page" includes each variation the page automatically shows at different screen sizes, so the mobile layout must conform as well as the desktop one (WCAG 2.2 §5.2.2).
- **Plus three AAA criteria as house rules:**

  | Criterion | Level | Why we adopt it |
  | --- | --- | --- |
  | 2.5.5 Target Size (Enhanced) | AAA | Most of our shoppers are on phones. 24px (the AA minimum) is too small to tap reliably. |
  | 2.4.13 Focus Appearance | AAA | Our shops draw a 2px ring with an offset. Holding it to the AAA measure keeps it that way. |
  | 2.3.3 Animation from Interactions | AAA | All motion is gated behind `prefers-reduced-motion`. |

- WCAG advises against requiring AAA for a whole site as a general policy, because not all AAA criteria can be met for all content (§5.2.1, note 2). So we adopt these three, not AAA as a whole.
- Checkout, customer accounts and the cookie banner are Shopify's. WCAG's "complete processes" rule (§5.2.3) means a shop only conforms if every step through to checkout does. Report problems in Shopify's parts; don't hide them.

### 2.2 Pointer and touch targets (2.5.5 AAA, house rule)

1. **Every target is at least 44 × 44 CSS px**, on every breakpoint, for mouse as well as touch. "At least 44 × 44" means a 44px square fits entirely inside the clickable box. That's how the Understanding document measures the 24px minimum, and we measure 44 the same way.
2. **Icon-only buttons are 48 × 48.** That covers the header (menu, search, account, cart), drawer and dialog close buttons, quantity steppers, remove, carousel and gallery arrows, quick add, and the pause control on anything that moves.
   - Header, drawer and dialog icons use a 24px glyph, sized by the shop's icon target and icon glyph tokens (5.1).
   - Small symbols inside a control (plus, minus, trash, a close cross, chevrons, arrows, the quick-add bag) may be 14–20px, but the box is still 48.
   - The icon should look its size too. A 20px glyph in a 44px box reads as small, and people aim at what they see.
3. **Targets never overlap.**
4. **Grow the hit area, not the glyph.** Use padding, `min-h-*`/`min-w-*`, or a positioned `::after`. A product card's title link stretches over the whole card this way, so the card has one link (not an image link and a title link), and its focus ring goes round the whole card, 6px out. A box with `contain: paint` or sideways scrolling clips that ring, so a wrapper like that needs padding on the clipped sides (0.5rem, offset by a negative margin) to make room. Prefer a real box: a `::after` that reaches outside its element can cover a neighbouring target. A second control on a card, such as quick add, is a button above the stretched link, after it in the tab order, and named with the product.
5. **A label is part of its control's target.** Clicking a `<label>` activates its checkbox or radio, so measure the label and input together.
6. **Exceptions are only the ones 2.5.5 allows:**
   - links inside a sentence or block of text;
   - unstyled browser controls;
   - a control with an equivalent 44px control on the same page;
   - essential presentation.
   Even then, the target must meet **2.5.8 (AA)**: at least 24 × 24, or spaced so that 24px circles centred on each undersized target don't overlap another target or its circle.
7. **Lists of links are not "inline".** Header links, footer menus, breadcrumbs, policy links and "Shop all →" links are separate targets and need the full 44px.

### 2.3 Units: rem and em, not px (1.4.4, 1.4.10, 1.4.12)

People enlarge text in two ways:

- **Zoom**, which scales everything.
- **The browser's default font size setting**, which only scales things sized in `rem` or `em`.

W3C's techniques for 1.4.4 are relative units:

- C12: percent font sizes.
- C14: em font sizes.
- C28: text containers sized in em, so the box grows with the text.

The failures are what happens without them:

- F69: text clipped or truncated when it's enlarged.
- F80: form fields that don't grow with the text.
- F94: viewport units on text, which "cannot be resized by zooming or adjusting text-size".

**Use:**

| Unit | Use it for |
| --- | --- |
| `rem` | Font sizes, spacing, component sizes (including target sizes), max widths, layout. Tailwind's spacing scale (`p-4`, `h-11`, `gap-2`) and breakpoints are already rem, so prefer them to arbitrary `[..px]` values. |
| `em` | Values that should follow the element's own font size: an icon beside text (`size-[1em]`), `letter-spacing`, `text-underline-offset`, the gap between an icon and its label. |
| unitless | `line-height` (`leading-tight`, `leading-[1.05]`). |
| `ch` | Measure (line length) of prose, e.g. `max-w-[52ch]`. |
| `px` | Only for hairline borders (≤ 2px), outline width and offset, `box-shadow`, border radius, and the intrinsic size of images and SVGs. Also as the **floor** inside `clamp()`/`max()` for a target size, where the floor is the finger-size minimum (see 5.1). |

**Never:**

- a `px` font size;
- a viewport-unit (`vw`, `svh`) font size without a rem floor;
- a fixed `height` on a box that holds text. Use `min-height`.

For fluid type, write `clamp(<rem min>, <rem + vw>, <rem max>)` and keep the max at most 2.5 times the min (see 5.2 for why).

**Form fields: at least 1rem (16px).** iOS Safari zooms the whole page in when a field under 16px takes focus, and leaves it zoomed in afterwards. Set it once for every field, and don't put `text-sm` on one.

**Minimum text size (house rule): 0.75rem, which is 12px at the default font size.** This applies to every piece of visible text, including badges, captions, prices, legal lines, labels and the text in form fields. WCAG sets no minimum font size. We do, because most shoppers read on phones, and small text is the first thing people with low vision lose. Tailwind's smallest step, `text-xs`, is exactly 0.75rem, so never go below it with an arbitrary value. `npm run a11y` measures every visible text node and field (see 6.1). Text that is visually hidden for screen readers (`.sr-only`) is exempt.

### 2.4 Robustness tests every UI change must pass

These are our own test points, chosen to cover 1.4.4, 1.4.10 and 1.4.12.

| Test | How | Pass means |
| --- | --- | --- |
| Reflow (1.4.10) | 320 CSS px wide at the default font size. That's what 400% zoom does to a 1280px window. | No horizontal scroll, except parts that need two dimensions (WCAG lists data tables, maps, video). No clipped or overlapping text. Nothing lost. |
| Large text (1.4.4) | The browser's **default font size** at 24px (Chrome "Very large") at 390px wide, and at 32px (200%) at 768px and 1440px wide. | The same as above. Text really is larger: nothing stays at its px size. |
| Zoom (1.4.4) | 200% browser zoom at 1440px. | The same as above. |
| Text spacing (1.4.12) | Apply the CSS in 6.2 at 390px and 1440px. | No text clipped, overlapping or cut off. |

`html { font-size: 200% }` is **not** a faithful stand-in for the browser setting. Media queries in `rem`/`em` ignore the root element's font size, so the desktop layout stays active with doubled text and overflows when it wouldn't for a real user. Use the real setting (6.2 shows how in Chrome and Puppeteer).

### 2.5 Focus (2.4.7, 2.4.11, 2.4.13)

- **Every focusable element shows a 2px solid ring with a 2px offset**, from one base rule in the shop's CSS. The ring contrasts at least 3:1 with what's behind it. On dark surfaces it's a light colour.
- **Never remove the ring.** Never animate `outline-color` either: no `transition-colors`, no bare `transition`.
- **Focus is never hidden behind anything that sticks:** a header, a filter bar, an add-to-cart bar or the cookie banner. `scroll-padding-top` and `scroll-padding-bottom` on `html`, set to the height of what sticks, handle normal scrolling. Anything new that sticks to the top or bottom needs the same.
- **A header or bar that slides away while the page scrolls** comes back when keyboard focus lands inside it.

## 3. WCAG 2.2 in brief

- **What it is.** WCAG 2.2 is a W3C Recommendation; the edition fetched is dated 12 December 2024. It has 4 principles (perceivable, operable, understandable, robust), 13 guidelines and 86 success criteria: 31 at Level A, 24 at AA and 31 at AAA. 4.1.1 Parsing is now "obsolete and removed".
- **What changed from 2.1.** WCAG 2.2 adds 9 success criteria:
  - 2.4.11 Focus Not Obscured (Minimum, AA);
  - 2.4.12 Focus Not Obscured (Enhanced, AAA);
  - 2.4.13 Focus Appearance (AAA);
  - 2.5.7 Dragging Movements (AA);
  - 2.5.8 Target Size (Minimum, AA);
  - 3.2.6 Consistent Help (A);
  - 3.3.7 Redundant Entry (A);
  - 3.3.8 Accessible Authentication (Minimum, AA);
  - 3.3.9 Accessible Authentication (Enhanced, AAA).

  Apart from removing 4.1.1, the 2.0 and 2.1 criteria are "essentially the same".
- **Conformance requirements (§5.2)**, all of which must hold:
  1. **Conformance level:** every criterion at the claimed level and below is met.
  2. **Full pages:** no part of a page is excluded, and every responsive variation counts.
  3. **Complete processes:** every page in a process conforms. WCAG's own example is a shop, where every page "from start to finish (checkout)" must conform.
  4. **Only accessibility-supported ways of using technologies.**
  5. **Non-interference:** anything that doesn't conform must not block the rest. For example, it must not trap focus or flash.
- **WCAG 3.0** is a W3C Working Draft (10 September 2026). It isn't a standard, so don't build to it. Build to 2.2.
- **Platform guidance (context only).** Apple's Human Interface Guidelines give 44 × 44 pt as the default control size on iOS and iPadOS, with a 28 × 28 pt minimum. That agrees with our 44px rule.
- **Legal context (not legal advice).**
  - In the UK, the Equality Act 2010 says a service provider "must not discriminate against a person requiring the service by not providing the person with the service" (s.29). It also places a duty to make reasonable adjustments (s.20). WCAG AA is the usual benchmark for showing a website meets those duties.
  - The European Commission lists e-commerce among the services the European Accessibility Act covers. That matters if the shop sells to EU consumers.
  - Get legal advice for anything beyond this.

## 4. Every WCAG 2.2 success criterion

N/A means it doesn't apply to anything our shops have today. Re-check when that changes (for example, adding product video brings in 1.2.x). "Shopify's" means the part is rendered by Shopify, not the shop's repo. `docs/accessibility-shop.md` says how the shop meets a criterion where that is particular to it.

| SC | Name | Level | What it asks for | What it means here |
| --- | --- | --- | --- | --- |
| [1.1.1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html) | Non-text Content | A | Every image, icon and control has a text alternative that does the same job. | Product and collection images take descriptive `alt`; decorative ones `alt=""`. Icon buttons are named on the button, icon hidden. |
| [1.2.1](https://www.w3.org/WAI/WCAG22/Understanding/audio-only-and-video-only-prerecorded.html) | Audio-only and Video-only (Prerecorded) | A | Audio-only and video-only recordings have an alternative. | N/A: no audio or video today. Applies if a product video is added. |
| [1.2.2](https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html) | Captions (Prerecorded) | A | Recorded video with sound has captions. | N/A today. Any product video needs captions. |
| [1.2.3](https://www.w3.org/WAI/WCAG22/Understanding/audio-description-or-media-alternative-prerecorded.html) | Audio Description or Media Alternative (Prerecorded) | A | Recorded video has audio description or a text alternative. | N/A today. |
| [1.2.4](https://www.w3.org/WAI/WCAG22/Understanding/captions-live.html) | Captions (Live) | AA | Live video has captions. | N/A: no live media. |
| [1.2.5](https://www.w3.org/WAI/WCAG22/Understanding/audio-description-prerecorded.html) | Audio Description (Prerecorded) | AA | Recorded video has audio description. | N/A today. |
| [1.2.6](https://www.w3.org/WAI/WCAG22/Understanding/sign-language-prerecorded.html) | Sign Language (Prerecorded) | AAA | Sign language for recorded audio. | N/A today (AAA). |
| [1.2.7](https://www.w3.org/WAI/WCAG22/Understanding/extended-audio-description-prerecorded.html) | Extended Audio Description (Prerecorded) | AAA | Extended audio description. | N/A today (AAA). |
| [1.2.8](https://www.w3.org/WAI/WCAG22/Understanding/media-alternative-prerecorded.html) | Media Alternative (Prerecorded) | AAA | Full text alternative for recorded media. | N/A today (AAA). |
| [1.2.9](https://www.w3.org/WAI/WCAG22/Understanding/audio-only-live.html) | Audio-only (Live) | AAA | Alternative for live audio. | N/A (AAA). |
| [1.3.1](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) | Info and Relationships | A | Structure shown visually is in the markup too. | Real headings, lists, `<nav>`, `<main>`, `<label>`, `<fieldset>`/`<legend>` for variant options and filters. No div soup (ENGINEERING.md §5). |
| [1.3.2](https://www.w3.org/WAI/WCAG22/Understanding/meaningful-sequence.html) | Meaningful Sequence | A | Reading order in the code makes sense. | DOM order matches visual order; no CSS `order` that reorders meaning. |
| [1.3.3](https://www.w3.org/WAI/WCAG22/Understanding/sensory-characteristics.html) | Sensory Characteristics | A | Instructions don't rely only on shape, position, size or sound. | Never "tap the icon on the right"; name the control. |
| [1.3.4](https://www.w3.org/WAI/WCAG22/Understanding/orientation.html) | Orientation | AA | Works in portrait and landscape. | Never lock orientation. |
| [1.3.5](https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html) | Identify Input Purpose | AA | Fields about the user say what they are (`autocomplete`). | Every field about the shopper takes `type` and `autocomplete`; the newsletter email has `autocomplete="email"` and `type="email"`. Accounts and checkout are Shopify's. |
| [1.3.6](https://www.w3.org/WAI/WCAG22/Understanding/identify-purpose.html) | Identify Purpose | AAA | The purpose of icons and regions can be determined. | AAA. Landmarks and named icon buttons cover most of it. |
| [1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) | Use of Color | A | Colour isn't the only way to show something. | Sale, sold out and selected states also use text, borders or icons. A colour swatch has the colour's name in words, and a ticked one gets a ring. |
| [1.4.2](https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html) | Audio Control | A | Audio that plays by itself can be stopped. | N/A: no autoplay audio. |
| [1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) | Contrast (Minimum) | AA | Text contrast 4.5:1 (3:1 for large text). | The palette must meet it, and each pair's measured ratio is recorded beside the colours (5.6). Check every new pair there before it's used. |
| [1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html) | Resize Text | AA | Text can be resized to 200% without losing content or function. | Font sizes in rem; see the units deep dive and the large-text test. |
| [1.4.5](https://www.w3.org/WAI/WCAG22/Understanding/images-of-text.html) | Images of Text | AA | Use real text, not pictures of text. | Logos are allowed. Banners and tiles use live text over images. |
| [1.4.6](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) | Contrast (Enhanced) | AAA | Text contrast 7:1 (4.5:1 large). | AAA. The palette must aim for 7:1 body text (a house target); we don't claim the criterion. |
| [1.4.7](https://www.w3.org/WAI/WCAG22/Understanding/low-or-no-background-audio.html) | Low or No Background Audio | AAA | Speech recordings have little background noise. | N/A (AAA). |
| [1.4.8](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html) | Visual Presentation | AAA | User can choose colours, line length ≤ 80 characters, etc. | AAA. We cap prose at about 52–62ch. |
| [1.4.9](https://www.w3.org/WAI/WCAG22/Understanding/images-of-text-no-exception.html) | Images of Text (No Exception) | AAA | No images of text at all. | AAA. Logo excepted. |
| [1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) | Reflow | AA | No two-way scrolling at 320 CSS px wide (400% zoom). | Every page works at 320px; `npm run a11y` checks it. |
| [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) | Non-text Contrast | AA | Control boundaries, states and meaningful graphics have 3:1 contrast. | Input borders, focus rings and selected swatch or pill states are all 3:1. |
| [1.4.12](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) | Text Spacing | AA | Nothing breaks when users increase line, paragraph, letter and word spacing. | No fixed heights on text boxes; test with the text-spacing CSS below. |
| [1.4.13](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html) | Content on Hover or Focus | AA | Content shown on hover or focus can be dismissed, hovered and stays put. | A desktop menu's panel: Escape closes it, the pointer can move into it, it stays until you leave. A card's second photo: Escape puts it away (5.7). |
| [2.1.1](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) | Keyboard | A | Everything works with a keyboard. | Menus, drawers, gallery, option picker, quantity controls, filters, sort, Load more. |
| [2.1.2](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html) | No Keyboard Trap | A | Focus never gets stuck. | Drawers trap focus only while open and release it on close. |
| [2.1.3](https://www.w3.org/WAI/WCAG22/Understanding/keyboard-no-exception.html) | Keyboard (No Exception) | AAA | Everything works with a keyboard, no exceptions. | AAA. We meet it today; keep it that way. |
| [2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html) | Character Key Shortcuts | A | Single-key shortcuts can be turned off or remapped. | N/A: we add none. Don't add any. |
| [2.2.1](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html) | Timing Adjustable | A | Time limits can be turned off, adjusted or extended. | No time limits. Shopify's checkout is outside the shop's repo. |
| [2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) | Pause, Stop, Hide | A | Moving, blinking or auto-updating content can be paused. | An announcement bar, ticker or carousel must not move by itself without a pause control, and stands still for reduced motion. |
| [2.2.3](https://www.w3.org/WAI/WCAG22/Understanding/no-timing.html) | No Timing | AAA | No time limits at all. | AAA. Met today. |
| [2.2.4](https://www.w3.org/WAI/WCAG22/Understanding/interruptions.html) | Interruptions | AAA | Interruptions can be postponed. | AAA. The cookie banner is Shopify's. |
| [2.2.5](https://www.w3.org/WAI/WCAG22/Understanding/re-authenticating.html) | Re-authenticating | AAA | Re-logging in doesn't lose data. | AAA. Customer accounts are Shopify's. |
| [2.2.6](https://www.w3.org/WAI/WCAG22/Understanding/timeouts.html) | Timeouts | AAA | Warn about data loss from inactivity. | AAA. N/A. |
| [2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) | Three Flashes or Below Threshold | A | Nothing flashes more than three times a second. | No flashing content. |
| [2.3.2](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes.html) | Three Flashes | AAA | Nothing flashes at all. | AAA. Met. |
| [2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) | Animation from Interactions | AAA | Motion triggered by interaction can be turned off. | **House rule**. All motion uses `motion-safe:`; the shop's CSS has a reduced-motion safety net (5.14). |
| [2.4.1](https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html) | Bypass Blocks | A | A way to skip repeated blocks. | "Skip to content" link before the header. A collection page with many controls before its products can add "Skip to products". |
| [2.4.2](https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html) | Page Titled | A | Pages have descriptive titles. | Each route's `meta` sets a title ending in the shop name. |
| [2.4.3](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) | Focus Order | A | Focus order keeps meaning. | Focus goes into drawers when they open and back to the trigger when they close. A new page's heading takes it (5.15). |
| [2.4.4](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html) | Link Purpose (In Context) | A | Link text (with its context) says where it goes. | No "click here". Card links include the product name. |
| [2.4.5](https://www.w3.org/WAI/WCAG22/Understanding/multiple-ways.html) | Multiple Ways | AA | More than one way to find a page. | Menu, search and collection pages. |
| [2.4.6](https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html) | Headings and Labels | AA | Headings and labels describe their topic or purpose. | One h1 per page; labelled form fields. |
| [2.4.7](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) | Focus Visible | AA | Keyboard focus is visible. | 2px ring on everything (2.5); `npm run a11y` checks every tab stop. |
| [2.4.8](https://www.w3.org/WAI/WCAG22/Understanding/location.html) | Location | AAA | Users can tell where they are. | AAA. `aria-current` on the current page in the header nav and the collection category links. |
| [2.4.9](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-link-only.html) | Link Purpose (Link Only) | AAA | Link text alone says where it goes. | AAA. Aim for it. |
| [2.4.10](https://www.w3.org/WAI/WCAG22/Understanding/section-headings.html) | Section Headings | AAA | Sections have headings. | AAA. Met on main pages. |
| [2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) | Focus Not Obscured (Minimum) | AA | A focused element is never completely hidden by our own content. | `scroll-padding` keeps focus clear of a sticky header, a filter bar, an add-to-cart bar and Shopify's cookie banner, which covers the bottom until it is answered (2.5). |
| [2.4.12](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-enhanced.html) | Focus Not Obscured (Enhanced) | AAA | No part of the focused element is hidden. | AAA. Aim for it. |
| [2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html) | Focus Appearance | AAA | The focus indicator is big enough and contrasts 3:1 with its unfocused state. | **House rule**. Our 2px solid ring with 2px offset meets the area; keep it 3:1 on every surface. |
| [2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html) | Pointer Gestures | A | Multi-point or path gestures have a single-pointer alternative. | Anything swiped also has buttons or thumbnails, or scrolls with the browser's own one-finger scrolling. |
| [2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html) | Pointer Cancellation | A | Actions fire on release, and can be cancelled. | Use native `click`, not `pointerdown`/`touchstart`. |
| [2.5.3](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) | Label in Name | A | A control's accessible name contains its visible text. | e.g. the logo link's name must contain the brand shown; the cart link's name starts with what's visible and contains the count shown. |
| [2.5.4](https://www.w3.org/WAI/WCAG22/Understanding/motion-actuation.html) | Motion Actuation | A | Shake or tilt actions have alternatives and can be off. | N/A: none. |
| [2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html) | Target Size (Enhanced) | AAA | Pointer targets at least 44 × 44 CSS px (with exceptions). | **House rule**: every target, every breakpoint. See the target-size deep dive. |
| [2.5.6](https://www.w3.org/WAI/WCAG22/Understanding/concurrent-input-mechanisms.html) | Concurrent Input Mechanisms | AAA | Don't block mouse, touch, keyboard or pen. | AAA. Never disable an input type. |
| [2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | Dragging Movements | AA | Anything done by dragging can also be done without dragging. | Carousels and scroll rows have buttons (5.11 covers exceptions). A price slider has a Min and a Max field under it, and arrow keys move its handles. |
| [2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | Target Size (Minimum) | AA | Pointer targets at least 24 × 24 CSS px, or spaced so 24px circles don't overlap. | The legal floor. Our 44px house rule is stricter. |
| [3.1.1](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html) | Language of Page | A | The page language is set. | `<html lang>` from the storefront locale. |
| [3.1.2](https://www.w3.org/WAI/WCAG22/Understanding/language-of-parts.html) | Language of Parts | AA | Passages in another language are marked. | Mark any non-English copy with `lang`. |
| [3.1.3](https://www.w3.org/WAI/WCAG22/Understanding/unusual-words.html) | Unusual Words | AAA | Unusual words are explained. | AAA. |
| [3.1.4](https://www.w3.org/WAI/WCAG22/Understanding/abbreviations.html) | Abbreviations | AAA | Abbreviations are expanded. | AAA. |
| [3.1.5](https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html) | Reading Level | AAA | Text readable at lower-secondary level, or a simpler version exists. | AAA. Write plainly. |
| [3.1.6](https://www.w3.org/WAI/WCAG22/Understanding/pronunciation.html) | Pronunciation | AAA | Pronunciation is available where meaning depends on it. | AAA. N/A. |
| [3.2.1](https://www.w3.org/WAI/WCAG22/Understanding/on-focus.html) | On Focus | A | Focusing something doesn't change context. | Focus never opens a drawer or navigates. |
| [3.2.2](https://www.w3.org/WAI/WCAG22/Understanding/on-input.html) | On Input | A | Changing a setting doesn't change context unexpectedly. | Sort and filters update results in place and announce it; no surprise navigation away. |
| [3.2.3](https://www.w3.org/WAI/WCAG22/Understanding/consistent-navigation.html) | Consistent Navigation | AA | Repeated navigation stays in the same order. | Header, footer and menus are shared components. |
| [3.2.4](https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html) | Consistent Identification | AA | Things that do the same job are named the same. | The add button and the cart have one name each, used everywhere; same icon names everywhere. |
| [3.2.5](https://www.w3.org/WAI/WCAG22/Understanding/change-on-request.html) | Change on Request | AAA | Context changes happen only on request. | AAA. |
| [3.2.6](https://www.w3.org/WAI/WCAG22/Understanding/consistent-help.html) | Consistent Help | A | Help (contact details, help pages) appears in the same relative order on every page. | Contact, delivery and returns links live in the shared footer, in the same order. |
| [3.3.1](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) | Error Identification | A | Input errors are identified and described in text. | Newsletter, search, add-to-cart and cart errors in text, `role="alert"`. |
| [3.3.2](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html) | Labels or Instructions | A | Inputs have labels or instructions. | Visible labels (or a visible heading plus `aria-label`) on every field. |
| [3.3.3](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html) | Error Suggestion | AA | Errors come with a suggestion for fixing them. | e.g. "Enter an email address like name@example.com". |
| [3.3.4](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) | Error Prevention (Legal, Financial, Data) | AA | Legal/financial submissions can be reversed, checked or confirmed. | Checkout is Shopify's; the cart lets people review and change lines. |
| [3.3.5](https://www.w3.org/WAI/WCAG22/Understanding/help.html) | Help | AAA | Context-sensitive help is available. | AAA. |
| [3.3.6](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-all.html) | Error Prevention (All) | AAA | All submissions can be reversed, checked or confirmed. | AAA. |
| [3.3.7](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) | Redundant Entry | A | Don't make people re-enter what they've already given in the same process. | We don't collect multi-step data; checkout is Shopify's. |
| [3.3.8](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html) | Accessible Authentication (Minimum) | AA | Logging in doesn't need a memory or puzzle test, unless helped. | Customer accounts use Shopify's one-time-code login. |
| [3.3.9](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-enhanced.html) | Accessible Authentication (Enhanced) | AAA | Like 3.3.8, with fewer exceptions. | AAA. Shopify's login. |
| [4.1.1](https://www.w3.org/TR/WCAG22/#parsing) | Parsing | removed | Obsolete and removed in WCAG 2.2. | Nothing to do; still write valid HTML. |
| [4.1.2](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) | Name, Role, Value | A | Every control exposes its name, role, state and value. | Native elements first; `aria-expanded`, `aria-controls`, `aria-current`, `aria-pressed` where needed. |
| [4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) | Status Messages | AA | Status messages are announced without moving focus. | Cart updates, search and filter counts, Load more, option choices and form results use `role="status"` (errors `role="alert"`). |

## 5. Deep dives

### 5.1 Target size

**Do:**

```tsx
// Icon-only button: 48px box, 24px glyph, name on the button, icon hidden.
// Use the shop's 48px icon button class if it has one.
<button type="button" aria-label="Close menu" className="inline-flex size-icon-target items-center justify-center">
  <CloseIcon />
</button>

// Text links in a list: the row is the target, not the words.
<Link to={to} className="inline-flex min-h-11 items-center">{title}</Link>

// A small visual chip with a big hit area: pad the box, or extend it with ::after.
<a className="relative inline-flex min-h-11 items-center after:absolute after:-inset-y-2 after:inset-x-0">…</a>
```

**Rows of icon buttons that must fit a phone.** A header holds three or four 48px icons and a logo in about 360px. If the icons are `3rem`, a 24px default font makes them 72px and the row no longer fits. Size them so they grow with the text only while there's room, and never drop below the finger minimum:

```css
/* 48px minimum; grows up to 3rem with the user's font size while the viewport has space. */
--spacing-icon-target: clamp(48px, 12.5vw, 3rem);
--spacing-icon-glyph: clamp(24px, 6.25vw, 1.5rem);
```

**The desktop menu needs room.** Start it at a `rem` breakpoint where the whole row fits, and use the menu button below that. Each top-level item with a sub-menu brings its own 48px disclosure button, so check the row still fits when one is added. At a larger default font size, a `rem` breakpoint moves up too, so the menu button takes over instead of the menu overflowing.

**Text links with an underline** are 44px boxes themselves, with the underline painted just under the text (a 1px background gradient), so it still hugs the words. An invisible `::after` that reaches outside the box was tried first and dropped: when links wrap onto two rows, the hit areas overlapped their neighbours.

**Don't:**

- `size-5` icon in `h-8` button;
- footer links with `min-h-8`;
- a "Shop all →" text link 25px tall;
- a disclosure chevron button `w-6`.

Every one of those was on our first shop before December 2026.

### 5.2 Text resize and units

1.4.4 says text can be resized to 200% "without assistive technology", meaning with at least one of the browser's mechanisms: zoom, or the text-size setting.

- **Font sizes:** `rem` or Tailwind's `text-*` scale.
- **Fluid headings:** `clamp(2.25rem, 1.5rem + 2.5vw, 4.5rem)`. Two parts matter:
  - The **rem part of the middle value** makes the heading respond to the text-size setting. A pure `6vw` middle value doesn't.
  - The **max ≤ 2.5 × min** rule is our reasoning, not WCAG text. At Chrome's 500% zoom the viewport is so narrow that `clamp` falls to its minimum, which then shows at 5 × min. That's at least twice the largest size the heading could have had at 100% (the max) only when max ≤ 2.5 × min. So zoom can always reach 200%.
- **Text inputs** grow with the text (F80). Size them with rem padding and `min-h`, never a fixed px height.
- **Boxes around text** use `min-height`, not `height` (C28, F69). Clipped text is a failure even when it's "only" a label.

### 5.3 Reflow (1.4.10)

- At 320 CSS px wide, nothing scrolls sideways except content that needs two dimensions (data tables, maps, video) and deliberate horizontal scrollers (product rows) whose items are each reachable by keyboard and buttons (5.11 has the exceptions).
- Long product names wrap: `break-words`, `min-w-0` on flex and grid children.
- A full page includes each responsive variation, so check the mobile layout as carefully as the desktop one.

### 5.4 Text spacing (1.4.12)

Users may set line height 1.5, paragraph spacing 2em, letter spacing 0.12em and word spacing 0.16em, and nothing may be lost. In practice:

- no fixed heights on text containers;
- no `overflow: hidden` on boxes whose text could grow;
- `line-clamp` only where the full text is available elsewhere (a card title that links to the product page is fine);
- truncated text (`truncate`) only where the full text is on the same page (a sticky bar that repeats the h1, for example).

### 5.5 Focus

- **Visible (2.4.7).** The base ring applies to every focusable element; components can restyle it, not remove it.
- **Not obscured (2.4.11).** The element can't be entirely hidden by our content.
  - Sticky bars need `scroll-padding`.
  - The skip link sits above the header (higher `z-index`) when focused.
  - Content the user opened (a drawer) may cover the page; that's allowed.
- **Appearance (2.4.13, house rule).** The ring must be at least as big as a 2 CSS px perimeter of the component, and contrast 3:1 between focused and unfocused pixels. A 2px solid outline around the whole component meets the area. A 1px ring, an underline-only change or a soft glow doesn't.

### 5.6 Contrast

- **Text:** 4.5:1, or 3:1 for large text (1.4.3). Logos and brand names are exempt; decorative and disabled text too.
- **Loading:** never fade text to show it's loading: at 60% opacity, body text dropped to about 3.7:1 on our first shop. Say it in words ("(updating)" in the cart, "Loading orders…"), or run a loading bar along the top of the list, as for search suggestions and product lists.
- **Non-text (1.4.11):** 3:1 for the parts that identify a control and its state against adjacent colours. That covers input borders, checkbox and radio outlines, the selected swatch or pill, focus rings and the quantity stepper's border.
- **The palette** must meet these, with 7:1 for body text and 4.5:1 for secondary text as house targets. Record its targets and every pair's measured ratio beside the colours in the shop's CSS. A change to a colour updates them.

### 5.7 Content on hover or focus (1.4.13)

Anything that shows on hover or on focus, such as a desktop menu's panel or a product card's second photo, must be:

- **dismissible:** Escape closes it without moving the pointer or focus;
- **hoverable:** the pointer can move from the trigger into what appeared;
- **persistent:** it stays until the pointer or focus leaves, or Escape.

**A desktop menu with panels** opens on hover and on focus within.

**A product card that swaps to a second photo:**

- Escape puts the first photo back without moving the pointer or focus, until either leaves the card.
- The second photo sits inside the card the pointer is already on, so it's hoverable.
- It is decorative (`alt=""`), because the product page shows the same photo with its alt text.
- It is never drawn on a touch screen.

The browser's own `title` tooltips are exempt, but don't rely on them for information.

### 5.8 Forms and errors (1.3.5, 3.3.1–3.3.3, 4.1.3)

- Every field has a visible label, or a visible heading plus `aria-label` for a single obvious field.
- Use `type` and `autocomplete` (`email`).
- Errors are text, near the field, tied with `aria-describedby`, announced with `role="alert"`, and say how to fix them.
- Success is `role="status"`.
- **Tie only the field's own error to it.** A result that isn't about the field (a server failure, a success) is spoken by its live region alone. When NVDA's focus was in the field, a live region that also described the field was read twice.
- **Check the field yourself, with `noValidate` on the form.** Chrome's validation bubble disappears after a few seconds, so the error isn't left on screen in words. After a failed submit, NVDA also read the bubble's message again on every keystroke (on our first shop's newsletter form). Show your own message in the `role="alert"` under the field, set `aria-invalid`, and keep focus in the field. Without JavaScript, whatever receives the form checks it.
- **A repeat of the same message must still change the region,** or it isn't read again. Add a no-break space to a repeat.
- Never disable a focused button. Use `aria-disabled` and guard the handler (ENGINEERING.md §6). NVDA then says "unavailable" while it's busy, and focus stays put.

### 5.9 Dialogs and drawers (WAI-ARIA APG: Dialog (Modal))

- **Use `<dialog>` with `showModal()`.** It gives the focus trap and `inert` background for free.
- **On open,** focus moves into the dialog: the heading (with `tabIndex={-1}`) or the first control.
- **Tab and Shift+Tab** wrap inside the dialog. **Escape** closes it.
- **A press outside** closes it too, and does nothing else. Don't use `closedby="any"`: Safari's engine closes the dialog, then sends the same tap to the page underneath, which can open the cart or follow a link. Don't put a click handler on the `<dialog>` either: NVDA says "clickable" when it opens. Listen on the page from one shared helper instead. The Close button stays, for everyone who can't press outside.
- **On close,** focus returns to the trigger. If the trigger has gone from view (the window crossed a breakpoint while the dialog was open), move focus to the control for that dialog that is showing, or, for the menu, to the header's first link.
- **Name** the dialog with `aria-labelledby` pointing at its visible heading or label.
- **Describe it, or keep its loose text in landmarks.**
  - When a dialog opens, NVDA reads its description. If it has none, NVDA reads every piece of text and every link in it that isn't in a landmark, list or control.
  - On our first shop's cart drawer, that meant the total, the tax note, "Checkout Checkout" and Shop Pay's checkout URL, read out letter by letter.
  - So the cart has `aria-describedby` pointing at a short visually hidden summary (the number of items and the total). Its count badge is `aria-hidden`, because the summary says it.
  - Every link in the menu dialog sits inside the menu's `<nav>`, the Account link too, so none is read as a description.
  - Keep a Close button that takes focus first outside that `<nav>`, and don't give the nav the dialog's name. With the button inside and both named "Menu", NVDA said "Menu" three times on opening.
  - A hint used through a field's `aria-describedby` is `hidden`, not visually hidden. Visually hidden, it was read as the dialog's description too, so NVDA said it three times.
- **Announce from inside it.** A modal dialog makes the rest of the page inert, and screen readers ignore live regions there. Use `announce()`, which writes to the dialog's own region (5.13).
- **The close button** is a 48px icon button named "Close …". Keep it 0.5rem in from the dialog's edge: dialogs clip, and its focus ring needs 4px.
- **The page behind stays still.** `overflow: hidden` on the body does it, except in Safari on iPhone, so every dialog also needs a touch scroll lock, and its scrolling list has `overscroll-contain`. Pinch zoom and moving round a zoomed page must still work (1.4.4).
- **Bottom sheets** that open on a tap (filters, quick add) must not draw a ring on a control nobody chose: put focus on the heading, or on Close. If a sheet's bar can be dragged down to close or up for more height, the bar is also a button that changes the height, and Close closes, so nothing needs a drag (2.5.7). In windows under 30rem high the whole sheet scrolls, so its bar and footer can't squeeze out the content (1.4.10).
- **Quick add's sheet:**
  - It is named by its heading and described by the product's name and price.
  - A row of photos that scrolls sideways is a named group and a tab stop when it holds more than fits, so the arrow keys scroll it. Each photo has its own alt text. Where there may be no finger to swipe with, Previous and Next buttons move the row; at an end the button is `aria-disabled`, never hidden or `disabled`, so it keeps focus.
  - Each thing to choose is a `<fieldset>` named by its `<legend>`, in a `data-arrow-group`. The legend may be visually hidden when it is the only one and the heading has said it.
  - A value that is a toggle button uses `aria-pressed`, is named with its place in the list (5.10), and says so when picked.
  - With two or more things to choose, a later pick that can no longer be bought is dropped, and that is said, so nobody holds a choice that isn't for sale.
  - Until every choice is made, the add button is `aria-disabled` and says what to choose. Pressing it moves focus to the first value to pick, and says what to choose on screen and aloud.
  - When an add closes the sheet and opens the cart, closing the cart returns focus to the card's quick add button.
  - A failed add is said in the sheet's `role="alert"`, with focus still on the add button. The message goes once another value is pressed, because it was about the last choice. It is part of the sheet's description when the failure is what opened it.

### 5.10 Navigation menus and groups of controls (WAI-ARIA APG: Disclosure)

- **A desktop header that is a row of plain links** needs only this: Tab walks them in order, and the current page's link is `aria-current="page"`. The disclosure rules below are for a header with sub-menus, and for when one is added.
- **Top-level desktop items** with a sub-menu are a link plus a separate disclosure `<button>` with `aria-expanded` and `aria-controls`. Enter and Space toggle it.
- **Focus anywhere in an item opens its panel,** as hover does, so tabbing onto it shows what's under it. While it's open its links are in the Tab order. Only one panel is open at a time.
- **Arrow keys:** ArrowDown from the link or the button enters the panel. Inside it, Up and Down move within a column and Left and Right across, by where the links are drawn; ArrowUp from the top row returns to the button; Home and End jump to the first and last link. On the top-level links, ArrowLeft and ArrowRight move between items. Arrows with a modifier key are left to the browser.
- **Escape from inside the panel:**
  1. set `aria-expanded="false"`;
  2. wait a full frame (two `requestAnimationFrame` callbacks);
  3. move focus to the button;
  4. hide the panel.

  When the state changed in the same frame that focus arrived, NVDA read the old state on our first shop: "<name> categories, button, expanded". Hiding the panel last keeps focus from falling to `<body>` while it waits.
- **Don't use `role="menu"`** for site navigation. The disclosure pattern is the one the APG uses for a navigation menu.
- **The mobile menu** is a modal drawer whose sections are `<details>`/`<summary>`. Each `summary` is a 44px+ target.
- **Groups of like controls take the arrow keys too:** category rows, product option values (quick add's too), gallery thumbnails, filter values and chips, search shortcuts, suggestions on the 404 page, and rows of tiles. Mark the group's element `data-arrow-group`; one shared helper, called once for the whole app, does the rest.
  - Left and Right go to the previous and next item in reading order and wrap. Up and Down go to the nearest item in the row above or below, and do nothing in a single row, so the page still scrolls. Home and End are left to the page: focus sits on these links whenever you tab through them, so taking those keys would stop them scrolling.
  - Moving focus never follows a link or ticks a box; Enter or Space does.
  - Tab still reaches every item. This isn't a roving tabindex: these are links and checkboxes that screen-reader users expect to tab through, and a single tab stop would hide the rest of the row from anyone who doesn't know about the arrows.
  - Not for product cards (a grid of them is long, and each can hold several controls), text fields (their arrows move the caret), or lists of text links such as a header's plain links, the footer columns, the mobile menu's sections and a page's contents list, which read like a list of headings and are reached faster by Tab or a screen reader's links list. The predictive search results follow 5.12.
- **Product option values** are a `<fieldset>` named by its `<legend>`.
  - Where a value is a link to the product's URL with that choice, choosing works before JavaScript loads and the choice can be shared. The chosen value is marked `aria-current="true"` (a screen reader says "current").
  - The chosen state is never colour alone: the value's name is in words, and it's filled or bordered.
  - Choosing a value updates the page in place, keeps focus on that value, and announces it with the price, or that it's sold out.
  - If a page opens with nothing chosen, no value is current, and the add button says what to choose and is `aria-disabled`. Pressing it moves focus to the first value and says what to choose.
  - An option with a single value is a line of text, not a control.
- **Each item says where it is in its list:** "<name>, 2 of 4". The desktop and mobile menus (top level and each section, where "Shop all" is 1), the footer menus and policy links, category rows, filter values and product option values all end their accessible name with a visually hidden ", 2 of 4". Native lists only give their length once, on the way in, and nothing as focus moves between the links. It goes after the visible text, so the name still starts with what's on screen (2.5.3). A list of one says nothing.
  - The hidden text is absolutely positioned, so put the link inside a positioned box (`relative`) when it sits in a sideways scroller; otherwise the text is placed at the scroller's far end and widens the page (it did, on our first shop's category row).
- **Sold-out product options are `aria-disabled` buttons, never `disabled`.** They stay on screen with "Sold out" in words, are read in the group as unavailable, and keep their place in the count. Tab and the arrow keys reach them, so a keyboard or screen reader user learns the option exists; pressing one says it is sold out and chooses nothing. Quick add's work the same way.
  - With two or more options, a value may be sold out only with the other options' current choices and in stock in another combination. Then it stays a control that can be chosen, marked "(Sold out)", and Tab and the arrow keys reach it.
  - A sold-out value that is already the chosen one stays a link, marked current, so the page still says what's chosen. The add button then reads "Sold out" and can't add it.

### 5.11 Carousels and horizontal rows (APG: Carousel; 2.2.2, 2.5.7)

- **Nothing auto-rotates without a pause control.** Rotation stops when anything inside receives focus.
- **Previous and next are buttons** (48px). They don't move focus, so they can be pressed repeatedly.
- **Swipe and drag always have a button alternative** (2.5.7). A row without buttons is an exception that only the owner can choose. Record it in `docs/accessibility-shop.md` and ENGINEERING.md §12.
- **Even with that exception, the keyboard must reach everything.** A row whose items are links scrolls each one into view as Tab reaches it. A row whose items can't take focus needs buttons, or to be a tab stop that the arrow keys scroll.
- **A row that goes round** marks the copied item `aria-hidden`, so a screen reader meets each item once. Without JavaScript it stops at the last item.

### 5.12 Predictive search (APG: Combobox)

The search field is a combobox if it shows suggestions:

- Down Arrow moves into the suggestions;
- Escape closes them;
- Enter accepts the highlighted one.

If suggestions are a plain list of links below the field, keep them in the Tab order and announce the result count with `role="status"`.

### 5.13 Live announcements (4.1.3)

- Cart changes, search result counts, Load more, sort and filter changes, option choices, and form results are announced with `role="status"`. Errors use `role="alert"`.
- The region must exist before its text changes.
- **Say what happened, once, when it has finished.**
  - The cart says that a line was added, its new quantity with the total, or that it was removed (and that the cart is now empty). `<line>` in this file is the product and its chosen options.
  - Search says how many suggestions there are for the words typed.
  - It doesn't say "Updating…", and doesn't count every optimistic step.
  - A failure says nothing here, because its `role="alert"` explains it.
- **From script, use `announce(message)`.** It writes to the live region inside the open modal dialog, else to the page's own. The timing it uses comes from NVDA 2026.3 with Chrome:

  | Rule | Why |
  | --- | --- |
  | Never write to a region outside an open modal dialog. | The page behind is inert. NVDA said nothing for a quantity change made inside our first shop's cart drawer while the message went to a region outside it. |
  | Wait about 1 s, until focus has settled. | NVDA cuts speech short when focus moves, and opening a drawer moves focus. |
  | Give the region a silent change first (an empty `<span>`). | NVDA can drop the first update to a region in a dialog that has just opened (the owner's earlier testing). |
  | Replace the text in one step; don't empty it and refill it. | NVDA can ignore a region that is emptied and refilled moments apart (the owner's earlier testing). A repeat gets a trailing no-break space so the text still changes. |
  | Clear it about 3 s later. | Otherwise NVDA can re-read the old message when focus comes back into the dialog (the owner's earlier testing). |
- **When the control that was pressed goes away** (a filter's chip, a cart line), move focus to what took its place, else to where the group starts.
- A region rendered by React (search suggestions, a variant's price, a filter panel's match count, the count after Load more) keeps its own text. Write `aria-atomic="true"` on short ones.

### 5.14 Motion (2.3.3, house rule)

- Animate with Tailwind's `motion-safe:` variants.
- The shop's main CSS file has a `prefers-reduced-motion` safety net that shortens any remaining animation. Its selectors don't reach `::details-content`, so folding sections that animate it gate their own.
- Folding sections open and close at once under `prefers-reduced-motion: reduce`. The expanded state changes at the press, not at the end of the animation.
- A scroll timed in JavaScript isn't covered by that safety net, so it asks for itself: it jumps under `prefers-reduced-motion: reduce`, and stops at once when the reader scrolls, taps or presses a key. Focus moves to the destination's heading at the start, not at the end.
- Nothing essential depends on motion.

### 5.15 Moving between pages (2.4.3, 4.1.3)

Following a link swaps the page without a page load, so nothing tells a screen reader, and focus falls to `<body>` with the content that held it. One helper, called once for the whole app, does one of these after each navigation:

- **The new page's `<h1>` takes focus,** without scrolling. That says where the shopper is, and Tab goes on from there. Keyboard users see the usual ring; mouse and touch users don't.
- **Focus stays put and `announce()` says the page's title** when moving it would get in the way: a dialog is open, Back returned to a place further down the page, or the link that was followed is still there (a category tile).
- **Nothing,** on the first load, on the same page (filters, sort, a variant, Load more, a `#` link), on a product option that's another product (its own message says so), and on an error page (it takes focus itself). For search, other words are another page.

Never do two of them: the page would be announced twice. Back also closes the cart, search or menu if one is open, because they would cover the page it goes to. Every page needs an `<h1>` inside `<main id="main-content">`.

## 6. How to test

The scripts below have the same names in every shop. Each shop's copy uses its own pages, products and wording, and checks only what the shop has. `docs/accessibility-shop.md` lists those, and what its copy doesn't check: test that by hand.

### 6.1 Automated: `npm run a11y`

Start the dev server first. `npm run a11y` runs two scripts. CI runs it on every release PR at least.

**`scripts/a11y-check.mjs`** covers every kind of page in full, at 1440px and 390px, then every linked page for targets and text size. Add each new kind of page to its list as it's built. It checks:

- axe-core for WCAG 2.2 A/AA, plus 2.5.3 Label in Name (axe's experimental `label-content-name-mismatch`). Serious or critical violations fail; best-practice rules only warn.
- Page structure: one h1, heading order, one `<main>`, named navs, alt attributes, `lang` and title.
- A keyboard sweep: every tab stop must look different when focused.
- No horizontal scroll at 320px.
- **Target size (house rule):**
  - Every visible pointer target on each page view, and inside the open phone menu, must have a 44 × 44 square (48 × 48 for icon-only buttons) where every sampled point lands on it.
  - It's checked by hit-testing (`elementFromPoint`), so padding, `<label>`s and stretched `::after` areas count, as they do for a finger.
  - Links inside a sentence are exempt.
  - Shopify's cookie banner is hidden while measuring.
- **Large text:** no horizontal scroll with Chrome's default font size at 24px (390px wide) and 32px (768px and 1440px wide), set through a real browser profile.
- **Text spacing (1.4.12):** no horizontal scroll at 390px and 1440px with the overrides in 6.2.
- **Zoom:** no horizontal scroll at 200% zoom in a 1440px window (a 720px layout). 400% is the 320px check.
- **Text size (house rule, 2.3):** no visible text or form field under 12px, on each page view and inside the drawers and menus it opens. No form field under 16px.
- **Every linked page:** every collection, product, page and policy linked from the header, footer, `/collections` and the shop's main collection page is opened at 390px and 1440px, and checked for target size and text size. A new product is covered without editing the script.

**`scripts/a11y-keyboard.mjs`** presses real keys through the flows a shopper uses. After every key it checks where focus is (element, accessible name, whether it's inside the open dialog). It also records every change to a live region, with where the region sits and where focus was. It checks, where the shop has the feature:

- **The filter and quick add sheets** (quick add's photo row is a tab stop when it holds more than fits): focus starts on the heading or Close, a bar that changes the height does so with Enter (also after a drag), Close's ring isn't cut off, the options work with the arrow keys, and Escape returns focus.
- **Quick add:**
  - Tab from a card's link reaches its button, and Enter opens the sheet;
  - before a choice, the add button says what to choose, and Enter on it moves focus to the first value and says so on screen and aloud;
  - Enter picks a value (`aria-pressed`), and the add button then reads as one;
  - with two things to choose, the heading names both, each is a named group, and the button asks for each in turn; with both picked, one value in each group is pressed;
  - a forced failure is said in an alert with focus still on the add button; trying again opens the cart, and closing the cart returns focus to the card's button;
  - Previous and Next photo buttons: at an end the button is unavailable and Enter moves nothing; otherwise Enter moves the row on and keeps focus.
- **A product card's second photo (5.7):** hidden at rest; keyboard focus on the card shows it; Escape puts the first photo back and focus stays on the card; it shows again once focus has left and come back. A photo drawn only where a pointer can hover needs Chrome started as a machine with a mouse, because a CI runner has no pointer.
- **Sold-out options:** on the product page and in quick add, Tab reaches one; Enter says it is sold out, keeps focus, and chooses and adds nothing. The script says so when there is no such product to test.
- **Skip links:** "Skip to content" comes first on the page. A "Skip to products" link is the first stop in a collection page's content, and after it Tab reaches the first product.
- **A dialog whose opener has gone:** the window crosses a breakpoint while the dialog is open; on Escape, focus lands in the header.
- **Sticky bars:** a bar that leaves and returns with the header does so, and going back through the page with Shift+Tab, focus is never behind it.
- **The phone footer,** if its link groups fold: they start closed and open and close from the keyboard.
- **The phone menu:**
  - the skip link comes first, then Menu;
  - Enter opens the dialog with focus on Close;
  - Tab and Shift+Tab visit every control in the dialog in order, wrapping, and never leave it;
  - Enter and Space toggle a section;
  - Escape returns focus to Menu;
  - every link is inside the nav.
- **Search:** focus goes into the field; the suggestion count is announced from inside the dialog; Tab goes through the dialog's controls and results in order, all inside it; Escape returns focus to the Search link.
- **Choosing and removing filters:** ticking one in the phone's filter sheet keeps focus on it and announces the count once, from inside the sheet. Removing one moves focus to the next chip, or to the Filter button (the sidebar's first group on desktop) when none is left. "Clear all" is at least 44px each way.
- **A price slider:** arrow keys move a handle and fill its box; the products update, focus stays on the handle and the new count is announced; Home clears the minimum. With the handles close together or at the same price, pressing each one takes hold of it, and it says its exact price. The slider, the boxes, the chip and the products agree: for a minimum above the maximum (from a link or typed, and the boxes don't change while in use), a price above the dearest, a step from a price with pence, and Home on the maximum.
- **The product page and cart drawer:**
  - the selected option is `aria-current`; where a page opens with nothing chosen, no value is;
  - where a choice is needed first, the add button is `aria-disabled`; pressing it adds nothing, moves focus to the first value, and says what to choose beside the values and in an announcement, once focus has settled; the words go once a value is chosen;
  - choosing an option keeps focus on it and announces it;
  - a quantity box can be emptied and typed into (5 gives 5, not 15). Left empty, it settles on 1; Enter in an empty box settles it and says so, and adds nothing;
  - while adding, the add button is `aria-disabled`, never `disabled`, and keeps focus;
  - the drawer opens with focus inside it, and its description gives the count and total;
  - Shift+Tab from the add button goes back to the control before it, and Tab returns;
  - "<product>, <chosen option> added to your cart." comes from the region inside the dialog, after focus has moved there and after the page has been still for 300 ms;
  - the drawer's count badge is `aria-hidden`;
  - nothing is written to a region the dialog has made inert;
  - a cart line's quantity box left empty keeps the line, with the quantity it had, and says so;
  - a quantity change keeps focus on the button and is announced from inside the dialog;
  - a removal is announced from inside the dialog, and focus lands sensibly (on the cart's heading when the only line went);
  - Escape returns focus to the add button;
  - a line's product link closes the drawer, and focus goes to the product page's heading;
  - a forced failure (the cart request answered with a 503 in the browser) keeps the drawer shut and focus on the button. It's shown in words under the button and announced from a region a screen reader can reach, and nothing says "added".
- **Moving between pages:** after a product link, a header link, Back, a click, Try again on an error page and a category tile, focus is where 5.15 says and the page is announced once. Back keeps its place in the list and closes an open cart. If the cart was opened while the page loaded, focus stays in it.
- **Loading:** with the answers held back, the search suggestions, a cart line and a filtered product list keep their text at full strength, and a line or "(updating)" shows (5.6).
- **The desktop menu:** in a row of plain links, Tab walks them in visual order. With sub-menus:
  - tabbing onto a top-level link with a panel shows the panel;
  - ArrowDown enters the panel, Down and Up move within a column, Right moves across, and ArrowLeft and ArrowRight move between top-level links;
  - Enter and Space toggle it from the button;
  - Tab enters the panel;
  - Escape returns focus to the button, with `aria-expanded` already false for at least a frame.
- **The newsletter form:**
  - empty and malformed addresses get an on-screen error that describes the field, and a second empty submit says it again;
  - a forced failure and a forced success are shown in words; a second failure is said again without the region being emptied first;
  - several presses send one sign-up, with the button `aria-disabled` meanwhile;
  - Tab goes from the field to the button, past any field only a bot fills in;
  - an address the newsletter service refuses takes focus back to the field.

  Every request to the newsletter service is answered in the browser, so no sign-up reaches the real list.
- **The sort menu:** ArrowDown picks the next order, which applies, with focus kept on the select.
- **Arrow keys in groups:** on a collection page's category row, Right and Left (wrapping) move between categories without leaving the page, and Shift+Tab still steps back one. On a product page, Right moves to the next value of an option without choosing it.
- **Pressing outside:** the phone menu, search and cart close with a tap on the page beside them, level with the header's buttons and halfway down. The tap opens nothing else, stays on the page and returns focus to the opener. A tap inside leaves them open.
- **Dialogs at 320px:** the menu, search and cart dialogs fit, with nothing scrolling sideways or sticking out.
- **axe inside each open dialog:** WCAG 2.2 A/AA, best practice and Label in Name. Serious WCAG violations fail.
- **Local only:** it refuses any URL except localhost, because it changes a cart.
- **Forced colours:** every tab stop on the home page keeps a solid outline of 2px or more. A `box-shadow` ring alone vanishes in Windows High Contrast. No control draws its icon from an SVG file (it keeps its own dark lines, so a dark theme hides it), and Add to cart has a border, since its fill is dropped. A ticked filter still looks ticked, on a light theme too.
- **Reduced motion:** the drawers open without a transition.

Set `A11Y_REPORT=<file>` to also write the key-by-key table (key, expected, observed, result) as Markdown.

Passing is the floor, not proof. A machine can't judge whether alt text is meaningful, whether announcements make sense, or whether clipped text matters. And it can't hear what a screen reader actually says: use 6.3 for that.

### 6.2 Manual recipes

**Large default font (1.4.4).**

- In Chrome, go to Settings › Appearance › Font size › Very large (24px), or open `chrome://settings/fonts` and set the size to 32.
- In Puppeteer, launch with a `userDataDir` whose `Default/Preferences` file contains:

  ```json
  { "webkit": { "webprefs": { "default_font_size": 32 } } }
  ```

- Check the pages at the widths in 2.4.

**Zoom.**

- Set Chrome's zoom to 200% at a 1440px window.
- Then try 400% at 1280px, which gives the 320px layout.

**Text spacing (1.4.12).** Inject this stylesheet, then look for clipped or overlapping text:

```css
* {
  line-height: 1.5 !important;
  letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important;
}
p {
  margin-bottom: 2em !important;
}
```

**Target size.** In DevTools, inspect each control's box, or run this in the console and look at anything listed. Inline links in sentences and the visually hidden skip link are exempt.

```js
[...document.querySelectorAll("a[href],button,input,select,summary,label:has(input)")]
  .map((e) => [e, e.getBoundingClientRect()])
  .filter(([, r]) => r.width && r.height && (r.width < 44 || r.height < 44))
  .map(([e, r]) => [Math.round(r.width), Math.round(r.height), e]);
```

**Keyboard.**

- Tab through the page you changed: every control is reachable, focus is always visible and never hidden.
- Escape closes every dialog and menu, and focus returns to the trigger.

**Mobile.** On a real phone, tap every control with your thumb at arm's length. If you ever miss, the target's too small.

**Keyboard sweep, by hand.** For every key on each changed screen, write down key → what should happen → what happened:

- Tab and Shift+Tab reach every control in visual order, with no trap;
- Enter and Space activate buttons, and the arrow keys work in selects, radios and every `data-arrow-group` group (5.10);
- Escape closes dialogs and menus, and focus returns to the control that opened them;
- after an action, focus stays somewhere sensible;
- focus is always visible: a 2px outline that also survives forced colours (6.1 checks the home page);
- check at 200% zoom and with reduced motion too;
- in DevTools' Accessibility pane, each control's name starts with its visible text, and its role and state are right.

**Screen readers.** VoiceOver (macOS and iOS) and NVDA: follow ENGINEERING.md §6, "Testing", step 3. On Windows, run NVDA with the script in 6.3.

### 6.3 NVDA, scripted (Windows)

`scripts/nvda/flows.mjs` drives Chrome with Puppeteer and NVDA with [guidepup](https://www.guidepup.dev/). It records everything NVDA says, including live-region speech that no key asked for, and the speech NVDA cancels. Run it before a release, and for any change to forms, dialogs, the cart, variant pickers or navigation.

**Set-up, once, in a scratch folder outside the repo** (portable NVDA, no admin rights needed). Install from the lockfile in `scripts/nvda/tools`, so every package is the version CI uses:

```sh
cp scripts/nvda/tools/package.json scripts/nvda/tools/package-lock.json <scratch folder>/
cd <scratch folder> && npm ci && npx guidepup install nvda
```

To update guidepup, change the versions in `scripts/nvda/tools/package.json` and regenerate the lockfile there with `npm install --package-lock-only --before <a date a month ago>`, so nothing in it is newer than ENGINEERING.md §8 allows.

**Without a Windows PC to hand, run it in CI.** The "Screen reader (NVDA)" workflow (`.github/workflows/nvda.yml`) does the same on a GitHub Windows runner, against a dev server on the runner. Start it from Actions › Screen reader (NVDA) › Run workflow. It also runs on pull requests that change `scripts/nvda/`. The report is in the job summary and the `nvda-run` artifact. The runner's desktop has nothing else on it, so nothing can steal the foreground.

**Run it locally** against a dev server or another local URL. It refuses any other host, so it never runs against the live shop:

```sh
GUIDEPUP_DIR=<scratch folder> node scripts/nvda/flows.mjs http://localhost:5173 <out-prefix> [flows]
```

`docs/accessibility-shop.md` lists the shop's flows. `cart` expects the line `product` adds, so run them in that order.

**Rules the script keeps:**

- **It sends real keystrokes, and Windows delivers them to whatever window is in front.** Before every key it checks the window in front belongs to the Chrome it launched, by process ID. If not, it stops.
  - Never find the window by its title. The owner's own Chrome may have the same page, and the same title, open.
  - The shell launches Chrome with its window hidden, so the script shows and raises it through `scripts/nvda/foreground.ps1`. That uses Windows calls only and sends no keys.
  - A system prompt in front, such as Windows Security, stops the run until someone closes it.
- **Cart and newsletter failures are forced in the browser.** Requests are answered by the script, so no sign-up ever reaches the newsletter service. It never goes near checkout.
- **NVDA speaks aloud** while it runs. It takes the keyboard for the run.

**What it checks** (the exact phrases are the shop's own, in `docs/accessibility-shop.md`):

- **The product page:**
  - H reaches the title as heading level 1;
  - Tab reaches the option values, with their group name, and "current" on the chosen one only;
  - Enter on an option is followed by "<option> selected, <price>";
  - Tab reaches the add button, read as a button;
  - adding gives the cart dialog's name, "dialog", the number of items and the total, then "<product> added to your cart.";
  - Escape gives the add button's name and "button";
  - a forced failure is read in words, and nothing says "added". NVDA says "alert" first only when an alert box appears, not when words are put into one already on the page.
- **The cart drawer:** Increase gives "<line>, quantity 2." and the total; Remove gives "<line> removed. Your cart is empty."; Escape returns focus to the opener.
- **The phone menu and search:**
  - the menu opens as "Menu, dialog", with nothing read twice;
  - a summary reads its name, "button", and "collapsed" or "expanded", and the other after it is pressed;
  - search opens on its field, named by its label, and any hint is read once;
  - typing reads the number of suggestions for the words typed;
  - Tab goes through the dialog's controls, then to the first result;
  - Escape returns focus to the opener.
- **Quick add:** the sheet opens with its name and the product and price; a value reads as a toggle button, not pressed; Enter picks it ("pressed", "<value> selected"); the add button follows; a forced failure is read, with focus still on the add button; trying again opens the cart, which says what was added; Escape returns focus to the card's button.
- **The desktop menu:** in a row of plain links, Tab moves through them in order, each read as a link. With sub-menus, focus on the button opens the panel, so Enter reads "collapsed" and Enter again "expanded"; Tab reaches the panel's first link; Escape from the panel reads "<name>, button, collapsed", never "expanded".
- **The newsletter form:** an empty submit reads "Please enter your email address."; typing after it reads no error again; a failure and a success are each read once.

**Quirks to look for:**

- **Dialog text.** NVDA reads a dialog's loose text and links when it opens, unless the dialog has a description (5.9).
- **Inert live regions.** NVDA ignores live regions outside an open modal dialog (5.13).
- **Stale state.** NVDA reads the old `aria-expanded` if it changes in the same frame that focus arrives (5.10).
- **Live regions that also describe the focused field** are read twice (5.8).
- **Chrome's validation bubble** is re-read on every keystroke after a failed submit (5.8).
- **Closing a dialog** makes NVDA say "Skip to content" before it reads the control that gets focus back. That's NVDA rebuilding its view of the page; focus is right.
- **From the owner's earlier testing on other sites**, now handled by `announce()` (5.13):
  - NVDA can drop the first live-region update after a drawer opens;
  - it can ignore a region that is emptied and refilled moments apart;
  - it can re-read an old message when focus comes back into a dialog;
  - on some themes, Tab after H starts from the drawer's container rather than the heading, so keep tabbing before calling it a failure;
  - a closed drawer may still have `aria-modal` while it's `visibility: hidden`, so check the computed style, not just the attributes.

**Report** a table per screen (key | expected | observed | pass/fail), the phrases quoted exactly, and what you couldn't test (VoiceOver, TalkBack, JAWS) and why.

### 6.4 VoiceOver, scripted (macOS, in CI)

`scripts/voiceover/flows.mjs` drives VoiceOver with [guidepup](https://www.guidepup.dev/) and WebKit, Safari's engine, with Playwright. It runs only on macOS, and it sends real keystrokes, so run it through the **"Screen reader (VoiceOver)"** workflow (`.github/workflows/voiceover.yml`) on a GitHub macOS runner, not on a Mac someone is using. Start it from Actions › Screen reader (VoiceOver) › Run workflow. It also runs on pull requests that change `scripts/voiceover/`. The report is in the job summary and the `voiceover-run` artifact.

- **The tools** come from the lockfile in `scripts/voiceover/tools`. Update them as 6.3 says for NVDA.
- **What VoiceOver said:** each step records the phrases guidepup captures for the key, then polls VoiceOver's last phrase for a few seconds. That catches live-region speech that no key asked for, such as "added to your cart".
- **Newsletter requests** are answered in the browser, so no sign-up reaches the newsletter service. Any navigation away from the local site is blocked, so a stray VO+Space on the cart's Checkout or Shop Pay link goes nowhere.
- **Each step also records the open dialog and any live-region text,** so the report tells "nothing was said" apart from "nothing happened". VoiceOver's usage hints ("You are currently on a button…") are kept in the log but ignored by the checks.
- **Checks are on words, not exact phrases,** because VoiceOver's wording ("web dialog", "dimmed") differs from NVDA's. Read the quoted phrases in the report, not only pass and fail.
- **Announcements warn when VoiceOver stays silent, and fail when the page wrote nothing.** On the runner, VoiceOver with WebKit speaks live-region announcements in some runs and not others. Affected: the cart's added, quantity and removed messages, and the search suggestion count.
  - Each step checks the page's own live-region writes: if the message was never written, that's a page fault and the run fails.
  - In our first shop's runs that we inspected, the page wrote them on time, and the timeline showed it.
  - Every way of writing a region was spoken in a dedicated test there, including the cart's own region.
  - NVDA spoke them every time.

  So a warning there is VoiceOver on the runner, not the page. It's still worth a check by a person with an iPhone before a big release.
- **Escape after Remove is a warning too.** Focus is on the cart's heading, and VoiceOver often keeps the Escape key for itself. If the cart is still open, the run sends the same Escape from the browser; that it closes the cart and returns focus to the add button is a real check.
- **Escape and opening search are checked on the page, not on speech:** the dialog closed and focus is back on the opener, or focus is in the search field. VoiceOver's usage hint can replace a name before the run reads it.

**What it checks:**

- **The product page and cart:** the first heading is the product name; where a choice is needed, VO+Space on an option value chooses it ("<value> selected"); the add button is a button; VO+Space on it opens the cart and "<product> added to your cart." is spoken; VO+Space on Increase gives "quantity 2" and on Remove gives "removed"; Escape returns to the add button. Buttons are pressed with VO+Space, as VoiceOver users do.
- **The menu and search** (at a width where the header shows the Menu button): Menu is a button; VO+Space opens the Menu dialog and Escape returns to Menu; the search dialog opens, typing announces the number of suggestions, and Escape returns to Search.
- **Quick add:** its button is named with its product; VO+Space opens the sheet; a value is a button with its place in the group; VO+Space on it picks it ("<value> selected"); the add button is then named with the value; VO+Space on it opens the cart and says what was added.
- **The newsletter form:** an empty submit speaks "Please enter your email address."; a success speaks its message.

**Not covered:** VoiceOver on iOS (the CI runner can't run it). WebKit with VoiceOver on macOS is the closest automated stand-in; a person with an iPhone still needs to swipe through once before a big release (ENGINEERING.md §6).

## Sources

All fetched with `curl` on 3 December 2026.

- **WCAG 2.2:** [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/), W3C Recommendation, 12 December 2024. Every success criterion, §5 Conformance.
- **What's new:** [What's New in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/).
- **Understanding documents:**
  - [Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
  - [Target Size (Enhanced)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
  - [Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)
  - [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
  - [Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html)
  - [Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html)
  - [Focus Not Obscured (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
  - [Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
  - [Content on Hover or Focus](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html)
  - [Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
  - [Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)
- **Techniques:**
  - [C12](https://www.w3.org/WAI/WCAG22/Techniques/css/C12): percent for font sizes
  - [C13](https://www.w3.org/WAI/WCAG22/Techniques/css/C13): named font sizes
  - [C14](https://www.w3.org/WAI/WCAG22/Techniques/css/C14): em units for font sizes
  - [C28](https://www.w3.org/WAI/WCAG22/Techniques/css/C28): text containers in em
  - [C36](https://www.w3.org/WAI/WCAG22/Techniques/css/C36): allowing for text spacing override
  - [C37](https://www.w3.org/WAI/WCAG22/Techniques/css/C37): CSS max-width and height to fit images
  - [C38](https://www.w3.org/WAI/WCAG22/Techniques/css/C38): CSS width, max-width and flexbox to fit labels and inputs
  - [C42](https://www.w3.org/WAI/WCAG22/Techniques/css/C42): min-height and min-width on target containers to ensure target spacing
- **Failures:**
  - [F69](https://www.w3.org/WAI/WCAG22/Techniques/failures/F69): clipped or truncated text when resized
  - [F80](https://www.w3.org/WAI/WCAG22/Techniques/failures/F80): form controls that don't resize
  - [F94](https://www.w3.org/WAI/WCAG22/Techniques/failures/F94): viewport units on text
  - [F102](https://www.w3.org/WAI/WCAG22/Techniques/failures/F102): content disappearing after reflow
  - [F104](https://www.w3.org/WAI/WCAG22/Techniques/failures/F104): clipped or overlapped content when text spacing is adjusted
- **WAI-ARIA Authoring Practices:**
  - [Disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/), including [the disclosure navigation menu example](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/)
  - [Dialog (Modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
  - [Carousel](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/)
  - [Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
- **WCAG 3.0:** [W3C Accessibility Guidelines (WCAG) 3.0](https://www.w3.org/TR/wcag-3.0/), Working Draft, 10 September 2026.
- **Apple:** [Human Interface Guidelines: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), control sizes table.
- **UK law:** [Equality Act 2010, section 20](https://www.legislation.gov.uk/ukpga/2010/15/section/20) and [section 29](https://www.legislation.gov.uk/ukpga/2010/15/section/29).
- **EU:** [European Commission: European Accessibility Act](https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/union-equality-strategy-rights-persons-disabilities-2021-2030/european-accessibility-act_en).
