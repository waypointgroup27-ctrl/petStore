// The parts of a page's structured data (components/JsonLd.tsx) that need testing.

/** `path` on `origin`, with anything a URL can't hold as it is encoded ("™" in a handle, say). */
export function absoluteUrl(origin: string, path: string): string {
  return new URL(path, origin).href;
}

/** One step of a breadcrumb trail. */
export type Breadcrumb = { name: string; path: string };

/** schema.org data for a breadcrumb trail. Home is added as its first step. */
export function breadcrumbList(origin: string, trail: readonly Breadcrumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: absoluteUrl(origin, path),
    })),
  };
}
