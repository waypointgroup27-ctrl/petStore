// What a page loader throws when its Storefront API query returned no record.

/** A GraphQL error, as `storefrontClient.graphql()` returns it. Only the message is read. */
type QueryError = { readonly message: string };

/**
 * The response to throw when a page's query returned no record (product, collection, page or
 * policy).
 *
 * - Without GraphQL errors, the record doesn't exist: 404.
 * - With errors, the query failed and the record may well exist: 503. The Storefront API answers
 *   a failed field with `null` and an error, so `null` alone doesn't mean "not found". Search
 *   engines retry a 503 later, but drop a page that answers 404.
 *
 * The error messages are logged here and never reach the browser.
 */
export function missingRecordResponse(
  record: string,
  errors: readonly QueryError[] | undefined,
): Response {
  if (!errors?.length) return new Response("Not Found", { status: 404 });
  console.error(`${record} query failed: ${errors.map(({ message }) => message).join("\n")}`);
  return new Response("Service Unavailable", { status: 503 });
}
