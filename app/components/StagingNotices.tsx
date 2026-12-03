// What the staging deployment (APP_ENV=staging) shows instead of the live shop's UI: a banner
// on every page and a note where checkout buttons would be. Nothing here comes from Shopify
// admin; the logic and the message live in lib/staging.ts.
import { CHECKOUT_OFF_MESSAGE, useIsStaging } from "~/lib/staging";

/**
 * "Staging: not the live shop" at the top of every staging page, so testers and screenshots
 * can't mistake it for production. A named region, not a live region: screen readers reach it
 * right after the skip link and in the landmarks list, without it interrupting on every page.
 * It can't be dismissed. Renders nothing elsewhere.
 */
export function StagingBanner() {
  const staging = useIsStaging();
  if (!staging) return null;

  return (
    <div role="region" aria-label="Staging notice" className="bg-staging text-on-staging">
      <p className="px-margin py-1.5 text-center text-sm">
        <strong className="font-semibold">Staging:</strong> not the live shop
      </p>
      <div aria-hidden="true" className="staging-stripes h-1" />
    </div>
  );
}

/**
 * Takes the place of the checkout and Shop Pay buttons on staging. Plain text, not a disabled
 * button, so nothing in the tab order is left without a purpose.
 */
export function CheckoutTurnedOff({ className = "" }: { className?: string }) {
  return (
    <p className={`bg-surface-secondary text-on-surface rounded p-3 text-sm ${className}`}>
      {CHECKOUT_OFF_MESSAGE}
    </p>
  );
}
