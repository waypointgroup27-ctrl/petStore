// Shopify CDN image helpers. The CDN resizes on the fly via the `width` param.

/**
 * `url` resized to `width`. With `aspect` (width / height) it is also cropped to the centre at
 * that shape, which is what `object-cover` shows: a photo of another shape would otherwise be
 * scaled up to fill the box, and look soft.
 */
export function imageAtWidth(url: string, width: number, aspect?: number): string {
  const joiner = url.includes("?") ? "&" : "?";
  const crop = aspect ? `&height=${Math.round(width / aspect)}&crop=center` : "";
  return `${url}${joiner}width=${width}${crop}`;
}

/** A `srcSet` of `url` at each width, cropped to `aspect` when given (see `imageAtWidth`). */
export function imageSrcSet(url: string, widths: readonly number[], aspect?: number): string {
  return widths.map((width) => `${imageAtWidth(url, width, aspect)} ${width}w`).join(", ");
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
