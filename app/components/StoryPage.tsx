// The About page's photo-led layout. Its words are the About page in Shopify admin (Online
// Store › Pages › About): the first paragraph, then one section per heading. Its photos and
// the two "shop by pet" tiles come from the homepage entry (Content › Metaobjects ›
// "PAWVEN homepage"), so the page needs no content of its own beyond its text.
import { PetTiles, type PetPanel, type PetTileImage } from "~/components/PetTiles";
import { imageAtWidth, imageSrcSet } from "~/lib/image";
import type { Story } from "~/lib/story-sections";

/** Photos for the page, in the order it uses them; any may be missing. */
export type StoryPhotos = {
  hero: PetTileImage | null;
  /** Used two at a time by the plain sections and one at a time by the oat ones. */
  pool: PetTileImage[];
  panels: PetPanel[];
};

const SECTION_ASPECT = 3 / 4;

function Photo({
  image,
  aspect,
  sizes,
  className,
}: {
  image: PetTileImage;
  aspect: number;
  sizes: string;
  className?: string;
}) {
  return (
    <img
      src={imageAtWidth(image.url, 640, aspect, image)}
      srcSet={imageSrcSet(image.url, [320, 480, 640, 960, 1280], aspect, image)}
      sizes={sizes}
      alt=""
      loading="lazy"
      className={`bg-surface-secondary w-full object-cover ${className ?? ""}`}
    />
  );
}

const SECTION_HEADING =
  "font-heading text-on-surface text-[clamp(1.875rem,1.2rem_+_2.2vw,3.25rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance";

/**
 * Sections alternate: on the plain background two photos sit beside the words; on oat, one
 * tall photo. A section with no photos left takes the full width.
 */
function StorySections({ story, pool }: { story: Story; pool: PetTileImage[] }) {
  let next = 0;
  return story.sections.map((section, index) => {
    const oat = index % 2 === 1;
    const photos = pool.slice(next, next + (oat ? 1 : 2));
    next += photos.length;
    const number = String(index + 1).padStart(2, "0");
    const words = (
      <div className="flex min-w-0 flex-col items-start gap-4 md:gap-5">
        <span
          aria-hidden="true"
          // Terracotta is under 4.5:1 on oat, so the oat sections number in dark brown.
          className={`${oat ? "text-on-surface" : "text-primary"} text-[0.8125rem] font-semibold`}
        >
          {number}
        </span>
        <h2 id={section.id} className={SECTION_HEADING}>
          {section.heading}
        </h2>
        <div
          className="richtext pw-prose text-on-surface max-w-[48ch] text-[clamp(1rem,0.8rem_+_0.4vw,1.125rem)]"
          dangerouslySetInnerHTML={{ __html: section.html }}
        />
      </div>
    );
    const grid = photos.length > 0 ? "lg:grid-cols-2 lg:items-center lg:gap-14" : "";

    if (oat) {
      return (
        <section
          key={section.id}
          aria-labelledby={section.id}
          className="bg-surface-oat mt-16 md:mt-28"
        >
          <div className={`max-w-page px-margin mx-auto grid gap-10 py-14 md:py-24 ${grid}`}>
            {words}
            {photos[0] ? (
              <Photo
                image={photos[0]}
                aspect={4 / 5}
                sizes="(min-width: 64rem) 50vw, 100vw"
                className="aspect-[4/5]"
              />
            ) : null}
          </div>
        </section>
      );
    }
    return (
      <section
        key={section.id}
        aria-labelledby={section.id}
        className={`max-w-page px-margin mx-auto grid w-full gap-10 pt-16 md:pt-28 ${grid}`}
      >
        {photos.length > 0 ? (
          <div className="grid grid-cols-2 items-end gap-3 md:gap-4">
            {photos.map((photo, photoIndex) => (
              <Photo
                key={`${photoIndex}-${photo.url}`}
                image={photo}
                aspect={SECTION_ASPECT}
                sizes="(min-width: 64rem) 25vw, 50vw"
                className={`aspect-[3/4] ${photoIndex === 0 && photos.length > 1 ? "mb-10 md:mb-16" : ""}`}
              />
            ))}
          </div>
        ) : null}
        {words}
      </section>
    );
  });
}

/** The About page: a full-bleed photo with the title, the intro, its sections, then the pet tiles. */
export function StoryPage({
  title,
  story,
  photos,
}: {
  title: string;
  story: Story;
  photos: StoryPhotos;
}) {
  const { hero } = photos;
  return (
    <main className="flex-1" id="main-content" tabIndex={-1}>
      {hero ? (
        <section className="bg-surface-inverse relative isolate flex min-h-[32rem] items-end overflow-hidden md:min-h-[40rem]">
          {/* The page's largest image, so it loads first. */}
          <img
            src={imageAtWidth(hero.url, 1200, undefined, hero)}
            srcSet={imageSrcSet(hero.url, [390, 600, 800, 1000, 1200, 1600, 2000], undefined, hero)}
            sizes="100vw"
            alt=""
            loading="eager"
            fetchPriority="high"
            className="absolute inset-0 -z-20 size-full object-cover object-[center_55%]"
          />
          <div className="max-w-page px-margin relative mx-auto w-full pt-36 pb-10 text-white [--color-accent:#ffffff] md:pb-16">
            {/* Solid behind the words and fading only in the top padding, as on the homepage
                hero, so white text keeps 4.5:1 on any photo. */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-gradient-to-t from-black/80 via-black/65 via-[calc(100%-9rem)] to-black/0"
            />
            <h1 className="font-heading max-w-[16ch] text-[clamp(2.5rem,1.4rem_+_4.2vw,5rem)] leading-[0.98] font-semibold tracking-[-0.035em] text-balance">
              {title}
            </h1>
          </div>
        </section>
      ) : (
        <div className="max-w-page px-margin mx-auto w-full pt-12 md:pt-20">
          <h1 className="font-heading text-on-surface max-w-[16ch] text-[clamp(2.5rem,1.4rem_+_4.2vw,5rem)] leading-[0.98] font-semibold tracking-[-0.035em] text-balance">
            {title}
          </h1>
        </div>
      )}

      {story.intro ? (
        <div
          className="max-w-page px-margin font-heading text-on-surface mx-auto w-full pt-12 text-[clamp(1.375rem,1rem_+_1.3vw,2.125rem)] leading-[1.3] tracking-[-0.015em] md:pt-24 [&_p]:max-w-[34ch] [&_p+p]:mt-4"
          dangerouslySetInnerHTML={{ __html: story.intro }}
        />
      ) : null}

      <StorySections story={story} pool={photos.pool} />

      <div className="pt-16 pb-20 md:pt-28 md:pb-28">
        <PetTiles panels={photos.panels} heading="Start shopping" headingId="start-shopping" />
      </div>
    </main>
  );
}
