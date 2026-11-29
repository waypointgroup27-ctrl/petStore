import { useFetcher, useRouteLoaderData } from "react-router";

/**
 * Design settings: colour scheme, logo font, heading and body fonts and the homepage
 * hero style.
 *
 * Store-wide defaults live in Shopify admin (Content › Metaobjects › "PAWVEN design
 * settings", entry `default`). The /settings page previews other choices in one
 * browser through a cookie, so customers never see an experiment. Every value is
 * matched against the option lists below before use, so a tampered cookie or a typo
 * in admin falls back to a known option instead of reaching the markup.
 */

export const DESIGN_COOKIE = "pawven_design";
export const DESIGN_FETCHER_KEY = "design-settings";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const COLOUR_SCHEMES = [
  {
    id: "warm-natural",
    label: "Warm Natural",
    description: "Cream, oat and forest charcoal",
    swatches: { surface: "#f5f1e9", band: "#d9c9b5", ink: "#353b32", button: "#353b32", buttonText: "#ffffff" },
  },
  {
    id: "sage",
    label: "Sage",
    description: "Soft sage with deep forest green",
    swatches: { surface: "#eef0e8", band: "#cdd5c3", ink: "#283326", button: "#3c5236", buttonText: "#ffffff" },
  },
  {
    id: "stone",
    label: "Stone",
    description: "Cool stone grey with slate",
    swatches: { surface: "#f3f3f0", band: "#d6d9d4", ink: "#262e33", button: "#2b3439", buttonText: "#ffffff" },
  },
  {
    id: "clay",
    label: "Clay",
    description: "Warm sand with terracotta",
    swatches: { surface: "#f7efe6", band: "#e6cdb6", ink: "#3b2a21", button: "#9a4a2e", buttonText: "#ffffff" },
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Dark charcoal with cream",
    swatches: { surface: "#1e221c", band: "#2f352b", ink: "#f2ede3", button: "#f2ede3", buttonText: "#1e221c" },
  },
] as const;

export const LOGO_FONTS = [
  { id: "manrope", label: "Manrope" },
  { id: "epilogue", label: "Epilogue" },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans" },
  { id: "outfit", label: "Outfit" },
  { id: "dm-sans", label: "DM Sans" },
  { id: "syne", label: "Syne" },
  { id: "space-grotesk", label: "Space Grotesk" },
  { id: "unbounded", label: "Unbounded" },
  { id: "josefin-sans", label: "Josefin Sans" },
  { id: "fraunces", label: "Fraunces" },
] as const;

const SANS_FALLBACK = "ui-sans-serif, system-ui, sans-serif";

export const HEADING_FONTS = [
  { id: "epilogue", label: "Epilogue", family: `"Epilogue Variable", ${SANS_FALLBACK}` },
  { id: "manrope", label: "Manrope", family: `"Manrope Variable", ${SANS_FALLBACK}` },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans", family: `"Plus Jakarta Sans Variable", ${SANS_FALLBACK}` },
  { id: "outfit", label: "Outfit", family: `"Outfit Variable", ${SANS_FALLBACK}` },
  { id: "space-grotesk", label: "Space Grotesk", family: `"Space Grotesk Variable", ${SANS_FALLBACK}` },
  { id: "fraunces", label: "Fraunces", family: `"Fraunces Variable", ui-serif, Georgia, serif` },
  { id: "dm-sans", label: "DM Sans", family: `"DM Sans Variable", ${SANS_FALLBACK}` },
] as const;

export const BODY_FONTS = [
  { id: "dm-sans", label: "DM Sans", family: `"DM Sans Variable", ${SANS_FALLBACK}` },
  { id: "inter", label: "Inter", family: `"Inter Variable", ${SANS_FALLBACK}` },
  { id: "manrope", label: "Manrope", family: `"Manrope Variable", ${SANS_FALLBACK}` },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans", family: `"Plus Jakarta Sans Variable", ${SANS_FALLBACK}` },
  { id: "figtree", label: "Figtree", family: `"Figtree Variable", ${SANS_FALLBACK}` },
  { id: "outfit", label: "Outfit", family: `"Outfit Variable", ${SANS_FALLBACK}` },
] as const;

export const HERO_STYLES = [
  { id: "split", label: "Split", description: "Text on one side, the photo filling the other half." },
  { id: "arch", label: "Arch", description: "Text beside the photo, framed in an arch." },
  { id: "full-bleed", label: "Full-bleed", description: "The photo fills the screen with the headline over it." },
  { id: "editorial", label: "Editorial", description: "A large headline with a wide photo below." },
  { id: "shop-by-pet", label: "Shop by pet", description: "Dogs and cats side by side, from the two hero panels." },
] as const;

type OptionId<T extends readonly { id: string }[]> = T[number]["id"];

export type ColourSchemeId = OptionId<typeof COLOUR_SCHEMES>;
export type LogoFontId = OptionId<typeof LOGO_FONTS>;
export type HeadingFontId = OptionId<typeof HEADING_FONTS>;
export type BodyFontId = OptionId<typeof BODY_FONTS>;
export type HeroStyleId = OptionId<typeof HERO_STYLES>;

export type DesignSettings = {
  scheme: ColourSchemeId;
  logoFont: LogoFontId;
  headingFont: HeadingFontId;
  bodyFont: BodyFontId;
  hero: HeroStyleId;
};

export type DesignField = keyof DesignSettings;

/** Option lists by field, in the order the settings page shows them. */
export const DESIGN_OPTIONS = {
  scheme: COLOUR_SCHEMES,
  logoFont: LOGO_FONTS,
  headingFont: HEADING_FONTS,
  bodyFont: BODY_FONTS,
  hero: HERO_STYLES,
} as const satisfies Record<DesignField, readonly { id: string; label: string }[]>;

const DESIGN_FIELDS = Object.keys(DESIGN_OPTIONS) as DesignField[];

/** Used when the admin entry is missing or a field is blank. */
export const FALLBACK_DESIGN: DesignSettings = {
  scheme: "warm-natural",
  logoFont: "manrope",
  headingFont: "epilogue",
  bodyFont: "dm-sans",
  hero: "split",
};

/** What the root loader exposes to every route. */
export type DesignState = {
  /** The settings this request renders with: the preview cookie if set, else the store defaults. */
  current: DesignSettings;
  storeDefaults: DesignSettings;
  /** True when this browser has its own preview cookie. */
  previewing: boolean;
};

function slug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Accepts an option id or its admin label ("Plus Jakarta Sans" → plus-jakarta-sans). */
function matchOption<F extends DesignField>(field: F, raw: unknown): DesignSettings[F] | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 64) return null;
  const wanted = slug(raw);
  const option = (DESIGN_OPTIONS[field] as readonly { id: string }[]).find(({ id }) => id === wanted);
  return option ? (option.id as DesignSettings[F]) : null;
}

/** Reads any subset of fields from a record of raw values, keeping `base` for the rest. */
export function mergeDesign(base: DesignSettings, read: (field: DesignField) => unknown): DesignSettings {
  const next = { ...base };
  for (const field of DESIGN_FIELDS) {
    const value = matchOption(field, read(field));
    if (value) (next as Record<DesignField, string>)[field] = value;
  }
  return next;
}

export function designFromForm(form: FormData, base: DesignSettings): DesignSettings {
  return mergeDesign(base, (field) => form.get(field));
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function designFromCookie(header: string | null, base: DesignSettings): DesignSettings | null {
  const raw = readCookie(header, DESIGN_COOKIE);
  if (!raw) return null;
  try {
    const params = new URLSearchParams(decodeURIComponent(raw));
    return mergeDesign(base, (field) => params.get(field));
  } catch {
    return null;
  }
}

export function serializeDesignCookie(settings: DesignSettings, secure: boolean) {
  const value = encodeURIComponent(new URLSearchParams(settings).toString());
  return `${DESIGN_COOKIE}=${value}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearDesignCookie(secure: boolean) {
  return `${DESIGN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function resolveDesign(storeDefaults: DesignSettings, cookieHeader: string | null): DesignState {
  const preview = designFromCookie(cookieHeader, storeDefaults);
  return { current: preview ?? storeDefaults, storeDefaults, previewing: preview !== null };
}

export function optionLabel<F extends DesignField>(field: F, id: DesignSettings[F]): string {
  return (DESIGN_OPTIONS[field] as readonly { id: string; label: string }[]).find((option) => option.id === id)?.label ?? id;
}

/**
 * The design state for this render. While a settings change is being saved it
 * returns the submitted values straight away, so every part of the page (logo,
 * fonts, colours, hero) updates before the server round trip finishes.
 */
export function useDesignState(): DesignState {
  const root = useRouteLoaderData("root") as { design?: DesignState } | undefined;
  const fetcher = useFetcher({ key: DESIGN_FETCHER_KEY });
  const state = root?.design ?? { current: FALLBACK_DESIGN, storeDefaults: FALLBACK_DESIGN, previewing: false };
  const pending = fetcher.formData;

  if (!pending) return state;
  if (pending.get("intent") === "reset") {
    return { ...state, current: state.storeDefaults, previewing: false };
  }
  return { ...state, current: designFromForm(pending, state.current), previewing: true };
}

export function useDesign(): DesignSettings {
  return useDesignState().current;
}

/**
 * Saves design choices from a form without leaving the page. The `live` flag tells
 * the /settings action to answer with data instead of the no-JavaScript redirect.
 */
export function useSubmitDesign() {
  const fetcher = useFetcher({ key: DESIGN_FETCHER_KEY });
  return (form: HTMLFormElement, intent?: "reset") => {
    const formData = new FormData(form);
    formData.set("live", "1");
    if (intent) formData.set("intent", intent);
    void fetcher.submit(formData, { method: "post", action: "/settings" });
  };
}
