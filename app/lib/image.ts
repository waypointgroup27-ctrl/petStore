// Shopify CDN image helpers. The CDN resizes on the fly via the `width` param.
//
// The CDN never makes an image bigger than its upload. When a request needs more, even one pixel
// more, it drops the crop and fits the whole upload inside the requested box: an 800 × 800 upload
// asked for `width=960&height=1200&crop=center` comes back 800 × 800, not 4:5. So a `srcset` that
// lists widths beyond the upload states sizes the files don't have, and a cropped candidate can
// arrive the wrong shape and be scaled up by `object-cover`. Pass the upload's size (`source`),
// from the Storefront API's `Image.width` and `height`, and no request asks for more than it can
// supply. `largestWidth` rounds down for that reason: the crop height it implies never exceeds the
// upload's.

/** The upload's size in pixels. Missing or unusable values mean "unknown": nothing is capped. */
export type SourceSize = { width?: number | null; height?: number | null };

/**
 * The widest image the CDN can return at `aspect` (width / height) without enlarging the upload:
 * its width, or, for a crop taller than the upload allows, its height × `aspect`.
 * `Infinity` when the size isn't known.
 */
export function largestWidth(source?: SourceSize, aspect?: number): number {
  const width = usable(source?.width);
  const height = usable(source?.height);
  return Math.floor(Math.min(width, aspect ? height * aspect : Infinity));
}

function usable(size: number | null | undefined): number {
  return typeof size === "number" && Number.isFinite(size) && size > 0 ? size : Infinity;
}

/**
 * `url` resized to `width`, or to the largest the upload allows (see `largestWidth`). With
 * `aspect` (width / height) it is also cropped to the centre at that shape, which is what
 * `object-cover` shows: a photo of another shape would otherwise be scaled up to fill the box, and
 * look soft.
 */
export function imageAtWidth(
  url: string,
  width: number,
  aspect?: number,
  source?: SourceSize,
): string {
  const capped = Math.min(width, largestWidth(source, aspect));
  const joiner = url.includes("?") ? "&" : "?";
  const crop = aspect ? `&height=${Math.round(capped / aspect)}&crop=center` : "";
  return `${url}${joiner}width=${capped}${crop}`;
}

/**
 * A `srcSet` of `url` at each width, cropped to `aspect` when given (see `imageAtWidth`). Widths
 * the upload can't supply become one candidate at the largest it can, so every `w` descriptor is
 * the width of the file the CDN actually sends.
 */
export function imageSrcSet(
  url: string,
  widths: readonly number[],
  aspect?: number,
  source?: SourceSize,
): string {
  const largest = largestWidth(source, aspect);
  const candidates = [...new Set(widths.map((width) => Math.min(width, largest)))];
  return candidates.map((width) => `${imageAtWidth(url, width, aspect)} ${width}w`).join(", ");
}

/**
 * `src` and `srcSet` for an image always drawn `cssWidth` pixels wide, such as a thumbnail:
 * that width on standard screens and twice it on high-density ones, never more.
 */
export function fixedWidthImage(
  url: string,
  cssWidth: number,
  aspect?: number,
): { src: string; srcSet: string } {
  const single = imageAtWidth(url, cssWidth, aspect);
  return { src: single, srcSet: `${single} 1x, ${imageAtWidth(url, cssWidth * 2, aspect)} 2x` };
}
