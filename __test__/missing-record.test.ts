import assert from "node:assert/strict";
import test from "node:test";

import { missingRecordResponse } from "../app/lib/missing-record.ts";

test("a record that doesn't exist is a 404", (t) => {
  const log = t.mock.method(console, "error", () => {});

  assert.equal(missingRecordResponse("Product", undefined).status, 404);
  assert.equal(missingRecordResponse("Product", []).status, 404);
  assert.equal(log.mock.callCount(), 0);
});

test("a failed query is a 503, not a 404 that would drop the page from search", (t) => {
  const log = t.mock.method(console, "error", () => {});

  const response = missingRecordResponse("Product", [
    { message: "Throttled" },
    { message: "Internal error" },
  ]);

  assert.equal(response.status, 503);
  assert.deepEqual(log.mock.calls[0]?.arguments, [
    "Product query failed: Throttled\nInternal error",
  ]);
});

test("error messages stay in the server log, out of the response body", async (t) => {
  t.mock.method(console, "error", () => {});

  const response = missingRecordResponse("Page", [
    { message: "Field 'secretThing' doesn't exist" },
  ]);

  assert.doesNotMatch(await response.text(), /secretThing/);
});

test("a broken ?after= cursor is a bad URL: 404, and not logged", (t) => {
  // Found in release review: Shopify answers a tampered cursor with this error and no data, which
  // read as an outage (503 and a log line on every request).
  const log = t.mock.method(console, "error", () => {});
  const malformed = [{ message: "Malformed cursor" }];

  assert.equal(missingRecordResponse("Collection", malformed, { after: "garbage" }).status, 404);
  assert.equal(log.mock.callCount(), 0);
});

test("a malformed-cursor error without a cursor, or mixed with others, is still an outage", (t) => {
  t.mock.method(console, "error", () => {});
  const malformed = { message: "Malformed cursor" };

  assert.equal(missingRecordResponse("Collection", [malformed]).status, 503);
  assert.equal(missingRecordResponse("Collection", [malformed], { after: "" }).status, 503);
  assert.equal(
    missingRecordResponse("Search", [malformed, { message: "Throttled" }], { after: "x" }).status,
    503,
  );
});
