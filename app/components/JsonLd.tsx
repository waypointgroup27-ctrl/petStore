// Structured data (schema.org) for search engines: a data block in the page that nobody sees.
// React escapes "<script" and "</script" inside a script, so supplier text can't end the block.
import { breadcrumbList, type Breadcrumb } from "~/lib/seo";

/** One block of structured data. `undefined` values are left out. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json">{JSON.stringify(data)}</script>;
}

/** The page's place in the site: Home, then each step of `trail`, ending with the page itself. */
export function BreadcrumbJsonLd({
  origin,
  trail,
}: {
  origin: string;
  trail: readonly Breadcrumb[];
}) {
  return <JsonLd data={breadcrumbList(origin, trail)} />;
}
