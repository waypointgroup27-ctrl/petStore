// The shop's own address for usage counts (`POST /api/usage`), called by server.ts before anything
// else. It passes a batch on to the collector with this shop's key, so:
//   - the collector never sees a shopper's IP address or browser details, only this server's;
//   - the key stays on the server, and a page can't claim to be another shop;
//   - the page's Content-Security-Policy needs no new address.
//
// Settings (Shopify admin › Hydrogen › Environments and variables; `.env.example`):
//   USAGE_ENDPOINT   the collector's address. Unset, nothing is counted and no tracker loads.
//   USAGE_KEY        this shop's key at the collector. Private.
//   USAGE_JOURNEYS   "on" to follow journeys of shoppers who accept analytics cookies.
import { MAX_BODY_BYTES } from "./contract.ts";

export const USAGE_PATH = "/api/usage";

export type UsageEnv = {
  USAGE_ENDPOINT?: string;
  USAGE_KEY?: string;
  USAGE_JOURNEYS?: string;
  APP_ENV?: string;
};

/** What the page may do. The root layout puts it on `<html data-usage>`, for the tracker to read. */
export type UsageMode = "totals" | "journeys";

const isOn = (value: string | undefined) => value?.trim().toLowerCase() === "on";

/** Undefined when this deployment isn't set up to count anything. */
export function usageMode(env: UsageEnv): UsageMode | undefined {
  if (!env.USAGE_ENDPOINT?.trim() || !env.USAGE_KEY?.trim()) return undefined;
  return isOn(env.USAGE_JOURNEYS) ? "journeys" : "totals";
}

/** Search engines, link previews and test browsers: not shoppers. */
const NOT_A_SHOPPER = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i;

/** Whether the request came from this shop's own page. Older Safari sends only `Origin`. */
function isOwnPage(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  return request.headers.get("origin") === new URL(request.url).origin;
}

const answer = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Answers `POST /api/usage`. The shopper's browser never waits for the collector. */
export async function relayUsage(
  request: Request,
  env: UsageEnv,
  waitUntil: (work: Promise<unknown>) => void,
): Promise<Response> {
  if (request.method !== "POST") return answer(405);
  if (!usageMode(env)) return answer(404);
  if (!isOwnPage(request)) return answer(403);
  if (NOT_A_SHOPPER.test(request.headers.get("user-agent") ?? "")) return answer(204);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return answer(413);
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return answer(413);

  waitUntil(
    fetch(new URL("/v1/usage", env.USAGE_ENDPOINT), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.USAGE_KEY?.trim()}`,
        "Content-Type": "application/json",
        "X-Environment": env.APP_ENV?.trim().toLowerCase() === "staging" ? "staging" : "production",
      },
      body,
      signal: AbortSignal.timeout(5000),
    }).then(
      (response) => {
        // Never the body: it is not for the shop's logs.
        if (!response.ok) console.error(`Usage collector answered ${response.status}`);
      },
      () => console.error("Usage collector couldn't be reached"),
    ),
  );
  return answer(204);
}

/**
 * Adds how long the server took to a page's response, which the tracker reads as "APP". It tells a
 * slow shop server apart from a slow connection.
 */
export function withServerTiming(response: Response, startedAt: number): Response {
  if (!response.headers.get("Content-Type")?.includes("text/html")) return response;
  const timed = new Response(response.body, response);
  timed.headers.append("Server-Timing", `app;dur=${Date.now() - startedAt}`);
  return timed;
}
