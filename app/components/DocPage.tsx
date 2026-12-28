// The layout for long-form pages: policies (Shopify admin › Settings › Policies) and pages
// (Online Store › Pages), and the accessibility statement (routes/accessibility.tsx). The title, then the body with an "On this
// page" list beside it when the body has enough <h2> headings.
import type { ReactNode } from "react";

import type { HeadingAnchor } from "~/lib/heading-anchors";

type DocPageProps = {
  title: string;
  /** The body's <h2> headings, whose ids are in the body. */
  headings: readonly HeadingAnchor[];
} & (
  | {
      /** Merchant HTML from Shopify admin, already through tidyMerchantHtml and addHeadingAnchors. */
      body: string;
      children?: never;
    }
  | {
      /** A body written in code. */
      children: ReactNode;
      body?: never;
    }
);

/** A policy, page or statement: its title, its contents list and its body. */
export function DocPage({ title, body, headings, children }: DocPageProps) {
  const hasContents = headings.length > 0;
  const bodyClass = `richtext pw-prose text-on-surface max-w-[42rem] ${hasContents ? "" : "mx-auto"}`;
  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <article className="max-w-page px-margin mx-auto w-full pt-10 pb-20 md:pt-14 md:pb-28">
        <h1 className="font-heading text-on-surface mb-10 text-[clamp(2rem,1.55rem_+_1.8vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance md:mb-14">
          {title}
        </h1>
        <div
          className={
            hasContents ? "grid gap-10 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-16" : undefined
          }
        >
          {/* A long list scrolls on its own in a short window, so a focused link is never off-screen
              (2.4.7). The 0.25rem padding, cancelled by the margin, leaves room for focus rings. */}
          {hasContents ? (
            <nav
              aria-labelledby="doc-contents-heading"
              className="md:sticky md:top-24 md:-m-1 md:max-h-[calc(100dvh-7rem)] md:self-start md:overflow-y-auto md:p-1"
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
          {body === undefined ? (
            <div className={bodyClass}>{children}</div>
          ) : (
            <div className={bodyClass} dangerouslySetInnerHTML={{ __html: body }} />
          )}
        </div>
      </article>
    </main>
  );
}
