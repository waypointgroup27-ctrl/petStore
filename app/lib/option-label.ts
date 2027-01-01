// What shoppers see above a product's choices ("Size", "Colour"). The name comes from the supplier,
// and Shopify Collective doesn't let us change it in admin, so a name that reads wrongly is put
// right here. It's for showing only: links, forms and the cart keep the supplier's own name, which
// Shopify matches on.

/** "Small", "XL", "Extra Small", "XXXS WIDE" or "Medium: Pug | Dachshund". */
const SIZE_VALUE = /^(?:(?:extra|x+)[\s-]*)?(?:small|medium|large|s|m|l)\b/i;

/**
 * An option's name in the shop's words. "Title" is what Shopify calls an option its supplier never
 * named, so its values say whether it's a size; "Option" is true of any other.
 */
export function optionLabel(name: string, values: readonly { name: string }[]): string {
  switch (name.trim().toLowerCase()) {
    case "title":
      return values.length > 0 && values.every((value) => SIZE_VALUE.test(value.name.trim()))
        ? "Size"
        : "Option";
    case "accessory size":
      return "Size";
    default:
      return name.replace(/\b([Cc]olo)(rs?)\b/g, "$1u$2");
  }
}
