// /sitemap.xml, which robots.txt points search engines to. What's in it: lib/sitemap.ts. Staging
// (APP_ENV=staging) has none, as its robots.txt turns every crawler away; see lib/staging.ts.
import { envContext, isStaging } from "~/lib/env";
import { missingRecordResponse } from "~/lib/missing-record";
import { loadSitemapPaths, sitemapXml } from "~/lib/sitemap";
import { storefrontClientContext } from "~/lib/storefront";

import type { Route } from "./+types/sitemap";

export async function loader({ context, request }: Route.LoaderArgs) {
  if (isStaging(context.get(envContext))) return new Response("Not Found", { status: 404 });

  let paths: string[];
  try {
    paths = await loadSitemapPaths(context.get(storefrontClientContext));
  } catch (error) {
    // A 503 makes a search engine keep the sitemap it has. An empty or partial one would tell it
    // that the missing pages are gone.
    const message = error instanceof Error ? error.message : String(error);
    return missingRecordResponse("Sitemap", [{ message }]);
  }

  return new Response(sitemapXml(new URL(request.url).origin, paths), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": `public, max-age=${60 * 60}`,
    },
  });
}
