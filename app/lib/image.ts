// Shopify CDN image helpers. The CDN resizes on the fly via the `width` param.

export function imageAtWidth(url: string, width: number): string {
  const joiner = url.includes("?") ? "&" : "?";
  return `${url}${joiner}width=${width}`;
}

export function imageSrcSet(url: string, widths: readonly number[]): string {
  return widths.map((width) => `${imageAtWidth(url, width)} ${width}w`).join(", ");
}
