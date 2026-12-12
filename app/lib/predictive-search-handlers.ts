import { createPredictiveSearchServerHandlers, gql } from "@shopify/hydrogen";

// Products, plus query suggestions and collections. A query suggestion opens the full
// /search page (products only, app/lib/search.ts); a collection opens its own page.
// Each collection also says whether it has a product, so the drawer can skip empty ones
// (`collectionHasProducts` in app/lib/predictive-search.ts).
export const predictiveSearchHandlers = createPredictiveSearchServerHandlers({
  types: ["QUERY", "COLLECTION", "PRODUCT"],
  fragments: {
    collection: gql(`
      fragment PredictiveSearchCollectionFragment on Collection {
        firstProduct: products(first: 1) {
          nodes {
            id
          }
        }
      }
    `),
  },
});
