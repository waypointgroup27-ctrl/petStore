// The accessibility statement, at /pages/accessibility and linked from the footer's Help list.
// Its words live here, not in Shopify admin, because they describe what this code does: change
// the statement in the same PR as anything that makes a line of it untrue. This route wins over
// an admin page with the handle `accessibility`. The known problems come from ENGINEERING.md §12.
import { Fragment, type ReactNode } from "react";

import { DocPage } from "~/components/DocPage";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/accessibility";

const TITLE = "Accessibility statement";

/** The shop's public contact address, the same one its privacy policy gives. */
const CONTACT_EMAIL = "waypointgroup27@gmail.com";

const emailLink = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="break-words">
    {CONTACT_EMAIL}
  </a>
);

/** Each section is an <h2> and an entry in the "On this page" list. */
const SECTIONS: { id: string; heading: string; content: ReactNode }[] = [
  {
    id: "help-now",
    heading: "If you need help right now",
    content: (
      <>
        <p>
          If part of our site is stopping you from shopping today, we’re sorry. You shouldn’t have
          to wait for us to fix it.
        </p>
        <p>
          Email {emailLink} and tell us what you were trying to do. We’ll help you find what you
          need. You don’t have to tell us about your disability or health.
        </p>
      </>
    ),
  },
  {
    id: "our-standard",
    heading: "Our standard",
    content: (
      <p>
        We’re working towards the Web Content Accessibility Guidelines (WCAG) 2.2 at Level AA, on
        phones as well as computers. We don’t fully meet it yet. The problems we know about are
        listed below.
      </p>
    ),
  },
  {
    id: "what-weve-done",
    heading: "What we’ve done",
    content: (
      <>
        <h3>Using a keyboard</h3>
        <ul>
          <li>A “Skip to content” link lets you jump past the header.</li>
          <li>
            An outline shows where you are on the page. It changes colour on dark backgrounds so you
            can still see it.
          </li>
          <li>
            The menu, search, filters and cart keep keyboard focus inside while they’re open. Escape
            closes them.
          </li>
          <li>
            Arrow keys move between similar choices, such as sizes and category tiles. Tab still
            works as usual.
          </li>
          <li>Long product lists have a “Load more” button, so you can always reach the footer.</li>
        </ul>
        <h3>Using a screen reader</h3>
        <ul>
          <li>Each page has one main heading, and named areas you can jump between.</li>
          <li>Menus and filters say where you are in the list, for example “2 of 5”.</li>
          <li>Product photos say their position, for example “Slide 1 of 4”.</li>
          <li>Changes to your cart are announced.</li>
        </ul>
        <h3>Seeing, reading and tapping</h3>
        <ul>
          <li>
            Our text is at least 12 pixels at your browser’s normal setting. It gets bigger when you
            zoom in or raise your browser’s text size.
          </li>
          <li>Pages fit a narrow screen without scrolling the whole page sideways.</li>
          <li>Sale and sold-out products are marked in words, not only by colour.</li>
          <li>Form errors are explained in words.</li>
          <li>Most buttons and links are at least 44 by 44 pixels, so they’re easier to tap.</li>
        </ul>
        <h3>Movement</h3>
        <ul>
          <li>We don’t use videos, or banners that change by themselves.</li>
          <li>If your device is set to reduce motion, our animations are switched off.</li>
        </ul>
      </>
    ),
  },
  {
    id: "still-not-right",
    heading: "What still isn’t right",
    content: (
      <>
        <h3>Keyboards and screen readers</h3>
        <ul>
          <li>
            <strong>Moving between pages.</strong> When you follow a link, screen readers may not
            say that the page has changed, and your place on the page can be lost.
          </li>
          <li>
            <strong>Product links in the cart panel.</strong> The page changes, but the panel stays
            open on top of it. Press Escape to close it.
          </li>
          <li>
            <strong>Filters.</strong> On phones, the new number of products isn’t announced when you
            choose a filter. Removing a filter can lose your place on the page.
          </li>
          <li>
            <strong>Search results.</strong> The number of results at the top can be lower than the
            real total. If your filters leave no results, the filters disappear, so you need to
            search again.
          </li>
          <li>
            <strong>Photo descriptions.</strong> Some product photos have no description of their
            own. Screen readers hear the product name instead.
          </li>
        </ul>
        <h3>Seeing and tapping</h3>
        <ul>
          <li>
            <strong>High contrast.</strong> With a dark high contrast theme in Windows, some icons
            can’t be seen, including the menu, search and cart icons.
          </li>
          <li>
            <strong>Swiping on phones.</strong> Product photos and the row of category tiles have no
            previous or next buttons.
          </li>
          <li>
            <strong>Labels.</strong> The search, quantity and price range boxes have no label you
            can see. Screen readers do hear one.
          </li>
          <li>
            <strong>Very large text.</strong> At very large text sizes, the “Add to cart” words can
            spill out of the button, and the cart count can cover its icon.
          </li>
        </ul>
        <h3>Product details and other companies</h3>
        <ul>
          <li>
            <strong>Option names.</strong> Some come from our suppliers and aren’t clear, for
            example “1Style”.
          </li>
          <li>
            <strong>Checkout, sign-in and the cookie message.</strong> These are run by Shopify. We
            haven’t fully tested them. If you report a problem, we’ll raise it with Shopify.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "how-we-test",
    heading: "How we test",
    content: (
      <>
        <ul>
          <li>Automated accessibility checks on our main types of page, before each release.</li>
          <li>
            Automated tests that press real keys in the menus, search, product pages, cart and
            newsletter form.
          </li>
          <li>Checks with large text, extra text spacing and narrow screens.</li>
          <li>
            Scripted tests of our main shopping steps with NVDA, a Windows screen reader. We last
            ran these on 12 December 2026, and the site has changed since.
          </li>
        </ul>
        <p>
          Automated tools only find some problems, so we also review the code by hand. Our tests
          with VoiceOver, Apple’s screen reader, haven’t fully passed yet. We have no record of
          testing with iPhone or Android screen readers, or with voice control.
        </p>
      </>
    ),
  },
  {
    id: "changing-how-it-looks",
    heading: "Changing how our site looks",
    content: (
      <>
        <ul>
          <li>
            <strong>Zoom in on a computer:</strong> press Ctrl and + on Windows, or Cmd and + on
            Mac.
          </li>
          <li>
            <strong>Larger text in Chrome on a computer:</strong> Settings, Appearance, Font size.
          </li>
          <li>
            <strong>Safari on Mac:</strong> Settings, Websites, Page Zoom.
          </li>
          <li>
            <strong>Safari on iPhone or iPad:</strong> Settings, Apps, Safari, Page Zoom.
          </li>
          <li>
            <strong>Chrome on Android:</strong> More, Settings, Accessibility, Default zoom.
          </li>
        </ul>
        <p>
          Menu names can vary between versions. AbilityNet’s{" "}
          <a href="https://mcmw.abilitynet.org.uk/">My Computer My Way</a> has step-by-step guides.
        </p>
      </>
    ),
  },
  {
    id: "tell-us",
    heading: "Tell us if something isn’t working",
    content: (
      <>
        <p>Email {emailLink}. If you can, tell us:</p>
        <ul>
          <li>which page you were on</li>
          <li>what you were trying to do</li>
          <li>the device or assistive technology you use, if you’re happy to share it</li>
        </ul>
        <p>We’ll reply as quickly as we can.</p>
      </>
    ),
  },
  {
    id: "about-this-statement",
    heading: "About this statement",
    content: (
      <p>
        Prepared on 23 December 2026. We’ll review it at least every 12 months, and when we make
        major changes to the site.
      </p>
    ),
  },
];

export function meta({ matches }: Route.MetaArgs) {
  return [
    { title: formatPageTitle(TITLE, getShopNameFromRootMatch(matches[0])) },
    {
      name: "description",
      content:
        "What we’ve done to make our shop accessible, what still isn’t right, and how to get help.",
    },
  ];
}

export default function AccessibilityRoute() {
  return (
    <DocPage title={TITLE} headings={SECTIONS.map(({ id, heading }) => ({ id, text: heading }))}>
      <p>
        We want everyone to be able to shop with Skye & Yogi. This statement explains what we’ve
        done to make our online shop accessible, what still isn’t right, and how to get help.
      </p>
      {SECTIONS.map(({ id, heading, content }) => (
        <Fragment key={id}>
          <h2 id={id}>{heading}</h2>
          {content}
        </Fragment>
      ))}
    </DocPage>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
