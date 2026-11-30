import { WORDMARK_OUTLINES } from "~/components/wordmarks.generated";

import type { DesignState, LogoFontId, WordmarkOutline, WordmarkOutlines } from "./design";

/** Fails to compile if a logo font option has no generated outline. */
const ALL_OUTLINES: Record<LogoFontId, WordmarkOutline> = WORDMARK_OUTLINES;

/**
 * The outlines a page needs: the logo it shows now and the store default, which the
 * "reset" link on the preview notice switches to straight away. Every page gets only
 * these few paths; the settings page sends the full set itself.
 */
export function wordmarksFor(design: DesignState): WordmarkOutlines {
  const ids = new Set([design.current.logoFont, design.storeDefaults.logoFont]);
  return Object.fromEntries([...ids].map((id) => [id, ALL_OUTLINES[id]]));
}
