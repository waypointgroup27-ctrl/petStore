// Class names for the shared button styles, so every page's buttons match. Colours come
// from the active colour scheme (app/app.css); the button text is set in Shopify admin
// or in the component that uses it.

/** Primary: the filled main action. Secondary: outlined, for the second choice. */
export type ButtonVariant = "primary" | "secondary";

const BASE =
  "rounded-button inline-flex min-h-12 items-center justify-center gap-2 px-6 text-[0.9375rem] font-semibold no-underline motion-safe:transition-[color,background-color]";

/** The classes for a button-styled link or button, 48px tall. */
export function buttonClass(variant: ButtonVariant = "primary", extra = ""): string {
  const look =
    variant === "primary"
      ? "button-primary"
      : "border-on-surface text-on-surface hover:bg-surface-secondary border";
  return `${BASE} ${look}${extra ? ` ${extra}` : ""}`;
}
