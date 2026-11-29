import { data } from "react-router";

import { NotFound } from "~/components/NotFound";

// Unknown URLs render a 404 inside the normal layout. The status stays 404, so the
// root middleware still applies any Shopify URL redirects first.
export function loader() {
  return data(null, { status: 404 });
}

export default function CatchAllRoute() {
  return <NotFound />;
}
