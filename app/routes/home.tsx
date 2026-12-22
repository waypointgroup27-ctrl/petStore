import { gql } from "@shopify/hydrogen";
import { useRef } from "react";
import { Link } from "react-router";

import { ArrowIcon } from "~/components/Icons";
import { PetTiles, type PetPanel } from "~/components/PetTiles";
import { ProductCard, PRODUCT_CARD_FRAGMENT, type ProductCardData } from "~/components/ProductCard";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import { storefrontClientContext } from "~/lib/storefront";
import { CATALOGUE_CACHE } from "~/lib/storefront-cache";
import { getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/home";

// Homepage content lives in Shopify admin: Content › Metaobjects › "PAWVEN homepage"
// (entry handle `home`). Every field is optional here; sections without content
// are skipped rather than filled with invented copy.
const HOME_QUERY = gql(
  `
    query PawvenHome {
      home: metaobject(handle: { type: "pawven_homepage", handle: "home" }) {
        heroHeading: field(key: "hero_heading") { value }
        heroText: field(key: "hero_text") { value }
        heroImage: field(key: "hero_image") { reference { ...HomeImage } }
        panel1Image: field(key: "panel_1_image") { reference { ...HomeImage } }
        panel1Label: field(key: "panel_1_label") { value }
        panel1Collection: field(key: "panel_1_collection") { reference { ...HomeCollectionLink } }
        panel2Image: field(key: "panel_2_image") { reference { ...HomeImage } }
        panel2Label: field(key: "panel_2_label") { value }
        panel2Collection: field(key: "panel_2_collection") { reference { ...HomeCollectionLink } }
        editHeading: field(key: "edit_heading") { value }
        editCollection: field(key: "edit_collection") {
          reference {
            ... on Collection {
              handle
              products(first: 3) {
                nodes {
                  ...ProductCard
                }
              }
            }
          }
        }
        exploreHeading: field(key: "explore_heading") { value }
        exploreTiles: field(key: "explore_tiles") {
          references(first: 4) {
            nodes {
              ... on Metaobject {
                id
                title: field(key: "title") { value }
                text: field(key: "text") { value }
                image: field(key: "image") { reference { ...HomeImage } }
                collection: field(key: "collection") { reference { ...HomeCollectionLink } }
              }
            }
          }
        }
        statementLine1: field(key: "statement_line_1") { value }
        statementImage1: field(key: "statement_image_1") { reference { ...HomeImage } }
        statementLine2: field(key: "statement_line_2") { value }
        statementImage2: field(key: "statement_image_2") { reference { ...HomeImage } }
        statementText: field(key: "statement_text") { value }
        statementLinkLabel: field(key: "statement_link_label") { value }
        statementLink: field(key: "statement_link") { value }
        trendingHeading: field(key: "trending_heading") { value }
        trendingCollection: field(key: "trending_collection") {
          reference {
            ... on Collection {
              handle
              products(first: 8) {
                nodes {
                  ...ProductCard
                }
              }
            }
          }
        }
      }
    }

    fragment HomeImage on MediaImage {
      image {
        url
        altText
        width
        height
      }
    }

    fragment HomeCollectionLink on Collection {
      handle
    }
  `,
  [PRODUCT_CARD_FRAGMENT],
);

type Image = {
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
};
type Panel = PetPanel;
type Tile = { id: string; title: string; text: string | null; image: Image | null; to: string };
type ProductSection = { heading: string; to: string; products: ProductCardData[] };

function text(field: { value?: string | null } | null | undefined): string | null {
  const value = field?.value?.trim();
  return value ? value : null;
}

type ReferenceField = { reference?: object | null } | null | undefined;

function mediaImage(field: ReferenceField): Image | null {
  const reference = field?.reference;
  if (!reference || !("image" in reference)) return null;
  const image = reference.image as
    | { url: string; altText?: string | null; width?: number | null; height?: number | null }
    | null
    | undefined;
  return image
    ? {
        url: image.url,
        altText: image.altText ?? null,
        width: image.width ?? null,
        height: image.height ?? null,
      }
    : null;
}

function collectionPath(field: ReferenceField, fallback: string): string {
  const reference = field?.reference;
  if (!reference || !("handle" in reference) || typeof reference.handle !== "string")
    return fallback;
  return `/collections/${reference.handle}`;
}

export function meta({ error, matches }: Route.MetaArgs) {
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [];
  const shopName = getShopNameFromRootMatch(matches[0]);
  return [
    { title: `${shopName} | A better everyday for pets` },
    {
      name: "description",
      content: `${shopName}: thoughtfully selected essentials for dogs, cats and the homes they share. Walking, play, grooming, feeding, beds and more.`,
    },
  ];
}

export async function loader({ context }: Route.LoaderArgs) {
  const storefrontClient = context.get(storefrontClientContext);
  // The metaobject is merchant content, but the query also returns product cards, so it takes
  // the catalogue cache that keeps price and stock fresh. Admin edits show within seconds.
  const { data } = await storefrontClient.graphql(HOME_QUERY, { cache: CATALOGUE_CACHE });
  const home = data?.home;

  const panels: Panel[] = [
    {
      image: mediaImage(home?.panel1Image),
      label: text(home?.panel1Label) ?? "",
      to: collectionPath(home?.panel1Collection, "/collections/all"),
    },
    {
      image: mediaImage(home?.panel2Image),
      label: text(home?.panel2Label) ?? "",
      to: collectionPath(home?.panel2Collection, "/collections/all"),
    },
  ].filter((panel) => panel.image || panel.label);

  const edit = home?.editCollection?.reference;
  const trending = home?.trendingCollection?.reference;

  const tiles: Tile[] = (home?.exploreTiles?.references?.nodes ?? []).flatMap((node) =>
    "id" in node && text(node.title)
      ? [
          {
            id: node.id,
            title: text(node.title) ?? "",
            text: text(node.text),
            image: mediaImage(node.image),
            to: collectionPath(node.collection, "/collections/all"),
          },
        ]
      : [],
  );

  return {
    hero: {
      heading: text(home?.heroHeading) ?? "A better everyday for pets.",
      text: text(home?.heroText),
      // The hero photo. Without one, the hero uses the first panel photo (see heroPhoto).
      image: mediaImage(home?.heroImage),
      panels,
    },
    edit:
      edit && "products" in edit
        ? ({
            heading: text(home?.editHeading) ?? "Featured",
            to: `/collections/${edit.handle}`,
            products: edit.products.nodes,
          } satisfies ProductSection)
        : null,
    explore: { heading: text(home?.exploreHeading), tiles },
    statement: {
      line1: text(home?.statementLine1),
      image1: mediaImage(home?.statementImage1),
      line2: text(home?.statementLine2),
      image2: mediaImage(home?.statementImage2),
      text: text(home?.statementText),
      linkLabel: text(home?.statementLinkLabel),
      link: text(home?.statementLink) ?? "/pages/about",
    },
    trending:
      trending && "products" in trending
        ? ({
            heading: text(home?.trendingHeading) ?? "New & trending",
            to: `/collections/${trending.handle}`,
            products: trending.products.nodes,
          } satisfies ProductSection)
        : null,
  };
}

type LoaderData = Route.ComponentProps["loaderData"];

type HeroData = LoaderData["hero"];

const HEADING_CLASS =
  "font-heading max-w-[17ch] text-[clamp(2.75rem,1.35rem_+_4.5vw,5.5rem)] leading-[0.96] font-semibold tracking-[-0.035em] text-balance";
const TEXT_CLASS =
  "max-w-[38ch] text-[clamp(1rem,0.281rem_+_0.938vw,1.1875rem)] leading-relaxed text-pretty";
const BUTTON_CLASS =
  "rounded-button focus-visible:outline-accent motion-safe:transition-[color,background-color] inline-flex min-h-12 items-center justify-center px-7 py-2 text-[0.9375rem] font-semibold no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:w-full";

/**
 * The headline on a tinted panel. Shown only when admin has no hero or panel photo, so
 * the Full-bleed hero has nothing to lay its text over.
 */
function TextHero({ hero }: { hero: HeroData }) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="bg-surface-secondary px-margin py-14 md:py-20"
    >
      <div className="max-w-page mx-auto flex w-full flex-col items-start gap-6 md:gap-8">
        <h1 id="hero-heading" className={`${HEADING_CLASS} text-on-surface`}>
          {hero.heading}
        </h1>
        {hero.text ? <p className={`${TEXT_CLASS} text-on-surface/80`}>{hero.text}</p> : null}
        <HeroButtons panels={hero.panels} />
      </div>
    </section>
  );
}

/**
 * The panels' "Shop dogs / Shop cats" links as buttons: the first is the primary button,
 * the rest secondary (outlined). `onPhoto` gives the light versions used over the photo.
 */
function HeroButtons({ panels, onPhoto = false }: { panels: Panel[]; onPhoto?: boolean }) {
  const links = panels.filter((panel) => panel.label);
  if (links.length === 0) return null;
  const primary = onPhoto ? "bg-white text-[#1e221c] hover:bg-white/90" : "button-primary";
  const secondary = onPhoto
    ? "border-2 border-white text-white hover:bg-white/15"
    : "button-outline";

  return (
    <ul
      role="list"
      className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-4"
    >
      {links.map((panel, index) => (
        <li key={panel.to + index}>
          <Link
            to={panel.to}
            prefetch="intent"
            className={`${BUTTON_CLASS} ${index === 0 ? primary : secondary}`}
          >
            {panel.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The photo for the hero: the dedicated hero photo, else the first panel photo (the dog one). */
function heroPhoto(hero: HeroData): Image | null {
  return hero.image ?? hero.panels.find((panel) => panel.image)?.image ?? null;
}

/**
 * The photo fills the first screen with the headline, intro and buttons over its lower part.
 * Without any photo in admin, the homepage shows the headline on its own.
 */
function FullBleedHero({ hero }: { hero: HeroData }) {
  const photo = heroPhoto(hero);
  if (!photo) return <TextHero hero={hero} />;

  return (
    <section
      aria-labelledby="hero-heading"
      // At most 70% of the screen's height on phones and 80% from 48rem (capped at 52rem on very
      // tall screens), so the next section peeks in. It grows past that only when its words
      // need the room, e.g. with a large default font.
      className="bg-surface-inverse relative isolate flex min-h-[70svh] items-end overflow-hidden md:min-h-[min(80svh,52rem)]"
    >
      {/* The page's largest image, so it loads first. */}
      <img
        src={imageAtWidth(photo.url, 1200, undefined, photo)}
        srcSet={imageSrcSet(photo.url, [390, 600, 800, 1000, 1200, 1600, 2000], undefined, photo)}
        sizes="100vw"
        alt={photo.altText ?? ""}
        loading="eager"
        fetchPriority="high"
        className="absolute inset-0 -z-20 size-full object-cover object-[center_60%]"
      />
      <div className="max-w-page px-margin relative mx-auto flex w-full flex-col items-start gap-6 pt-28 pb-12 text-white md:pt-40 [--color-accent:#ffffff] md:gap-8 md:pb-16">
        {/* Behind the words, edge to edge and as tall as they are: it is solid wherever text
            can sit and fades out only in the top padding, so white text keeps 4.5:1 or more
            on any photo, at any text size. */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-gradient-to-t from-black/80 via-black/65 via-[calc(100%-7rem)] to-black/0 md:via-[calc(100%-10rem)]"
        />
        <h1 id="hero-heading" className={HEADING_CLASS}>
          {hero.heading}
        </h1>
        {hero.text ? <p className={`${TEXT_CLASS} text-white/90`}>{hero.text}</p> : null}
        <HeroButtons panels={hero.panels} onPhoto />
      </div>
    </section>
  );
}

function SectionHeader({
  id,
  heading,
  to,
  linkLabel,
}: {
  id: string;
  heading: string;
  to?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-9">
      <h2 id={id} className={SECTION_HEADING}>
        {heading}
      </h2>
      {to && linkLabel ? (
        <Link to={to} prefetch="intent" className="pw-link-arrow text-on-surface shrink-0">
          {linkLabel} <ArrowIcon />
        </Link>
      ) : null}
    </div>
  );
}

const SECTION_HEADING =
  "font-heading text-on-surface text-[clamp(1.75rem,0.585rem_+_1.95vw,2.75rem)] leading-[1.04] font-semibold tracking-[-0.025em] text-balance";

/**
 * "The Skye & Yogi edit": the heading and its link in a narrow column beside three products
 * from 64rem; above it on smaller screens, where the products scroll sideways.
 */
function EditSection({ section }: { section: ProductSection }) {
  if (section.products.length === 0) return null;

  return (
    <section
      aria-labelledby="edit-heading"
      className="max-w-page px-margin mx-auto w-full pt-16 md:pt-28 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-12"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:mb-0 lg:flex-col lg:items-start lg:justify-start lg:gap-4">
        <h2 id="edit-heading" className={SECTION_HEADING}>
          {section.heading}
        </h2>
        <Link to={section.to} prefetch="intent" className="pw-link-arrow text-on-surface shrink-0">
          Shop the edit <ArrowIcon />
        </Link>
      </div>
      <ul
        role="list"
        className="-mx-margin px-margin scroll-px-margin -mt-2 grid snap-x snap-mandatory auto-cols-[68%] grid-flow-col gap-3 overflow-x-auto pt-2 pb-2 sm:auto-cols-[40%] lg:mx-0 lg:grid-flow-row lg:grid-cols-3 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0 scrollbar-none"
      >
        {section.products.map((product) => (
          <li key={product.handle} className="snap-start">
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// The tiles' photos are cropped to 4:5 at every width: four across from 64rem, two below.
const NEED_ASPECT = 4 / 5;

/**
 * "Shop by need": the explore tiles from admin, each a photo with its number, title and line
 * underneath, so the words never sit on a photo.
 */
function NeedTiles({ explore }: { explore: LoaderData["explore"] }) {
  if (explore.tiles.length === 0) return null;

  return (
    <section
      aria-labelledby="explore-heading"
      className="max-w-page px-margin mx-auto w-full pt-16 md:pt-28"
    >
      <SectionHeader
        id="explore-heading"
        heading={explore.heading ?? "Shop by need"}
        to="/collections/all"
        linkLabel="Shop all"
      />
      <ul
        role="list"
        data-arrow-group
        className="grid grid-cols-2 gap-x-3 gap-y-8 max-[22.5rem]:grid-cols-1 lg:grid-cols-4 lg:gap-x-6"
      >
        {explore.tiles.map((tile, index) => (
          <li key={tile.id} className="min-w-0">
            <Link
              to={tile.to}
              prefetch="intent"
              className="pw-zoom group text-on-surface flex flex-col gap-3 no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current"
            >
              <span className="bg-surface-secondary block aspect-[4/5] overflow-hidden">
                {tile.image ? (
                  <img
                    src={imageAtWidth(tile.image.url, 480, NEED_ASPECT, tile.image)}
                    srcSet={imageSrcSet(
                      tile.image.url,
                      [240, 360, 480, 720, 960],
                      NEED_ASPECT,
                      tile.image,
                    )}
                    sizes="(max-width: 22.5rem) 100vw, (min-width: 64rem) 25vw, 50vw"
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : null}
              </span>
              <span className="border-on-surface flex gap-3 border-t pt-3">
                <span
                  aria-hidden="true"
                  className="text-primary text-[0.8125rem] font-semibold tabular-nums"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-heading text-[clamp(1.125rem,0.9rem_+_0.6vw,1.375rem)] leading-tight font-semibold tracking-[-0.015em] group-hover:underline">
                    {tile.title}
                  </span>
                  {tile.text ? (
                    <span className="text-on-surface-secondary text-sm leading-snug md:text-[0.9375rem]">
                      {tile.text}
                    </span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Both statement photos are cropped to 3:4, at half the column's width.
const STATEMENT_ASPECT = 3 / 4;

function StatementPhoto({ image, className }: { image: Image | null; className?: string }) {
  if (!image) return null;
  return (
    <img
      src={imageAtWidth(image.url, 480, STATEMENT_ASPECT, image)}
      srcSet={imageSrcSet(image.url, [240, 360, 480, 720, 960], STATEMENT_ASPECT, image)}
      sizes="(min-width: 64rem) 25vw, 50vw"
      alt=""
      loading="lazy"
      className={`bg-surface-secondary aspect-[3/4] w-full object-cover ${className ?? ""}`}
    />
  );
}

/** The brand statement on oat: the words on one side, its two photos on the other. */
function BrandStatement({ statement }: { statement: LoaderData["statement"] }) {
  if (!statement.line1 && !statement.line2) return null;
  const hasPhotos = Boolean(statement.image1 || statement.image2);

  return (
    <section aria-labelledby="statement-heading" className="bg-surface-oat mt-16 w-full md:mt-28">
      <div
        className={`max-w-page px-margin mx-auto grid gap-10 py-16 md:py-24 ${hasPhotos ? "lg:grid-cols-2 lg:items-center lg:gap-14" : ""}`}
      >
        <div className="flex flex-col items-start gap-5 md:gap-6">
          <h2
            id="statement-heading"
            className="font-heading text-on-surface text-[clamp(2.25rem,1.3rem_+_3.2vw,4.5rem)] leading-[0.98] font-semibold tracking-[-0.035em] text-balance"
          >
            {[statement.line1, statement.line2].filter(Boolean).join(" ")}
          </h2>
          {statement.text ? (
            <p className="text-on-surface max-w-[52ch] text-[clamp(1rem,0.27rem_+_0.9vw,1.125rem)] leading-relaxed text-pretty">
              {statement.text}
            </p>
          ) : null}
          {statement.linkLabel ? (
            <Link to={statement.link} prefetch="intent" className="pw-link-arrow text-on-surface">
              {statement.linkLabel} <ArrowIcon />
            </Link>
          ) : null}
        </div>
        {hasPhotos ? (
          <div className="grid grid-cols-2 items-end gap-3 md:gap-4">
            <StatementPhoto image={statement.image1} />
            <StatementPhoto image={statement.image2} className="mb-10 md:mb-16" />
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ProductRail({ section }: { section: ProductSection }) {
  const trackRef = useRef<HTMLUListElement>(null);
  if (section.products.length === 0) return null;

  const scroll = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const arrowButton =
    "border-border text-on-surface hover:bg-surface-secondary focus-visible:outline-accent inline-flex size-12 cursor-pointer items-center justify-center rounded-[2px] border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

  return (
    <section aria-labelledby="trending-heading" className="w-full py-20 md:py-28">
      <div className="max-w-page px-margin mx-auto">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-9">
          <h2
            id="trending-heading"
            className="font-heading text-on-surface text-[clamp(1.75rem,0.585rem_+_1.95vw,2.5rem)] leading-[1.04] font-semibold tracking-[-0.025em]"
          >
            {section.heading}
          </h2>
          <div className="flex items-center gap-4">
            <Link to={section.to} prefetch="intent" className="pw-link-arrow text-on-surface">
              View all <ArrowIcon />
            </Link>
            <div className="hidden gap-2 md:flex">
              <button
                type="button"
                className={arrowButton}
                onClick={() => scroll(-1)}
                aria-label="Scroll products left"
              >
                <img
                  src="/icons/icon-chevron-left.svg"
                  alt=""
                  className="size-4"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className={arrowButton}
                onClick={() => scroll(1)}
                aria-label="Scroll products right"
              >
                <img
                  src="/icons/icon-chevron-right.svg"
                  alt=""
                  className="size-4"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>
        <ul
          ref={trackRef}
          role="list"
          className="-mx-margin px-margin scroll-px-margin -mt-2 grid snap-x snap-mandatory auto-cols-[62%] grid-flow-col gap-3 overflow-x-auto pt-2 pb-2 sm:auto-cols-[40%] lg:auto-cols-[calc((100%-2.25rem)/4)]"
          style={{ scrollbarWidth: "none" }}
        >
          {section.products.map((product) => (
            <li key={product.handle} className="snap-start">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      <FullBleedHero hero={loaderData.hero} />
      <NeedTiles explore={loaderData.explore} />
      {loaderData.edit ? <EditSection section={loaderData.edit} /> : null}
      <div className="pt-16 md:pt-28">
        <PetTiles
          panels={loaderData.hero.panels}
          heading="Shop by pet"
          headingId="pets-heading"
          visuallyHiddenHeading
        />
      </div>
      <BrandStatement statement={loaderData.statement} />
      {loaderData.trending ? <ProductRail section={loaderData.trending} /> : null}
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
