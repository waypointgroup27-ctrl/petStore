import { data } from "react-router";

import { NotFound } from "~/components/NotFound";

// An offline client navigation to an unknown path fails here too; keep it inside the layout.
export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";

// Unknown URLs render a 404 inside the normal layout. The status stays 404, so the
// root middleware still applies any Shopify URL redirects first.
export function loader() {
  return data(null, { status: 404 });
}

export default function CatchAllRoute() {
  return <NotFound />;
}
