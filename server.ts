import { createRequestHandler, RouterContextProvider } from "react-router";
import * as serverBuild from "virtual:react-router/server-build";

import { envContext, isStaging } from "~/lib/env";
import { repeatedSlashRedirect } from "~/lib/public-url";
import { withSecurityHeaders } from "~/lib/security-headers";
import { markNotIndexable } from "~/lib/staging";
import { relayUsage, USAGE_PATH, withServerTiming } from "~/lib/usage/relay.server";

/**
 * Export a fetch handler in module format for Oxygen / mini-oxygen.
 */
export default {
  async fetch(
    rawRequest: Request,
    env: Env,
    executionContext: ExecutionContext,
  ): Promise<Response> {
    const request = toPublicRequest(rawRequest);
    const response = await respond(request, env, executionContext);
    return withSecurityHeaders(response, { isHttps: request.url.startsWith("https:") });
  },
};

async function respond(
  request: Request,
  env: Env,
  executionContext: ExecutionContext,
): Promise<Response> {
  const startedAt = Date.now();
  try {
    const method = request.method;
    if ((method === "GET" || method === "HEAD") && request.body) {
      return new Response(`${method} requests cannot have a body`, { status: 400 });
    }

    const url = new URL(request.url);
    const location = repeatedSlashRedirect(url);
    if (location) return new Response(null, { status: 301, headers: { location } });

    if (url.pathname === USAGE_PATH) {
      return await relayUsage(request, env, (work) => executionContext.waitUntil(work));
    }

    const routerContext = new RouterContextProvider();
    routerContext.cache = await caches.open("hydrogen-v1");
    routerContext.set(envContext, env);
    routerContext.env = env;
    routerContext.waitUntil = executionContext.waitUntil.bind(executionContext);

    const handleRequest = createRequestHandler(serverBuild, process.env.NODE_ENV);
    const response = await handleRequest(request, routerContext as never);
    const timed = withServerTiming(response, startedAt);
    return isStaging(env) ? markNotIndexable(timed) : timed;
  } catch (error) {
    console.error(error);
    return new Response("An unexpected error occurred", { status: 500 });
  }
}

// Behind a proxy that terminates TLS, such as a tunnel, the worker sees `http:`
// with `x-forwarded-proto: https`. Customer Account OAuth needs the public
// `https:` origin.
function toPublicRequest(request: Request): Request {
  const url = new URL(request.url);
  if (url.protocol !== "http:" || request.headers.get("x-forwarded-proto") !== "https") {
    return request;
  }
  url.protocol = "https:";
  return new Request(url, request);
}
