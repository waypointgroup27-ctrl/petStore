import { isRouteErrorResponse, Link, useRouteError } from "react-router";

import { ArrowIcon } from "./Icons";

const SUGGESTIONS = [
  { to: "/collections/all", label: "Shop all" },
  { to: "/collections/dogs", label: "Dogs" },
  { to: "/collections/cats", label: "Cats" },
  { to: "/collections/home-living", label: "Home & Living" },
];

/**
 * Not-found / error view rendered inside the normal layout, so the header,
 * footer and skip link stay available (WCAG 3.2.3 consistent navigation).
 */
export function NotFound({ title = "Page not found" }: { title?: string }) {
  return (
    <main id="main-content" tabIndex={-1} className="flex-1">
      <title>{`${title} · PAWVEN`}</title>
      <div className="max-w-page px-margin mx-auto w-full py-20 md:py-32">
        <h1 className="type-display text-on-surface">{title}</h1>
        <p className="text-on-surface/80 mt-4 max-w-[48ch] text-lg leading-relaxed">
          {title === "Page not found"
            ? "The page you were looking for has moved or no longer exists."
            : "Something went wrong loading this page. Please try again."}
        </p>
        <nav aria-label="Suggested pages" className="mt-10">
          <ul role="list" className="flex flex-wrap gap-x-8 gap-y-4">
            {SUGGESTIONS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="pw-link-arrow text-on-surface">
                  {item.label} <ArrowIcon />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}

/** Route ErrorBoundary: 404s and other errors render inside the layout. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (!notFound) console.error(error);
  return <NotFound title={notFound ? "Page not found" : "Something went wrong"} />;
}
