// Pages from Shopify admin (Online Store › Pages). Most use the long-form DocPage layout; the
// About page (handle `about`) uses the photo-led StoryPage, with photos from the homepage
// entry (Content › Metaobjects › "PAWVEN homepage").
import { gql } from "@shopify/hydrogen";

import { DocPage } from "~/components/DocPage";
import type { PetPanel, PetTileImage } from "~/components/PetTiles";
import { StoryPage, type StoryPhotos } from "~/components/StoryPage";
import { addHeadingAnchors } from "~/lib/heading-anchors";
import { tidyMerchantHtml } from "~/lib/merchant-html";
import { metaDescription } from "~/lib/meta-description";
import { missingRecordResponse } from "~/lib/missing-record";
import { pageMeta } from "~/lib/seo";
import { storefrontClientContext, type CachedStorefrontClient } from "~/lib/storefront";
import { CONTENT_CACHE } from "~/lib/storefront-cache";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";
import { splitStorySections } from "~/lib/story-sections";

import type { Route } from "./+types/page";

const PAGE_QUERY = gql(`
  query PawvenPage($handle: String!) {
    page(handle: $handle) {
      id
      handle
      title
      body
      seo {
        title
        description
      }
    }
  }
`);

/** The page that gets the photo-led layout. */
const STORY_PAGE_HANDLE = "about";

const STORY_PHOTOS_QUERY = gql(`
  query PawvenStoryPhotos {
    home: metaobject(handle: { type: "pawven_homepage", handle: "home" }) {
      heroImage: field(key: "hero_image") { reference { ...StoryImage } }
      statementImage1: field(key: "statement_image_1") { reference { ...StoryImage } }
      statementImage2: field(key: "statement_image_2") { reference { ...StoryImage } }
      panel1Image: field(key: "panel_1_image") { reference { ...StoryImage } }
      panel1Label: field(key: "panel_1_label") { value }
      panel1Collection: field(key: "panel_1_collection") { reference { ...StoryCollection } }
      panel2Image: field(key: "panel_2_image") { reference { ...StoryImage } }
      panel2Label: field(key: "panel_2_label") { value }
      panel2Collection: field(key: "panel_2_collection") { reference { ...StoryCollection } }
      exploreTiles: field(key: "explore_tiles") {
        references(first: 4) {
          nodes {
            ... on Metaobject {
              image: field(key: "image") { reference { ...StoryImage } }
            }
          }
        }
      }
    }
  }

  fragment StoryImage on MediaImage {
    image {
      url
      altText
      width
      height
    }
  }

  fragment StoryCollection on Collection {
    handle
  }
`);

type ImageField = {
  reference?:
    | {
        image?: {
          url: string;
          altText?: string | null;
          width?: number | null;
          height?: number | null;
        } | null;
      }
    | object
    | null;
} | null;

function photo(field: ImageField | undefined): PetTileImage | null {
  const reference = field?.reference;
  if (!reference || !("image" in reference) || !reference.image) return null;
  const { url, altText, width, height } = reference.image;
  return { url, altText: altText ?? null, width: width ?? null, height: height ?? null };
}

function panel(
  image: PetTileImage | null,
  label: { value?: string | null } | null | undefined,
  collection: { reference?: object | null } | null | undefined,
): PetPanel | null {
  const text = label?.value?.trim();
  const reference = collection?.reference;
  if (!image || !text || !reference || !("handle" in reference)) return null;
  if (typeof reference.handle !== "string") return null;
  return { image, label: text, to: `/collections/${reference.handle}` };
}

/**
 * The About page's photos. A failed or empty query gives no photos, not an error: the page
 * still reads well as text, and its words are what matter.
 */
async function loadStoryPhotos(storefrontClient: CachedStorefrontClient): Promise<StoryPhotos> {
  const empty: StoryPhotos = { hero: null, pool: [], panels: [] };
  let result;
  try {
    result = await storefrontClient.graphql(STORY_PHOTOS_QUERY, { cache: CONTENT_CACHE });
  } catch {
    return empty;
  }
  const home = result.data?.home;
  if (!home) return empty;

  const tiles = (home.exploreTiles?.references?.nodes ?? []).map((node) =>
    "image" in node ? photo(node.image) : null,
  );
  const statement1 = photo(home.statementImage1);
  // Two tiles for the first section, then the statement photo, then the rest.
  const pool = [tiles[0], tiles[2], statement1, tiles[1], tiles[3]].filter(
    (image): image is PetTileImage => image != null,
  );
  return {
    hero: photo(home.statementImage2) ?? photo(home.heroImage),
    pool,
    panels: [
      panel(photo(home.panel1Image), home.panel1Label, home.panel1Collection),
      panel(photo(home.panel2Image), home.panel2Label, home.panel2Collection),
    ].filter((item): item is PetPanel => item != null),
  };
}

export function meta({ data, error, matches }: Route.MetaArgs) {
  // On an error (404 or 503) the ErrorBoundary renders its own <title>.
  if (error || !data) return [];
  const { page, story } = data;
  const shopName = getShopNameFromRootMatch(matches[0]);
  return pageMeta({
    rootMatch: matches[0],
    path: `/pages/${page.handle}`,
    title: page.title,
    seoTitle: page.seo?.title,
    description:
      data.description ??
      `The ${page.title} page at ${shopName}, a shop for dogs, cats and the homes they share.`,
    // Without its alt text: the page shows this photo as decoration, so nobody has checked it.
    image: story?.photos.hero && { ...story.photos.hero, altText: null },
  });
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const handle = params.handle;
  if (!handle) throw new Response("Not Found", { status: 404 });

  const storefrontClient = context.get(storefrontClientContext);
  const isStory = handle === STORY_PAGE_HANDLE;
  const [{ data, errors }, photos] = await Promise.all([
    storefrontClient.graphql(PAGE_QUERY, { variables: { handle }, cache: CONTENT_CACHE }),
    isStory ? loadStoryPhotos(storefrontClient) : null,
  ]);
  if (!data?.page) throw missingRecordResponse("Page", errors);

  const tidied = tidyMerchantHtml(data.page.body);
  // A body the splitter can't cut safely keeps the plain layout.
  const story = isStory ? splitStorySections(tidied) : null;
  const { html, headings } = addHeadingAnchors(tidied);
  return {
    page: { ...data.page, body: html, headings },
    description: metaDescription({ seo: data.page.seo?.description, html }),
    story: story && photos ? { ...story, photos } : null,
  };
}

export default function PageRoute({ loaderData }: Route.ComponentProps) {
  const { page, story } = loaderData;
  if (story) return <StoryPage title={page.title} story={story} photos={story.photos} />;
  return <DocPage title={page.title} body={page.body} headings={page.headings} />;
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
