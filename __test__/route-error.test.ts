// Tests for `lib/route-error.ts`: which error page a shopper sees, and its copy.
import assert from "node:assert/strict";
import test from "node:test";

import { UNSAFE_ErrorResponseImpl as ErrorResponse } from "react-router";

import { ROUTE_ERROR_COPY, routeErrorKind, type RouteErrorKind } from "../app/lib/route-error.ts";

// What a boundary receives when a loader throws `new Response(…, { status })`.
const notFound = new ErrorResponse(404, "Not Found", "Not Found");
const unavailable = new ErrorResponse(503, "Service Unavailable", "Service Unavailable");
const badGateway = new ErrorResponse(502, "", "Search unavailable");
// What a boundary receives when a request fails before any answer, such as offline.
const fetchFailed = new TypeError("Failed to fetch");

test("a 404 is 'not found', even offline: the server answered", () => {
  assert.equal(routeErrorKind(notFound, true), "not-found");
  assert.equal(routeErrorKind(notFound, false), "not-found");
});

test("any other failure is 'offline' when the browser says so", () => {
  for (const error of [unavailable, badGateway, fetchFailed, new Error("Boom"), undefined]) {
    assert.equal(routeErrorKind(error, false), "offline");
  }
});

test("any other failure while online is 'unavailable': online doesn't prove a connection", () => {
  for (const error of [unavailable, badGateway, fetchFailed, new Error("Boom"), undefined]) {
    assert.equal(routeErrorKind(error, true), "unavailable");
  }
});

test("a thrown 404 Error that isn't a route response isn't 'not found'", () => {
  // E.g. a Storefront API error with a 404 status: the shop's API failed, not the page.
  assert.equal(
    routeErrorKind(Object.assign(new Error("SFAPI"), { status: 404 }), true),
    "unavailable",
  );
});

test("only the failures that may pass offer Try again", () => {
  const retry: Record<RouteErrorKind, boolean> = {
    "not-found": false,
    offline: true,
    unavailable: true,
  };
  for (const kind of ["not-found", "offline", "unavailable"] as const) {
    const copy = ROUTE_ERROR_COPY[kind];
    assert.ok(copy.title.length > 0, kind);
    assert.ok(copy.message.length > 0, kind);
    assert.equal(copy.canRetry, retry[kind], kind);
  }
});
