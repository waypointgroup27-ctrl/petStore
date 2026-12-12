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
    tone: "light",
    swatches: {
      surface: "#f5f1e9",
      band: "#d9c9b5",
      ink: "#353b32",
      button: "#353b32",
      buttonText: "#ffffff",
    },
  },
  {
    id: "sage",
    label: "Sage",
    description: "Soft sage with deep forest green",
    tone: "light",
    swatches: {
      surface: "#eef0e8",
      band: "#cdd5c3",
      ink: "#283326",
      button: "#3c5236",
      buttonText: "#ffffff",
    },
  },
  {
    id: "stone",
    label: "Stone",
    description: "Cool stone grey with slate",
    tone: "light",
    swatches: {
      surface: "#f3f3f0",
      band: "#d6d9d4",
      ink: "#262e33",
      button: "#2b3439",
      buttonText: "#ffffff",
    },
  },
  {
    id: "clay",
    label: "Clay",
    description: "Warm sand with terracotta",
    tone: "light",
    swatches: {
      surface: "#f7efe6",
      band: "#e6cdb6",
      ink: "#3b2a21",
      button: "#9a4a2e",
      buttonText: "#ffffff",
    },
  },
  {
    id: "coastal",
    label: "Coastal",
    description: "Sea-salt blue with deep navy",
    tone: "light",
    swatches: {
      surface: "#eef3f5",
      band: "#c9d7df",
      ink: "#1b2a36",
      button: "#23415a",
      buttonText: "#ffffff",
    },
  },
  {
    id: "blush",
    label: "Blush",
    description: "Soft blush with plum",
    tone: "light",
    swatches: {
      surface: "#f9f1ee",
      band: "#e8d0c8",
      ink: "#3a2129",
      button: "#7a3348",
      buttonText: "#ffffff",
    },
  },
  {
    id: "olive",
    label: "Olive",
    description: "Olive grove with deep moss",
    tone: "light",
    swatches: {
      surface: "#f3f2e7",
      band: "#d7d3b2",
      ink: "#2c3119",
      button: "#4a5427",
      buttonText: "#ffffff",
    },
  },
  {
    id: "lavender",
    label: "Lavender",
    description: "Pale lilac with aubergine",
    tone: "light",
    swatches: {
      surface: "#f4f2f7",
      band: "#d7d0e3",
      ink: "#2d2340",
      button: "#4b3a6b",
      buttonText: "#ffffff",
    },
  },
  {
    id: "honey",
    label: "Honey",
    description: "Butter yellow with toasted brown",
    tone: "light",
    swatches: {
      surface: "#faf5e4",
      band: "#ebd9a3",
      ink: "#35291b",
      button: "#6f4e12",
      buttonText: "#ffffff",
    },
  },
  {
    id: "mono",
    label: "Mono",
    description: "Crisp white with black",
    tone: "light",
    swatches: {
      surface: "#ffffff",
      band: "#e3e3e3",
      ink: "#111111",
      button: "#111111",
      buttonText: "#ffffff",
    },
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Dark charcoal with cream",
    tone: "dark",
    swatches: {
      surface: "#1e221c",
      band: "#2f352b",
      ink: "#f2ede3",
      button: "#f2ede3",
      buttonText: "#1e221c",
    },
  },
  {
    id: "navy",
    label: "Navy",
    description: "Deep navy with sand",
    tone: "dark",
    swatches: {
      surface: "#15202b",
      band: "#243340",
      ink: "#efe7da",
      button: "#efe7da",
      buttonText: "#15202b",
    },
  },
  {
    id: "espresso",
    label: "Espresso",
    description: "Dark roast with caramel",
    tone: "dark",
    swatches: {
      surface: "#221a15",
      band: "#372c24",
      ink: "#f1e6d8",
      button: "#e7c79c",
      buttonText: "#221a15",
    },
  },
  {
    id: "forest",
    label: "Forest",
    description: "Deep pine with soft mint",
    tone: "dark",
    swatches: {
      surface: "#13221b",
      band: "#22362b",
      ink: "#e9efe4",
      button: "#cfe2c3",
      buttonText: "#13221b",
    },
  },
  {
    id: "noir",
    label: "Noir",
    description: "Near-black with white",
    tone: "dark",
    swatches: {
      surface: "#121212",
      band: "#262626",
      ink: "#f5f5f5",
      button: "#f5f5f5",
      buttonText: "#121212",
    },
  },
] as const;

/** How the settings page groups the schemes. Dark schemes also flip icons and form controls. */
export const SCHEME_TONES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

/** How the settings page groups each font list. */
export const FONT_GROUPS = [
  { id: "sans", label: "Sans-serif" },
  { id: "serif", label: "Serif" },
  { id: "rounded", label: "Rounded and expressive" },
] as const;

/** Logo fonts are pre-outlined to SVG (wordmarks.generated.ts), so they need no web font. */
export const LOGO_FONTS = [
  { id: "manrope", label: "Manrope", group: "sans" },
  { id: "epilogue", label: "Epilogue", group: "sans" },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans", group: "sans" },
  { id: "outfit", label: "Outfit", group: "sans" },
  { id: "dm-sans", label: "DM Sans", group: "sans" },
  { id: "space-grotesk", label: "Space Grotesk", group: "sans" },
  { id: "josefin-sans", label: "Josefin Sans", group: "sans" },
  { id: "montserrat", label: "Montserrat", group: "sans" },
  { id: "poppins", label: "Poppins", group: "sans" },
  { id: "raleway", label: "Raleway", group: "sans" },
  { id: "sora", label: "Sora", group: "sans" },
  { id: "bricolage-grotesque", label: "Bricolage Grotesque", group: "sans" },
  { id: "lexend", label: "Lexend", group: "sans" },
  { id: "urbanist", label: "Urbanist", group: "sans" },
  { id: "red-hat-display", label: "Red Hat Display", group: "sans" },
  { id: "tenor-sans", label: "Tenor Sans", group: "sans" },
  { id: "fraunces", label: "Fraunces", group: "serif" },
  { id: "playfair-display", label: "Playfair Display", group: "serif" },
  { id: "cormorant-garamond", label: "Cormorant Garamond", group: "serif" },
  { id: "dm-serif-display", label: "DM Serif Display", group: "serif" },
  { id: "bodoni-moda", label: "Bodoni Moda", group: "serif" },
  { id: "cinzel", label: "Cinzel", group: "serif" },
  { id: "syne", label: "Syne", group: "rounded" },
  { id: "unbounded", label: "Unbounded", group: "rounded" },
  { id: "nunito", label: "Nunito", group: "rounded" },
  { id: "fredoka", label: "Fredoka", group: "rounded" },
  { id: "comfortaa", label: "Comfortaa", group: "rounded" },
  { id: "bebas-neue", label: "Bebas Neue", group: "rounded" },
] as const;

const SANS_FALLBACK = "ui-sans-serif, system-ui, sans-serif";
const SERIF_FALLBACK = "ui-serif, Georgia, serif";

/** Each family is self-hosted through its @fontsource-variable package (imported in app.css). */
export const HEADING_FONTS = [
  {
    id: "epilogue",
    label: "Epilogue",
    group: "sans",
    family: `"Epilogue Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "manrope",
    label: "Manrope",
    group: "sans",
    family: `"Manrope Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "plus-jakarta-sans",
    label: "Plus Jakarta Sans",
    group: "sans",
    family: `"Plus Jakarta Sans Variable", ${SANS_FALLBACK}`,
  },
  { id: "outfit", label: "Outfit", group: "sans", family: `"Outfit Variable", ${SANS_FALLBACK}` },
  {
    id: "space-grotesk",
    label: "Space Grotesk",
    group: "sans",
    family: `"Space Grotesk Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "dm-sans",
    label: "DM Sans",
    group: "sans",
    family: `"DM Sans Variable", ${SANS_FALLBACK}`,
  },
  { id: "sora", label: "Sora", group: "sans", family: `"Sora Variable", ${SANS_FALLBACK}` },
  {
    id: "bricolage-grotesque",
    label: "Bricolage Grotesque",
    group: "sans",
    family: `"Bricolage Grotesque Variable", ${SANS_FALLBACK}`,
  },
  { id: "lexend", label: "Lexend", group: "sans", family: `"Lexend Variable", ${SANS_FALLBACK}` },
  {
    id: "urbanist",
    label: "Urbanist",
    group: "sans",
    family: `"Urbanist Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "montserrat",
    label: "Montserrat",
    group: "sans",
    family: `"Montserrat Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "raleway",
    label: "Raleway",
    group: "sans",
    family: `"Raleway Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "red-hat-display",
    label: "Red Hat Display",
    group: "sans",
    family: `"Red Hat Display Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "josefin-sans",
    label: "Josefin Sans",
    group: "sans",
    family: `"Josefin Sans Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "fraunces",
    label: "Fraunces",
    group: "serif",
    family: `"Fraunces Variable", ${SERIF_FALLBACK}`,
  },
  {
    id: "playfair-display",
    label: "Playfair Display",
    group: "serif",
    family: `"Playfair Display Variable", ${SERIF_FALLBACK}`,
  },
  {
    id: "cormorant-garamond",
    label: "Cormorant Garamond",
    group: "serif",
    family: `"Cormorant Garamond Variable", ${SERIF_FALLBACK}`,
  },
  { id: "lora", label: "Lora", group: "serif", family: `"Lora Variable", ${SERIF_FALLBACK}` },
  {
    id: "newsreader",
    label: "Newsreader",
    group: "serif",
    family: `"Newsreader Variable", ${SERIF_FALLBACK}`,
  },
  {
    id: "bodoni-moda",
    label: "Bodoni Moda",
    group: "serif",
    family: `"Bodoni Moda Variable", ${SERIF_FALLBACK}`,
  },
  {
    id: "nunito",
    label: "Nunito",
    group: "rounded",
    family: `"Nunito Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "fredoka",
    label: "Fredoka",
    group: "rounded",
    family: `"Fredoka Variable", ${SANS_FALLBACK}`,
  },
  { id: "syne", label: "Syne", group: "rounded", family: `"Syne Variable", ${SANS_FALLBACK}` },
  {
    id: "unbounded",
    label: "Unbounded",
    group: "rounded",
    family: `"Unbounded Variable", ${SANS_FALLBACK}`,
  },
] as const;

export const BODY_FONTS = [
  {
    id: "dm-sans",
    label: "DM Sans",
    group: "sans",
    family: `"DM Sans Variable", ${SANS_FALLBACK}`,
  },
  { id: "inter", label: "Inter", group: "sans", family: `"Inter Variable", ${SANS_FALLBACK}` },
  {
    id: "manrope",
    label: "Manrope",
    group: "sans",
    family: `"Manrope Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "plus-jakarta-sans",
    label: "Plus Jakarta Sans",
    group: "sans",
    family: `"Plus Jakarta Sans Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "figtree",
    label: "Figtree",
    group: "sans",
    family: `"Figtree Variable", ${SANS_FALLBACK}`,
  },
  { id: "outfit", label: "Outfit", group: "sans", family: `"Outfit Variable", ${SANS_FALLBACK}` },
  {
    id: "nunito-sans",
    label: "Nunito Sans",
    group: "sans",
    family: `"Nunito Sans Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "work-sans",
    label: "Work Sans",
    group: "sans",
    family: `"Work Sans Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "source-sans-3",
    label: "Source Sans 3",
    group: "sans",
    family: `"Source Sans 3 Variable", ${SANS_FALLBACK}`,
  },
  { id: "rubik", label: "Rubik", group: "sans", family: `"Rubik Variable", ${SANS_FALLBACK}` },
  { id: "karla", label: "Karla", group: "sans", family: `"Karla Variable", ${SANS_FALLBACK}` },
  { id: "lexend", label: "Lexend", group: "sans", family: `"Lexend Variable", ${SANS_FALLBACK}` },
  {
    id: "albert-sans",
    label: "Albert Sans",
    group: "sans",
    family: `"Albert Sans Variable", ${SANS_FALLBACK}`,
  },
  {
    id: "public-sans",
    label: "Public Sans",
    group: "sans",
    family: `"Public Sans Variable", ${SANS_FALLBACK}`,
  },
  { id: "mulish", label: "Mulish", group: "sans", family: `"Mulish Variable", ${SANS_FALLBACK}` },
  { id: "onest", label: "Onest", group: "sans", family: `"Onest Variable", ${SANS_FALLBACK}` },
  {
    id: "atkinson-hyperlegible-next",
    label: "Atkinson Hyperlegible Next",
    group: "sans",
    family: `"Atkinson Hyperlegible Next Variable", ${SANS_FALLBACK}`,
  },
  { id: "lora", label: "Lora", group: "serif", family: `"Lora Variable", ${SERIF_FALLBACK}` },
  {
    id: "literata",
    label: "Literata",
    group: "serif",
    family: `"Literata Variable", ${SERIF_FALLBACK}`,
  },
  {
    id: "nunito",
    label: "Nunito",
    group: "rounded",
    family: `"Nunito Variable", ${SANS_FALLBACK}`,
  },
] as const;

export const HERO_STYLES = [
  {
    id: "split",
    label: "Split",
    description: "Text on one side, the photo filling the other half.",
  },
  { id: "arch", label: "Arch", description: "Text beside the photo, framed in an arch." },
  {
    id: "full-bleed",
    label: "Full-bleed",
    description: "The photo fills the screen with the headline over it.",
  },
  { id: "editorial", label: "Editorial", description: "A large headline with a wide photo below." },
  {
    id: "shop-by-pet",
    label: "Shop by pet",
    description: "Dogs and cats side by side, from the two hero panels.",
  },
  {
    id: "two-doors",
    label: "Two doors",
    description:
      "Dogs and cats as two tall photos, each one link, with the headline across the top.",
  },
] as const;

type OptionId<T extends readonly { id: string }[]> = T[number]["id"];

export type ColourSchemeId = OptionId<typeof COLOUR_SCHEMES>;
export type LogoFontId = OptionId<typeof LOGO_FONTS>;
export type HeadingFontId = OptionId<typeof HEADING_FONTS>;
export type BodyFontId = OptionId<typeof BODY_FONTS>;
export type HeroStyleId = OptionId<typeof HERO_STYLES>;
export type SchemeTone = OptionId<typeof SCHEME_TONES>;
export type FontGroupId = OptionId<typeof FONT_GROUPS>;

/** A logo option's "SKYE & YOGI" outline (see wordmarks.generated.ts). */
export type WordmarkOutline = { viewBox: string; d: string };
export type WordmarkOutlines = Partial<Record<LogoFontId, WordmarkOutline>>;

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
  scheme: "clay",
  logoFont: "plus-jakarta-sans",
  headingFont: "dm-sans",
  bodyFont: "figtree",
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
  const option = (DESIGN_OPTIONS[field] as readonly { id: string }[]).find(
    ({ id }) => id === wanted,
  );
  return option ? (option.id as DesignSettings[F]) : null;
}

/** Reads any subset of fields from a record of raw values, keeping `base` for the rest. */
export function mergeDesign(
  base: DesignSettings,
  read: (field: DesignField) => unknown,
): DesignSettings {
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

export function designFromCookie(
  header: string | null,
  base: DesignSettings,
): DesignSettings | null {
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
  return `${DESIGN_COOKIE}=${value}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax; HttpOnly${secure ? "; Secure" : ""}`;
}

export function clearDesignCookie(secure: boolean) {
  return `${DESIGN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${secure ? "; Secure" : ""}`;
}

export function resolveDesign(
  storeDefaults: DesignSettings,
  cookieHeader: string | null,
): DesignState {
  const preview = designFromCookie(cookieHeader, storeDefaults);
  return { current: preview ?? storeDefaults, storeDefaults, previewing: preview !== null };
}

export function optionLabel<F extends DesignField>(field: F, id: DesignSettings[F]): string {
  return (
    (DESIGN_OPTIONS[field] as readonly { id: string; label: string }[]).find(
      (option) => option.id === id,
    )?.label ?? id
  );
}

export function schemeTone(id: ColourSchemeId): SchemeTone {
  return COLOUR_SCHEMES.find((scheme) => scheme.id === id)?.tone ?? "light";
}

/** CSS font-family stacks for the current choices, set as --font-heading / --font-body on <html>. */
export function fontFamilies(settings: DesignSettings) {
  return {
    heading: (HEADING_FONTS.find((font) => font.id === settings.headingFont) ?? HEADING_FONTS[0])
      .family,
    body: (BODY_FONTS.find((font) => font.id === settings.bodyFont) ?? BODY_FONTS[0]).family,
  };
}

/**
 * The design state for this render. While a settings change is being saved it
 * returns the submitted values straight away, so every part of the page (logo,
 * fonts, colours, hero) updates before the server round trip finishes.
 */
export function useDesignState(): DesignState {
  const root = useRouteLoaderData("root") as { design?: DesignState } | undefined;
  const fetcher = useFetcher({ key: DESIGN_FETCHER_KEY });
  const state = root?.design ?? {
    current: FALLBACK_DESIGN,
    storeDefaults: FALLBACK_DESIGN,
    previewing: false,
  };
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
