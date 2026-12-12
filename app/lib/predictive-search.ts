import type { PredictiveSearchStatus } from "@shopify/hydrogen";

type SuggestionSummary = {
  status: PredictiveSearchStatus;
  result: {
    term: string;
    items: {
      queries?: readonly unknown[];
      collections?: readonly unknown[];
      products: readonly unknown[];
    };
  };
};

/**
 * Live-region text for the suggestion list. Only a settled result is
 * announced: the store flips to `loading` on every keystroke, and announcing
 * that would talk over the typist. Search suggestions, collections and products all count.
 */
export function describeSuggestions({ status, result }: SuggestionSummary): string {
  if (status !== "success") return "";
  const { queries = [], collections = [], products } = result.items;
  const count = queries.length + collections.length + products.length;
  if (count === 0) return `No suggestions for “${result.term}”`;
  return `${count} ${count === 1 ? "suggestion" : "suggestions"} for “${result.term}”`;
}

/**
 * Whether a predictive-search collection has at least one product, read from the
 * `firstProduct` field the server handler adds (app/lib/predictive-search-handlers.ts).
 * The shape is checked, not assumed: a collection without the field counts as empty.
 */
export function collectionHasProducts(collection: object): boolean {
  if (!("firstProduct" in collection)) return false;
  const probe = collection.firstProduct;
  if (typeof probe !== "object" || probe === null || !("nodes" in probe)) return false;
  return Array.isArray(probe.nodes) && probe.nodes.length > 0;
}
