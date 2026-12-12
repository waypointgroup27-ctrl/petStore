import { gql } from "@shopify/hydrogen";
import { useRef } from "react";
import { Link } from "react-router";

import { ArrowIcon } from "~/components/Icons";
import { useDesign } from "~/lib/design";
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
        heroButtonLabel: field(key: "hero_button_label") { value }
        heroButtonLink: field(key: "hero_button_link") { value }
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
              products(first: 4) {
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
      title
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
type Panel = { image: Image | null; label: string; to: string; title: string | null };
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

/** The linked collection's title ("Dogs"), which the Two doors hero sets in large type. */
function collectionTitle(field: ReferenceField): string | null {
  const reference = field?.reference;
  if (!reference || !("title" in reference) || typeof reference.title !== "string") return null;
  return reference.title.trim() || null;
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
      title: collectionTitle(home?.panel1Collection),
    },
    {
      image: mediaImage(home?.panel2Image),
      label: text(home?.panel2Label) ?? "",
      to: collectionPath(home?.panel2Collection, "/collections/all"),
      title: collectionTitle(home?.panel2Collection),
    },
  ].filter((panel) => panel.image);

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
      buttonLabel: text(home?.heroButtonLabel),
      buttonLink: text(home?.heroButtonLink) ?? "/collections/all",
      // Optional dedicated hero photo. Without one, single-photo styles use the first
      // panel's image and Editorial shows both panels.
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

/** The photo for single-image hero styles: the hero photo, else the first panel's. */
function heroPhoto(hero: HeroData): Image | null {
  return hero.image ?? hero.panels[0]?.image ?? null;
}

const HEADING_CLASS =
  "font-heading max-w-[17ch] text-[clamp(2.75rem,1.35rem_+_4.5vw,5.5rem)] leading-[0.96] font-semibold tracking-[-0.035em] text-balance";
const TEXT_CLASS =
  "max-w-[38ch] text-[clamp(1rem,0.281rem_+_0.938vw,1.1875rem)] leading-relaxed text-pretty";
const BUTTON_CLASS =
  "rounded-button focus-visible:outline-accent inline-flex h-12 items-center justify-center px-7 text-[0.9375rem] font-semibold no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:w-full";

/** The hero photo. It is the page's largest image, so it loads first. */
function HeroPhoto({
  image,
  sizes,
  className,
}: {
  image: Image;
  sizes: string;
  className: string;
}) {
  return (
    <img
      src={imageAtWidth(image.url, 1200, undefined, image)}
      srcSet={imageSrcSet(image.url, [390, 600, 800, 1000, 1200, 1600, 2000], undefined, image)}
      sizes={sizes}
      alt={image.altText ?? ""}
      loading="eager"
      fetchPriority="high"
      className={className}
    />
  );
}

/**
 * The hero's call to action plus the "Shop dogs / Shop cats" links taken from the two
 * hero panels. `onPhoto` switches to light colours for text laid over the photo.
 */
function HeroActions({ hero, onPhoto = false }: { hero: HeroData; onPhoto?: boolean }) {
  const links = hero.panels.filter((panel) => panel.label);
  if (!hero.buttonLabel && links.length === 0) return null;

  return (
    <div className="flex w-full flex-col items-start gap-5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-7">
      {hero.buttonLabel ? (
        <Link
          to={hero.buttonLink}
          prefetch="intent"
          className={`${BUTTON_CLASS} ${onPhoto ? "bg-white text-[#1e221c] hover:bg-white/90" : "button-primary"}`}
        >
          {hero.buttonLabel}
        </Link>
      ) : null}
      {links.length > 0 ? (
        <ul role="list" className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {links.map((panel) => (
            <li key={panel.to}>
              <Link
                to={panel.to}
                prefetch="intent"
                className={`pw-link-arrow ${onPhoto ? "text-white" : "text-on-surface"}`}
              >
                {panel.label} <ArrowIcon />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function HeroCopy({ hero, onPhoto = false }: { hero: HeroData; onPhoto?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-6 md:gap-8">
      <h1
        id="hero-heading"
        className={`${HEADING_CLASS} ${onPhoto ? "text-white" : "text-on-surface"}`}
      >
        {hero.heading}
      </h1>
      {hero.text ? (
        <p className={`${TEXT_CLASS} ${onPhoto ? "text-white/90" : "text-on-surface/80"}`}>
          {hero.text}
        </p>
      ) : null}
      <HeroActions hero={hero} onPhoto={onPhoto} />
    </div>
  );
}

/** Large headline with the intro beside it, then a wide photo (or the two panels). */
function EditorialHero({ hero }: { hero: HeroData }) {
  const panels = hero.image ? [] : hero.panels;
  const count = panels.length;

  return (
    <section aria-labelledby="hero-heading" className="pt-8 md:pt-14">
      <div className="max-w-page px-margin mx-auto grid w-full gap-6 pb-8 md:pb-14 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-end lg:gap-16">
        <h1 id="hero-heading" className={`${HEADING_CLASS} text-on-surface`}>
          {hero.heading}
        </h1>
        <div className="flex flex-col items-start gap-6 lg:pb-1.5">
          {hero.text ? <p className={`${TEXT_CLASS} text-on-surface/80`}>{hero.text}</p> : null}
          <HeroActions hero={hero} />
        </div>
      </div>

      {hero.image ? (
        <div className="bg-surface-secondary relative aspect-[4/5] overflow-hidden sm:aspect-[16/9] md:aspect-auto md:h-[clamp(27.5rem,66svh,50rem)]">
          <HeroPhoto
            image={hero.image}
            sizes="100vw"
            className="absolute inset-0 size-full object-cover object-[center_40%]"
          />
        </div>
      ) : count > 0 ? (
        <ul
          role="list"
          className={`grid gap-1 md:h-[clamp(27.5rem,66svh,50rem)] md:gap-1.5 ${count === 2 ? "aspect-[8/5] grid-cols-2 md:aspect-auto" : "aspect-[4/5] grid-cols-1 md:aspect-auto"}`}
        >
          {panels.map((panel, index) => (
            <li key={panel.to + index} className="min-w-0">
              <PanelLink
                panel={panel}
                sizes={count === 2 ? "50vw" : "100vw"}
                priority={index === 0}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Text on a tinted panel on one side, the photo filling the other half edge to edge. */
function SplitHero({ hero }: { hero: HeroData }) {
  const photo = heroPhoto(hero);
  return (
    <section
      aria-labelledby="hero-heading"
      className="grid lg:min-h-[min(calc(100svh-7rem),56rem)] lg:grid-cols-2"
    >
      <div className="bg-surface-secondary px-margin flex flex-col justify-center py-14 md:py-20 lg:ps-[max(var(--spacing-margin),calc((100vw-var(--spacing-page))/2+var(--spacing-margin)))] lg:pe-16">
        <HeroCopy hero={hero} />
      </div>
      {photo ? (
        <div className="bg-surface-oat relative aspect-[4/5] overflow-hidden sm:aspect-[4/3] lg:aspect-auto">
          <HeroPhoto
            image={photo}
            sizes="(min-width: 64rem) 50vw, 100vw"
            className="absolute inset-0 size-full object-cover object-[center_30%]"
          />
        </div>
      ) : null}
    </section>
  );
}

/** Text beside the photo, which sits in an arch over a soft offset shape. */
function ArchHero({ hero }: { hero: HeroData }) {
  const photo = heroPhoto(hero);
  return (
    <section
      aria-labelledby="hero-heading"
      className="max-w-page px-margin mx-auto grid w-full items-center gap-12 py-12 md:py-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-20 lg:py-20"
    >
      <HeroCopy hero={hero} />
      {photo ? (
        <div className="relative mx-auto w-full max-w-[22rem] sm:max-w-[28rem] lg:me-0">
          <div
            aria-hidden="true"
            className="bg-surface-oat absolute inset-0 translate-x-4 translate-y-4 rounded-t-full md:translate-x-6 md:translate-y-6"
          />
          <div className="bg-surface-secondary relative aspect-[4/5] overflow-hidden rounded-t-full">
            <HeroPhoto
              image={photo}
              sizes="(min-width: 40rem) 28rem, 22rem"
              className="absolute inset-0 size-full object-cover object-[center_30%]"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** The photo fills the first screen with the headline over a dark gradient for contrast. */
function FullBleedHero({ hero }: { hero: HeroData }) {
  const photo = heroPhoto(hero);
  if (!photo) return <SplitHero hero={hero} />;

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate flex min-h-[min(calc(100svh-7rem),52rem)] items-end overflow-hidden bg-[#1e221c] max-md:min-h-[36rem]"
    >
      <HeroPhoto
        image={photo}
        sizes="100vw"
        className="absolute inset-0 -z-10 size-full object-cover object-[center_60%]"
      />
      {/* Darkens the lower half so the white text keeps 4.5:1 or more on any photo. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/50 via-50% to-black/0"
      />
      <div className="max-w-page px-margin mx-auto w-full pt-40 pb-12 [--color-accent:#ffffff] md:pb-16">
        <HeroCopy hero={hero} onPhoto />
      </div>
    </section>
  );
}

/** A hero panel. Both panels load eagerly, but only the first (`priority`) at high priority. */
function PanelLink({
  panel,
  sizes,
  priority,
  large = false,
}: {
  panel: Panel;
  sizes: string;
  priority: boolean;
  large?: boolean;
}) {
  return (
    <Link
      to={panel.to}
      prefetch="intent"
      className="pw-zoom bg-surface-secondary focus-visible:outline-on-surface relative block size-full overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-8"
    >
      {panel.image ? (
        <img
          src={imageAtWidth(panel.image.url, 1200, undefined, panel.image)}
          srcSet={imageSrcSet(
            panel.image.url,
            [390, 600, 800, 1000, 1200, 1600],
            undefined,
            panel.image,
          )}
          sizes={sizes}
          alt={panel.label ? "" : (panel.image.altText ?? "")}
          loading="eager"
          fetchPriority={priority ? "high" : "auto"}
          className="absolute inset-0 size-full object-cover object-[center_60%]"
        />
      ) : null}
      {panel.label ? (
        <span
          className={`pw-chip absolute start-3 bottom-3 px-3 py-2.5 text-[0.8125rem] font-medium md:start-10 md:bottom-10 ${large ? "md:px-6 md:py-4 md:text-lg" : "md:px-4.5 md:py-3.25 md:text-[0.9375rem]"}`}
        >
          {panel.label} <ArrowIcon />
        </span>
      ) : null}
    </Link>
  );
}

/** A centred headline over the dog and cat panels, side by side. */
function ShopByPetHero({ hero }: { hero: HeroData }) {
  const count = hero.panels.length;
  if (count === 0) return <SplitHero hero={hero} />;

  return (
    <section aria-labelledby="hero-heading" className="pt-10 md:pt-16">
      <div className="max-w-page px-margin mx-auto flex flex-col items-center gap-5 pb-8 text-center md:pb-12">
        <h1 id="hero-heading" className={`${HEADING_CLASS} text-on-surface`}>
          {hero.heading}
        </h1>
        {hero.text ? <p className={`${TEXT_CLASS} text-on-surface/80`}>{hero.text}</p> : null}
        {hero.buttonLabel ? (
          <Link to={hero.buttonLink} prefetch="intent" className="pw-link-arrow text-on-surface">
            {hero.buttonLabel} <ArrowIcon />
          </Link>
        ) : null}
      </div>
      <ul
        role="list"
        className={`grid gap-1 md:h-[clamp(28.75rem,70svh,51.25rem)] md:gap-1.5 ${count === 2 ? "aspect-[8/5] grid-cols-2 md:aspect-auto" : "aspect-[4/5] md:aspect-auto"}`}
      >
        {hero.panels.map((panel, index) => (
          <li key={panel.to + index} className="min-w-0">
            <PanelLink
              panel={panel}
              sizes={count === 2 ? "50vw" : "100vw"}
              priority={index === 0}
              large
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The dog and cat panels as two tall photos straight under the header, each named in large
 * type ("Dogs", from the panel's collection). The headline sits across the top of both.
 */
function TwoDoorsHero({ hero }: { hero: HeroData }) {
  const count = hero.panels.length;
  if (count === 0) return <SplitHero hero={hero} />;

  return (
    // Two rows: the headline, then the door names. The photos span both (a subgrid), so a
    // long headline or a large text size pushes the names down rather than covering them.
    <section
      aria-labelledby="hero-heading"
      className="grid min-h-[clamp(30rem,calc(100svh-8rem),52rem)] grid-rows-[auto_1fr]"
    >
      {/* Above the photos for screen readers and keyboard order; drawn over them. A dark
          wash keeps the white text at 4.5:1 or more on any photo. Clicks on the wash fall
          through to the photo links underneath. */}
      <div className="pointer-events-none z-10 col-start-1 row-start-1 flex flex-col items-center gap-3 bg-gradient-to-b from-black/85 via-black/80 via-[calc(100%-4rem)] to-black/0 px-margin pt-8 pb-16 text-center text-white [--color-accent:#ffffff] md:gap-4 md:pt-12 md:pb-24">
        <h1
          id="hero-heading"
          className="font-heading max-w-[18ch] text-[clamp(2rem,1.25rem_+_2.5vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance"
        >
          {hero.heading}
        </h1>
        {hero.text ? <p className={`${TEXT_CLASS} text-white/90`}>{hero.text}</p> : null}
        {hero.buttonLabel ? (
          <Link
            to={hero.buttonLink}
            prefetch="intent"
            className="pw-link-arrow pointer-events-auto text-white"
          >
            {hero.buttonLabel} <ArrowIcon />
          </Link>
        ) : null}
      </div>
      <ul
        role="list"
        className={`col-start-1 row-span-2 row-start-1 grid grid-rows-subgrid ${count === 2 ? "grid-cols-2" : "grid-cols-1"}`}
      >
        {hero.panels.map((panel, index) => (
          <li key={panel.to + index} className="row-span-2 grid min-w-0 grid-rows-subgrid">
            <DoorLink panel={panel} sizes={count === 2 ? "50vw" : "100vw"} priority={index === 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One Two doors panel: the photo, its collection's name in large type, and the link label. */
function DoorLink({ panel, sizes, priority }: { panel: Panel; sizes: string; priority: boolean }) {
  // A link always has a name: the collection, else the admin label, else "Shop all".
  const name = panel.title ?? (panel.label || "Shop all");
  const label = panel.title ? panel.label : "";

  return (
    <Link
      to={panel.to}
      prefetch="intent"
      // The ring is white on a dark inner band, so it shows on any photo (2.4.13).
      className="pw-zoom bg-surface-inverse relative isolate row-span-2 grid grid-rows-subgrid overflow-hidden px-3 pb-3 text-white focus-visible:shadow-[inset_0_0_0_0.75rem_rgb(0_0_0/0.7)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-8 focus-visible:outline-white sm:px-6 sm:pb-6 md:px-10 md:pb-10"
    >
      {panel.image ? (
        <img
          src={imageAtWidth(panel.image.url, 1200, undefined, panel.image)}
          srcSet={imageSrcSet(
            panel.image.url,
            [390, 600, 800, 1000, 1200, 1600],
            undefined,
            panel.image,
          )}
          sizes={sizes}
          alt=""
          loading="eager"
          fetchPriority={priority ? "high" : "auto"}
          className="absolute inset-0 -z-20 size-full object-cover object-[center_60%]"
        />
      ) : null}
      <span className="relative row-start-2 flex flex-col items-start gap-1 self-end pt-24 md:flex-row md:items-end md:justify-between md:gap-6">
        {/* Under the words, out to the photo's edges, and as tall as they are: white text keeps
            4.5:1 or more on any photo, at any text size. */}
        <span
          aria-hidden="true"
          className="absolute -inset-x-3 -bottom-3 top-0 -z-10 bg-gradient-to-t from-black/85 via-black/80 via-[calc(100%-6rem)] to-black/0 sm:-inset-x-6 sm:-bottom-6 md:-inset-x-10 md:-bottom-10"
        />
        {name ? (
          <span className="font-heading text-[clamp(2.25rem,1rem_+_6vw,8.5rem)] leading-[0.85] font-semibold tracking-[-0.05em] wrap-anywhere">
            {name}
          </span>
        ) : null}
        {/* Keeps a space between the two in the link's name: "Dogs Shop dogs". */}
        {name && label ? " " : null}
        {label ? (
          <span className="pw-link-arrow text-[0.9375rem] font-semibold md:mb-1 md:text-base">
            {label} <ArrowIcon />
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/** Picks the hero layout from the design settings (Shopify admin, or a /settings preview). */
function Hero({ hero }: { hero: HeroData }) {
  const { hero: style } = useDesign();
  switch (style) {
    case "editorial":
      return <EditorialHero hero={hero} />;
    case "arch":
      return <ArchHero hero={hero} />;
    case "full-bleed":
      return <FullBleedHero hero={hero} />;
    case "shop-by-pet":
      return <ShopByPetHero hero={hero} />;
    case "two-doors":
      return <TwoDoorsHero hero={hero} />;
    default:
      return <SplitHero hero={hero} />;
  }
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
      <h2
        id={id}
        className="font-heading text-on-surface text-[clamp(1.75rem,0.585rem_+_1.95vw,2.5rem)] leading-[1.04] font-semibold tracking-[-0.025em] text-balance"
      >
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

function ProductGridSection({ section }: { section: ProductSection }) {
  if (section.products.length === 0) return null;

  return (
    <section
      aria-labelledby="edit-heading"
      className="max-w-page px-margin mx-auto w-full pt-16 md:pt-24"
    >
      <SectionHeader
        id="edit-heading"
        heading={section.heading}
        to={section.to}
        linkLabel="Shop the edit"
      />
      <ul role="list" className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
        {section.products.map((product) => (
          <li key={product.handle}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// Below 22.5rem wide the tiles stack in one column: under 360px at the default 16px font, under
// 540px when the browser's default font is 24px. Narrower than that, a half-width tile can't fit
// "Enrichment" and its arrow, so the arrow ran off the label (docs/accessibility.md §2.4).
const TILE_LAYOUT = [
  "col-span-2 max-[22.5rem]:col-span-1 aspect-[4/3] lg:col-[1/7] lg:row-[1/3] lg:aspect-auto",
  "aspect-[3/4] max-[22.5rem]:aspect-[4/3] lg:col-[7/10] lg:row-[1] lg:aspect-auto",
  "aspect-[3/4] max-[22.5rem]:aspect-[4/3] lg:col-[10/13] lg:row-[1] lg:aspect-auto",
  "col-span-2 max-[22.5rem]:col-span-1 aspect-[16/9] lg:col-[7/13] lg:row-[2] lg:aspect-auto",
];

function CollectionTiles({ explore }: { explore: LoaderData["explore"] }) {
  if (explore.tiles.length === 0) return null;

  return (
    <section
      aria-labelledby="explore-heading"
      className="max-w-page px-margin mx-auto w-full pt-16 pb-20 md:pt-24 md:pb-28"
    >
      <SectionHeader
        id="explore-heading"
        heading={explore.heading ?? "Explore the collection"}
        to="/collections/all"
        linkLabel="Shop all"
      />
      <ul
        role="list"
        className="grid grid-cols-2 gap-2 max-[22.5rem]:grid-cols-1 lg:grid-cols-12 lg:grid-rows-[repeat(2,clamp(16.25rem,25vw,22.5rem))] lg:gap-3"
      >
        {explore.tiles.map((tile, index) => (
          <li key={tile.id} className={`min-w-0 ${TILE_LAYOUT[index] ?? "aspect-[3/4]"}`}>
            <Link
              to={tile.to}
              prefetch="intent"
              className="pw-zoom bg-surface-secondary focus-visible:outline-on-surface relative block size-full overflow-hidden no-underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-8"
            >
              {tile.image ? (
                <img
                  src={imageAtWidth(tile.image.url, 960, undefined, tile.image)}
                  srcSet={imageSrcSet(
                    tile.image.url,
                    [360, 540, 720, 960, 1200],
                    undefined,
                    tile.image,
                  )}
                  sizes={
                    index === 0 || index === 3
                      ? "(min-width: 64rem) 50vw, 100vw"
                      : "(max-width: 22.5rem) 100vw, (min-width: 64rem) 25vw, 50vw"
                  }
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover object-[center_62%]"
                />
              ) : null}
              <span className="pw-chip absolute start-2.5 bottom-2.5 max-w-[calc(100%-1.25rem)] flex-col !items-start !gap-1 px-3.5 py-3 lg:start-5 lg:bottom-5 lg:max-w-[calc(100%-2.5rem)] lg:px-5 lg:py-4">
                <span className="font-heading inline-flex items-center gap-2 text-[clamp(1rem,0.338rem_+_1.125vw,1.375rem)] leading-[1.1] font-semibold tracking-[-0.015em]">
                  {tile.title} <ArrowIcon />
                </span>
                {tile.text ? (
                  <span
                    className={`text-on-surface/80 text-sm leading-snug ${index === 1 || index === 2 ? "max-sm:hidden" : ""}`}
                  >
                    {tile.text}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pill({ image }: { image: Image | null }) {
  if (!image) return null;
  return (
    <span
      aria-hidden="true"
      className="bg-on-surface/10 inline-block h-[0.86em] w-[1.9em] shrink-0 overflow-hidden rounded-full align-middle"
    >
      <img
        src={imageAtWidth(image.url, 320, undefined, image)}
        srcSet={imageSrcSet(image.url, [160, 240, 320, 480], undefined, image)}
        sizes="(min-width: 64rem) 200px, 120px"
        alt=""
        loading="lazy"
        className="size-full object-cover object-[center_62%]"
      />
    </span>
  );
}

function BrandStatement({ statement }: { statement: LoaderData["statement"] }) {
  if (!statement.line1 && !statement.line2) return null;

  return (
    <section aria-labelledby="statement-heading" className="bg-surface-oat w-full py-20 md:py-28">
      <div className="max-w-page px-margin mx-auto flex flex-col items-center gap-6 text-center md:gap-8">
        <h2
          id="statement-heading"
          className="font-heading text-on-surface flex flex-col items-center gap-[0.06em] text-[clamp(2.25rem,1.44rem_+_4.8vw,5.625rem)] leading-none font-semibold tracking-[-0.035em]"
        >
          {statement.line1 ? (
            <span className="inline-flex flex-wrap items-center justify-center gap-x-[0.22em] text-balance">
              {statement.line1}
              <Pill image={statement.image1} />
            </span>
          ) : null}
          {statement.line2 ? (
            <span className="inline-flex flex-wrap items-center justify-center gap-x-[0.22em] text-balance">
              <Pill image={statement.image2} />
              {statement.line2}
            </span>
          ) : null}
        </h2>
        {statement.text ? (
          <p className="text-on-surface/85 max-w-[56ch] text-[clamp(1rem,0.27rem_+_0.9vw,1.125rem)] leading-relaxed text-pretty">
            {statement.text}
          </p>
        ) : null}
        {statement.linkLabel ? (
          <Link to={statement.link} prefetch="intent" className="pw-link-arrow text-on-surface">
            {statement.linkLabel} <ArrowIcon />
          </Link>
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
          className="-mx-margin px-margin scroll-px-margin grid snap-x snap-mandatory auto-cols-[62%] grid-flow-col gap-3 overflow-x-auto pb-2 sm:auto-cols-[40%] lg:auto-cols-[calc((100%-2.25rem)/4)]"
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
      <Hero hero={loaderData.hero} />
      {loaderData.edit ? <ProductGridSection section={loaderData.edit} /> : null}
      <CollectionTiles explore={loaderData.explore} />
      <BrandStatement statement={loaderData.statement} />
      {loaderData.trending ? <ProductRail section={loaderData.trending} /> : null}
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
