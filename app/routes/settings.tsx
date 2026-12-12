import { useEffect, useId, useState, type ReactNode } from "react";
import { data, Link, redirect, useLocation, useRouteLoaderData } from "react-router";

import { Wordmark, type WordmarkHandle } from "~/components/Logo";
import { WORDMARK_OUTLINES } from "~/components/wordmarks.generated";
import { isCrossSiteRequest } from "~/lib/cross-site";
import {
  BODY_FONTS,
  clearDesignCookie,
  COLOUR_SCHEMES,
  DESIGN_OPTIONS,
  designFromCookie,
  designFromForm,
  FALLBACK_DESIGN,
  FONT_GROUPS,
  HEADING_FONTS,
  HERO_STYLES,
  LOGO_FONTS,
  optionLabel,
  SCHEME_TONES,
  serializeDesignCookie,
  useDesignState,
  useSubmitDesign,
  type DesignField,
  type HeroStyleId,
} from "~/lib/design";
import { envContext } from "~/lib/env";
import { safeRedirect } from "~/lib/safe-redirect";
import { storefrontConfig } from "~/lib/shop";
import { formatPageTitle, getShopNameFromRootMatch } from "~/lib/storefront-shop";

import type { Route } from "./+types/settings";

/** Every logo outline, so the previews and the header can draw any option at once. */
export const handle: WordmarkHandle = { wordmarkOutlines: WORDMARK_OUTLINES };

export function meta({ error, matches }: Route.MetaArgs) {
  const robots = { name: "robots", content: "noindex, nofollow" };
  // On an error the ErrorBoundary renders its own <title>.
  if (error) return [robots];
  const shopName = getShopNameFromRootMatch(matches[0]);
  return [{ title: formatPageTitle("Design settings", shopName) }, robots];
}

export async function loader({ context }: Route.LoaderArgs) {
  const domain = context.get(envContext).PUBLIC_STORE_DOMAIN || storefrontConfig.storeDomain;
  const storeHandle = domain.endsWith(".myshopify.com")
    ? domain.slice(0, -".myshopify.com".length)
    : null;
  return { storeHandle };
}

/**
 * Saves a preview to this browser's cookie, or clears it ("Reset"). Nothing here
 * changes what other visitors see: store-wide defaults are edited in Shopify admin.
 * Posts from other sites are refused, so they can't change a visitor's preview or
 * use the redirect below.
 */
export async function action({ request }: Route.ActionArgs) {
  if (isCrossSiteRequest(request)) {
    throw new Response("Forbidden", { status: 403, statusText: "Forbidden" });
  }

  const form = await request.formData();
  const secure = new URL(request.url).protocol === "https:";
  const headers = new Headers();

  if (form.get("intent") === "reset") {
    headers.append("Set-Cookie", clearDesignCookie(secure));
  } else {
    const base =
      designFromCookie(request.headers.get("Cookie"), FALLBACK_DESIGN) ?? FALLBACK_DESIGN;
    headers.append("Set-Cookie", serializeDesignCookie(designFromForm(form, base), secure));
  }

  // Script-driven saves stay on the page; plain form posts go back where they came from.
  if (form.get("live") === "1") return data({ ok: true }, { headers });
  return redirect(safeRedirect(form.get("redirectTo"), request.url, "/settings"), { headers });
}

function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

const cardClass =
  "group border-border bg-surface relative flex flex-col gap-3 rounded-[2px] border p-3 hover:border-border-control has-checked:border-on-surface has-checked:ring-1 has-checked:ring-on-surface has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";

/**
 * One choice: a preview, a radio and its name. The label is stretched over the whole
 * card, so anywhere on it selects the option, while the accessible name stays short.
 */
function OptionCard({
  field,
  value,
  label,
  description,
  checked,
  preview,
}: {
  field: DesignField;
  value: string;
  label: string;
  description?: string;
  checked: boolean;
  preview: ReactNode;
}) {
  const id = useId();
  const submit = useSubmitDesign();

  return (
    <li className={cardClass}>
      <div aria-hidden="true">{preview}</div>
      <div className="flex items-center gap-2.5">
        <input
          id={id}
          type="radio"
          name={field}
          value={value}
          checked={checked}
          onChange={(event) => {
            if (event.currentTarget.form) submit(event.currentTarget.form);
          }}
          aria-describedby={description ? `${id}-description` : undefined}
          className="pw-radio"
        />
        <label
          htmlFor={id}
          className="text-on-surface cursor-pointer text-sm font-medium after:absolute after:inset-0"
        >
          {label}
        </label>
      </div>
      {description ? (
        <p
          id={`${id}-description`}
          className="text-on-surface-secondary -mt-1 text-[0.8125rem] leading-snug"
        >
          {description}
        </p>
      ) : null}
    </li>
  );
}

function OptionGroup({
  title,
  intro,
  children,
  action,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <fieldset className="border-border min-w-0 border-t pt-8 md:pt-10">
      {/* Floated so the legend lays out like a normal block (and stays the fieldset's name). */}
      <legend className="float-left mb-2 w-full">
        <h2 className="font-heading text-on-surface text-[clamp(1.375rem,0.45rem_+_1.5vw,1.75rem)] leading-tight font-semibold tracking-[-0.02em]">
          {title}
        </h2>
      </legend>
      <div className="mb-6 flex clear-both flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <p className="text-on-surface-secondary max-w-[60ch] text-[0.9375rem]">{intro}</p>
        {action}
      </div>
      <div className="flex flex-col gap-8">{children}</div>
    </fieldset>
  );
}

/**
 * A grid of options, with a subheading when a group is split (Light / Dark, Serif ...).
 * `deferred` skips rendering until the list nears the screen, so the page only downloads
 * the fonts you scroll to. The padding keeps card focus outlines inside its paint box.
 */
function OptionList({
  label,
  columns,
  deferred = false,
  children,
}: {
  label?: string;
  columns: string;
  deferred?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role={label ? "group" : undefined}
      aria-labelledby={label ? id : undefined}
      className="flex flex-col gap-3"
    >
      {label ? (
        <h3
          id={id}
          className="text-on-surface-secondary text-xs font-medium tracking-[0.12em] uppercase"
        >
          {label}
        </h3>
      ) : null}
      <ul
        role="list"
        className={`-m-1.5 grid gap-3 p-1.5 ${columns} ${deferred ? "[contain-intrinsic-size:auto_24rem] [content-visibility:auto]" : ""}`}
      >
        {children}
      </ul>
    </div>
  );
}

function SchemePreview({ swatches }: { swatches: (typeof COLOUR_SCHEMES)[number]["swatches"] }) {
  return (
    <div
      className="flex aspect-[16/10] flex-col justify-between overflow-hidden rounded-[2px] p-3 ring-1 ring-black/10"
      style={{ background: swatches.surface, color: swatches.ink }}
    >
      <span className="font-heading text-2xl leading-none font-semibold tracking-[-0.02em]">
        Aa
      </span>
      <span className="flex items-end justify-between gap-2">
        <span
          className="shrink-0 rounded-[2px] px-2 py-1.5 text-xs font-semibold whitespace-nowrap"
          style={{ background: swatches.button, color: swatches.buttonText }}
        >
          Shop now
        </span>
        <span className="flex gap-1">
          {[swatches.surface, swatches.band, swatches.ink].map((colour) => (
            <span
              key={colour}
              className="size-3.5 rounded-full ring-1 ring-black/15 sm:size-4"
              style={{ background: colour }}
            />
          ))}
        </span>
      </span>
    </div>
  );
}

const line = "bg-on-surface/70 block h-0.75 rounded-full";

/** A small wireframe of each hero layout. */
function HeroPreview({ style }: { style: HeroStyleId }) {
  const photo = "bg-sage block";
  const frame = "border-border bg-surface flex aspect-[16/10] overflow-hidden rounded-[2px] border";

  switch (style) {
    case "split":
      return (
        <div className={frame}>
          <span className="bg-surface-secondary flex w-1/2 flex-col justify-center gap-1.5 p-3">
            <span className={`${line} h-1.25 w-4/5`} />
            <span className={`${line} h-1.25 w-3/5`} />
            <span className={`${line} mt-1 w-2/3 opacity-50`} />
            <span className="bg-on-surface mt-1.5 block h-2.5 w-10 rounded-[1px]" />
          </span>
          <span className={`${photo} w-1/2`} />
        </div>
      );
    case "arch":
      return (
        <div className={`${frame} items-center gap-3 p-3`}>
          <span className="flex flex-1 flex-col gap-1.5">
            <span className={`${line} h-1.25 w-4/5`} />
            <span className={`${line} h-1.25 w-3/5`} />
            <span className={`${line} mt-1 w-2/3 opacity-50`} />
            <span className="bg-on-surface mt-1.5 block h-2.5 w-10 rounded-[1px]" />
          </span>
          <span className="relative h-full w-[38%]">
            <span className="bg-surface-oat absolute inset-x-[-8%] top-[16%] bottom-0 rounded-t-full" />
            <span className={`${photo} absolute inset-x-0 top-0 bottom-[6%] rounded-t-full`} />
          </span>
        </div>
      );
    case "full-bleed":
      return (
        <div className={`${frame} relative`}>
          <span className={`${photo} absolute inset-0`} />
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/0" />
          <span className="relative mt-auto flex w-full flex-col gap-1.5 p-3">
            <span className="block h-1.25 w-1/2 rounded-full bg-white" />
            <span className="block h-1.25 w-1/3 rounded-full bg-white" />
            <span className="mt-1.5 block h-2.5 w-10 rounded-[1px] bg-white" />
          </span>
        </div>
      );
    case "editorial":
      return (
        <div className={`${frame} flex-col`}>
          <span className="flex items-end gap-3 p-3">
            <span className="flex flex-1 flex-col gap-1.5">
              <span className={`${line} h-1.5 w-full`} />
              <span className={`${line} h-1.5 w-2/3`} />
            </span>
            <span className="flex w-1/3 flex-col gap-1">
              <span className={`${line} w-full opacity-50`} />
              <span className="bg-on-surface mt-1 block h-2.5 w-10 rounded-[1px]" />
            </span>
          </span>
          <span className={`${photo} flex-1`} />
        </div>
      );
    case "shop-by-pet":
      return (
        <div className={`${frame} flex-col`}>
          <span className="flex flex-col items-center gap-1.5 p-3">
            <span className={`${line} h-1.25 w-1/2`} />
            <span className={`${line} w-1/3 opacity-50`} />
          </span>
          <span className="grid flex-1 grid-cols-2 gap-0.5">
            <span className={photo} />
            <span className={`${photo} opacity-80`} />
          </span>
        </div>
      );
    case "two-doors":
      return (
        <div className={`${frame} relative`}>
          <span className="grid flex-1 grid-cols-2">
            {[1, 0.8].map((opacity) => (
              <span key={opacity} className={`${photo} flex items-end p-1.5`} style={{ opacity }}>
                <span className="block h-2.5 w-3/5 rounded-[1px] bg-white" />
              </span>
            ))}
          </span>
          <span className="absolute inset-x-0 top-0 flex flex-col items-center gap-1 p-2.5">
            <span className="block h-1.25 w-2/5 rounded-full bg-white" />
            <span className="block h-0.75 w-1/4 rounded-full bg-white/70" />
          </span>
        </div>
      );
  }
}

const sampleBox = "bg-surface-secondary text-on-surface flex rounded-[2px] p-4";

export default function Settings({ loaderData }: Route.ComponentProps) {
  const { current, storeDefaults, previewing } = useDesignState();
  const submit = useSubmitDesign();
  const hydrated = useHydrated();
  const location = useLocation();
  const root = useRouteLoaderData("root") as { designEntryId?: string | null } | undefined;
  const adminUrl =
    loaderData.storeHandle && root?.designEntryId
      ? `https://admin.shopify.com/store/${loaderData.storeHandle}/content/metaobjects/entries/pawven_design/${root.designEntryId}`
      : null;
  const fields = Object.keys(DESIGN_OPTIONS) as DesignField[];
  const differs = fields.some((field) => current[field] !== storeDefaults[field]);

  return (
    <main id="main-content" tabIndex={-1} className="flex-1" data-design-settings>
      <div className="max-w-page px-margin mx-auto w-full pt-10 pb-20 md:pt-16 md:pb-28">
        <header className="flex max-w-[62ch] flex-col gap-4">
          <p className="text-on-surface-secondary text-sm font-medium tracking-[0.08em] uppercase">
            Store design
          </p>
          <h1 className="font-heading text-on-surface text-[clamp(2.25rem,0.99rem_+_3.3vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.03em]">
            Design settings
          </h1>
          <p className="text-on-surface/80 text-[1.0625rem] leading-relaxed">
            Try colour schemes, logo styles, fonts and homepage heroes. Each change shows across the
            whole site straight away, but only in this browser, so customers keep seeing the store
            defaults.
          </p>
        </header>

        <form
          method="post"
          action="/settings"
          className="mt-10 flex flex-col gap-12 md:mt-12 md:gap-16"
          onSubmit={(event) => {
            event.preventDefault();
            const submitter = (event.nativeEvent as SubmitEvent)
              .submitter as HTMLButtonElement | null;
            submit(event.currentTarget, submitter?.value === "reset" ? "reset" : undefined);
          }}
        >
          <input type="hidden" name="redirectTo" value={location.pathname} />

          <div className="bg-surface-secondary sticky top-[4.5rem] z-10 -mx-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[2px] px-3 py-3 md:top-[5rem]">
            <p
              role="status"
              className="text-on-surface flex items-center gap-2.5 text-sm font-medium"
            >
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${previewing ? "bg-sale" : "bg-on-surface/40"}`}
              />
              {previewing
                ? "Previewing your choices in this browser only"
                : "Showing the store defaults"}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link to="/" className="pw-link-arrow text-on-surface">
                View homepage
              </Link>
              {previewing ? (
                <button
                  type="submit"
                  name="intent"
                  value="reset"
                  className="text-on-surface border-border-control hover:bg-surface inline-flex h-11 cursor-pointer items-center rounded-[2px] border px-4 text-sm font-medium"
                >
                  Reset to store defaults
                </button>
              ) : null}
              {hydrated ? null : (
                <button
                  type="submit"
                  className="button-primary rounded-button inline-flex h-11 items-center px-4 text-sm font-semibold"
                >
                  Apply
                </button>
              )}
            </div>
          </div>

          <OptionGroup
            title="Colour scheme"
            intro="Every scheme keeps text, buttons and focus outlines at WCAG AA contrast or better."
          >
            {SCHEME_TONES.map((tone) => (
              <OptionList
                key={tone.id}
                label={tone.label}
                columns="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
              >
                {COLOUR_SCHEMES.filter((scheme) => scheme.tone === tone.id).map((scheme) => (
                  <OptionCard
                    key={scheme.id}
                    field="scheme"
                    value={scheme.id}
                    label={scheme.label}
                    description={scheme.description}
                    checked={current.scheme === scheme.id}
                    preview={<SchemePreview swatches={scheme.swatches} />}
                  />
                ))}
              </OptionList>
            ))}
          </OptionGroup>

          <OptionGroup
            title="Logo"
            intro="The Skye & Yogi wordmark in capitals, set in each typeface. It updates in the header, menu and footer."
          >
            {FONT_GROUPS.map((group) => (
              <OptionList
                key={group.id}
                label={group.label}
                columns="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
              >
                {LOGO_FONTS.filter((font) => font.group === group.id).map((font) => (
                  <OptionCard
                    key={font.id}
                    field="logoFont"
                    value={font.id}
                    label={font.label}
                    checked={current.logoFont === font.id}
                    preview={
                      <span className={`${sampleBox} h-20 items-center justify-center`}>
                        <Wordmark font={font.id} decorative className="h-3.5 w-auto max-w-full" />
                      </span>
                    }
                  />
                ))}
              </OptionList>
            ))}
          </OptionGroup>

          <OptionGroup
            title="Headings font"
            intro="Used for page titles, section headings and product names."
          >
            {FONT_GROUPS.map((group) => (
              <OptionList
                key={group.id}
                label={group.label}
                columns="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                deferred
              >
                {HEADING_FONTS.filter((font) => font.group === group.id).map((font) => (
                  <OptionCard
                    key={font.id}
                    field="headingFont"
                    value={font.id}
                    label={font.label}
                    checked={current.headingFont === font.id}
                    preview={
                      <span
                        className={`${sampleBox} min-h-28 items-end text-[1.625rem] leading-[1.05] font-semibold tracking-[-0.025em]`}
                        style={{ fontFamily: font.family }}
                      >
                        A better everyday for pets.
                      </span>
                    }
                  />
                ))}
              </OptionList>
            ))}
          </OptionGroup>

          <OptionGroup
            title="Body text font"
            intro="Used for paragraphs, navigation, buttons, prices and forms."
          >
            {FONT_GROUPS.map((group) => (
              <OptionList
                key={group.id}
                label={group.label}
                columns="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                deferred
              >
                {BODY_FONTS.filter((font) => font.group === group.id).map((font) => (
                  <OptionCard
                    key={font.id}
                    field="bodyFont"
                    value={font.id}
                    label={font.label}
                    checked={current.bodyFont === font.id}
                    preview={
                      <span
                        className={`${sampleBox} min-h-28 flex-col gap-2`}
                        style={{ fontFamily: font.family }}
                      >
                        <span className="text-[0.9375rem] leading-relaxed">
                          Thoughtfully chosen essentials for dogs, cats and the homes they share.
                        </span>
                        <span className="text-sm font-semibold">£24.00</span>
                      </span>
                    }
                  />
                ))}
              </OptionList>
            ))}
          </OptionGroup>

          <OptionGroup
            title="Homepage hero"
            intro="The first section of the homepage. Every style uses the hero photo except Shop by pet, which uses the dog and cat panels."
            action={
              <Link to="/" className="pw-link-arrow text-on-surface">
                See it on the homepage
              </Link>
            }
          >
            <OptionList columns="grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
              {HERO_STYLES.map((style) => (
                <OptionCard
                  key={style.id}
                  field="hero"
                  value={style.id}
                  label={style.label}
                  description={style.description}
                  checked={current.hero === style.id}
                  preview={<HeroPreview style={style.id} />}
                />
              ))}
            </OptionList>
          </OptionGroup>
        </form>

        <section
          aria-labelledby="store-defaults-heading"
          className="border-border mt-16 border-t pt-10 md:mt-20"
        >
          <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div className="flex flex-col items-start gap-4">
              <h2
                id="store-defaults-heading"
                className="font-heading text-on-surface text-[clamp(1.375rem,0.45rem_+_1.5vw,1.75rem)] leading-tight font-semibold tracking-[-0.02em]"
              >
                Make it the store default
              </h2>
              <p className="text-on-surface/80 max-w-[52ch] leading-relaxed">
                Customers always see the store defaults. To give everyone your current choices, open
                “PAWVEN design settings” in Shopify admin, pick the same names from each list and
                save. Then reset this preview.
              </p>
              {adminUrl ? (
                <a
                  href={adminUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="button-primary rounded-button inline-flex h-11 items-center gap-2 px-5 text-sm font-semibold no-underline"
                >
                  Open in Shopify admin
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <p className="text-on-surface-secondary text-sm">
                  In Shopify admin: Content › Metaobjects › PAWVEN design settings.
                </p>
              )}
            </div>
            <table className="w-full border-collapse text-left text-[0.9375rem]">
              <caption className="sr-only">Your preview compared with the store defaults</caption>
              <thead>
                <tr className="border-border text-on-surface-secondary border-b text-sm">
                  <th scope="col" className="py-3 pe-4 font-medium">
                    Setting
                  </th>
                  <th scope="col" className="py-3 pe-4 font-medium">
                    {previewing ? "Your preview" : "Current"}
                  </th>
                  <th scope="col" className="py-3 font-medium">
                    Store default
                  </th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["scheme", "Colour scheme"],
                    ["logoFont", "Logo font"],
                    ["headingFont", "Heading font"],
                    ["bodyFont", "Body text font"],
                    ["hero", "Homepage hero style"],
                  ] as const
                ).map(([field, name]) => {
                  const changed = current[field] !== storeDefaults[field];
                  return (
                    <tr key={field} className="border-border border-b">
                      <th scope="row" className="text-on-surface py-3 pe-4 font-medium">
                        {name}
                      </th>
                      <td className="text-on-surface py-3 pe-4">
                        {optionLabel(field, current[field])}
                        {changed ? (
                          <span className="text-on-surface-secondary ms-2 text-xs font-medium tracking-wide uppercase">
                            Changed
                          </span>
                        ) : null}
                      </td>
                      <td className="text-on-surface-secondary py-3">
                        {optionLabel(field, storeDefaults[field])}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {previewing && !differs ? (
            <p className="text-on-surface-secondary mt-6 text-sm">
              Your preview matches the store defaults, so you can reset it.
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
