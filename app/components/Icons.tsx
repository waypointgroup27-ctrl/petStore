// Small inline icons for the storefront UI. Decorative: always hidden from assistive tech,
// so the surrounding control must carry the accessible name.
import type { ReactNode } from "react";

type IconProps = { className?: string };

export function ArrowIcon({ className = "pw-arrow" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path d="M3.5 10h12M11 5.5l4.5 4.5-4.5 4.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function CheckIcon({ className = "size-4 shrink-0" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function PlusIcon({ className = "size-3 shrink-0" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 0v12M0 6h12" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

/** The other half of a quantity stepper: the same line as `PlusIcon`. */
export function MinusIcon({ className = "size-3 shrink-0" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false">
      <path d="M0 6h12" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

/**
 * The header, menu, filter and close icons: one family, drawn on the same 24px grid with the
 * same line, so they match in size and weight side by side. Inline, not `<img>` files:
 * an image can't see the page's stroke width or its forced colours.
 */
function LineIcon({ className, children }: { className: string; children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="var(--icon-stroke-width)"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function MenuIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M3 8.25h18M3 15.75h18" />
    </LineIcon>
  );
}

export function SearchIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </LineIcon>
  );
}

export function UserIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </LineIcon>
  );
}

export function BagIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M5.5 8.5h13L19.5 20h-15l1-11.5Z" />
      <path d="M9 11V7a3 3 0 0 1 6 0v4" />
    </LineIcon>
  );
}

export function FilterIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M4 7h16M7 12h10M10 17h4" />
    </LineIcon>
  );
}

export function CloseIcon({ className = "size-icon-glyph" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </LineIcon>
  );
}

/** Marks a control that opens something below it: the desktop menu and the filter sections. */
export function ChevronDownIcon({ className = "size-4 shrink-0" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="m6 9 6 6 6-6" />
    </LineIcon>
  );
}

/** Removes a cart line. */
export function TrashIcon({ className = "size-5 shrink-0" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M19 6 18 20a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
    </LineIcon>
  );
}

/** The trust bar's "Thoughtfully selected" (components/TrustBar.tsx). */
export function HeartIcon({ className = "size-icon-glyph shrink-0" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M12 20S4 15.2 4 9.4A4.4 4.4 0 0 1 12 6.8a4.4 4.4 0 0 1 8 2.6C20 15.2 12 20 12 20Z" />
    </LineIcon>
  );
}

/** The trust bar's "For dogs, cats and their homes". */
export function PawIcon({ className = "size-icon-glyph shrink-0" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M12 12c-2.6 0-5 2.6-5 5 0 1.7 1.2 2.5 2.5 2.5 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.3 0 2.5-.8 2.5-2.5 0-2.4-2.4-5-5-5Z" />
      <ellipse cx="5" cy="11" rx="1.5" ry="2" />
      <ellipse cx="9.25" cy="6.5" rx="1.5" ry="2.25" />
      <ellipse cx="14.75" cy="6.5" rx="1.5" ry="2.25" />
      <ellipse cx="19" cy="11" rx="1.5" ry="2" />
    </LineIcon>
  );
}

/** The trust bar's "Secure checkout". */
export function LockIcon({ className = "size-icon-glyph shrink-0" }: IconProps) {
  return (
    <LineIcon className={className}>
      <path d="M5.5 10.5h13V20h-13zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
    </LineIcon>
  );
}

export function ChevronIcon({
  direction,
  className = "size-4",
}: IconProps & { direction: "left" | "right" }) {
  return (
    <svg className={className} viewBox="0 0 8 12" fill="none" aria-hidden="true" focusable="false">
      <path
        d={direction === "left" ? "M6.5 11l-5-5 5-5" : "M1.5 1l5 5-5 5"}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="var(--icon-stroke-width)"
      />
    </svg>
  );
}

export function BagPlusIcon({ className = "size-[1.125rem]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M4 7h12l-1 10H5L4 7Zm3 0V5.5a3 3 0 0 1 6 0V7M10 10v4M8 12h4"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  );
}
