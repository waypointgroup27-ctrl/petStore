// The layout for long-form pages: policies (Shopify admin › Settings › Policies) and pages
// (Online Store › Pages), such as About and Accessibility. A breadcrumb, the title, then the
// body with an "On this page" list beside it when the body has enough <h2> headings.
import { Link } from "react-router";

import type { HeadingAnchor } from "~/lib/heading-anchors";

/** A policy or page body, tidied and given heading ids by its loader. */
export function DocPage({
  title,
  body,
  headings,
}: {
  title: string;
  /** Merchant HTML from Shopify admin, already through tidyMerchantHtml and addHeadingAnchors. */
  body: string;
  headings: readonly HeadingAnchor[];
}) {
  const hasContents = headings.length > 0;
  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <article className="max-w-page px-margin mx-auto w-full pt-8 pb-20 md:pb-28">
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="text-on-surface-secondary flex flex-wrap items-center gap-x-2 text-sm">
            <li>
              <Link
                to="/"
                className="inline-flex min-h-11 min-w-11 items-center justify-center underline"
              >
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <span aria-current="page" className="text-on-surface">
                {title}
              </span>
            </li>
          </ol>
        </nav>
        <h1 className="font-heading text-on-surface mb-10 text-[clamp(2rem,1.55rem_+_1.8vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance md:mb-14">
          {title}
        </h1>
        <div
          className={
            hasContents ? "grid gap-10 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-16" : undefined
          }
        >
          {hasContents ? (
            <nav
              aria-labelledby="doc-contents-heading"
              className="md:sticky md:top-24 md:self-start"
            >
              <h2
                id="doc-contents-heading"
                className="text-on-surface-secondary mb-1 text-sm font-semibold"
              >
                On this page
              </h2>
              <ul role="list" className="grid gap-0.5 text-sm">
                {headings.map((heading) => (
                  <li key={heading.id}>
                    <a
                      href={`#${heading.id}`}
                      className="border-border hover:border-on-surface text-on-surface flex min-h-11 items-center border-s-2 ps-3.5 no-underline motion-safe:transition-[border-color]"
                    >
                      {heading.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <div
            className={`richtext pw-prose text-on-surface max-w-[42rem] ${hasContents ? "" : "mx-auto"}`}
            dangerouslySetInnerHTML={{ __html: body }}
          />
        </div>
      </article>
    </main>
  );
}
