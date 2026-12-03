import { Link } from "react-router";

import { CollectionCard, collectionCardImage } from "~/components/CollectionCard";
import { loadCollectionsPage } from "~/lib/collections";
import { storefrontClientContext } from "~/lib/storefront";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/collections";

export function meta({ error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [];
  const shopName = getShopNameFromRootMatch(matches[0]);
  return [
    { title: formatPageTitle("Collections", shopName) },
    {
      name: "description",
      content: `Browse all ${shopName} collections.`,
    },
  ];
}

export async function loader({ context, request }: Route.LoaderArgs) {
  const storefrontClient = context.get(storefrontClientContext);
  return loadCollectionsPage({ storefrontClient, request });
}

type CollectionNode = Route.ComponentProps["loaderData"]["collections"]["nodes"][number];

function BreadcrumbJsonLd({ origin }: { origin: string }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${origin}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Collections",
        item: `${origin}/collections`,
      },
    ],
  };

  return <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>;
}

function Breadcrumb() {
  return (
    <nav aria-label="Breadcrumb" className="mb-6">
      <ol className="text-on-surface-secondary flex items-center gap-1.5 text-sm">
        <li>
          <Link
            to="/"
            className="hover:text-on-surface inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current motion-safe:transition-[color,background-color]"
          >
            Home
          </Link>
        </li>
        <li aria-hidden="true" className="text-on-surface-secondary">
          /
        </li>
        <li>
          <span aria-current="page" className="text-on-surface font-medium">
            Collections
          </span>
        </li>
      </ol>
    </nav>
  );
}

function CollectionsGrid({ collections }: { collections: readonly CollectionNode[] }) {
  if (collections.length === 0) {
    return (
      <div className="border-border bg-surface-secondary rounded-card border p-8 text-center">
        <h2 className="type-heading-md text-on-surface">No collections found</h2>
        <p className="text-on-surface-secondary mt-2 text-sm">No collections available.</p>
      </div>
    );
  }

  // The first card with a picture is the largest image above the fold, so it alone loads first.
  const priorityIndex = collections.findIndex((collection) => collectionCardImage(collection));

  return (
    <>
      <h2 className="sr-only">Browse collections</h2>
      <div>
        <ul role="list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((collection, index) => (
            <li key={collection.handle}>
              <CollectionCard
                collection={collection}
                productCount={collection.productCount}
                priority={index === priorityIndex}
              />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export default function CollectionsRoute({ loaderData }: Route.ComponentProps) {
  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <div className="max-w-page px-margin mx-auto w-full py-8 md:py-12">
        <BreadcrumbJsonLd origin={loaderData.origin} />
        <Breadcrumb />
        <div className="mb-8">
          <h1 className="type-display text-on-surface">Collections</h1>
        </div>
        <CollectionsGrid collections={loaderData.collections.nodes} />
      </div>
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
