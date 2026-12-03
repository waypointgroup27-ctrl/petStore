// What a page loader throws when its Storefront API query returned no record.

/** A GraphQL error, as `storefrontClient.graphql()` returns it. Only the message is read. */
type QueryError = { readonly message: string };

// Shopify's whole answer to an `after` cursor it can't read. It has no error code, and it nulls the
// whole collection or search, so it looks like an outage unless it's recognised.
const MALFORMED_CURSOR = "malformed cursor";

/**
 * The response to throw when a page's query returned no record (product, collection, page,
 * policy or search results).
 *
 * - Without GraphQL errors, the record doesn't exist: 404.
 * - With errors, the query failed and the record may well exist: 503. The Storefront API answers
 *   a failed field with `null` and an error, so `null` alone doesn't mean "not found". Search
 *   engines retry a 503 later, but drop a page that answers 404.
 * - Except when the page was asked for an `after` cursor and every error is Shopify's "Malformed
 *   cursor": that's a broken or tampered `?after=` in the URL, not an outage. A bad URL parameter
 *   is a 404 (ENGINEERING.md §4), and it isn't logged, so anyone can't fill the log or make the
 *   page answer 5xx at will.
 *
 * The error messages are logged here and never reach the browser.
 */
export function missingRecordResponse(
  record: string,
  errors: readonly QueryError[] | undefined,
  { after }: { after?: string } = {},
): Response {
  if (!errors?.length) return new Response("Not Found", { status: 404 });
  if (after && errors.every(({ message }) => message.trim().toLowerCase() === MALFORMED_CURSOR)) {
    return new Response("Not Found", { status: 404 });
  }
  console.error(`${record} query failed: ${errors.map(({ message }) => message).join("\n")}`);
  return new Response("Service Unavailable", { status: 503 });
}
