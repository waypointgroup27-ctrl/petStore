// Small inline icons for the storefront UI. Decorative: always hidden from assistive tech,
// so the surrounding control must carry the accessible name.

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
