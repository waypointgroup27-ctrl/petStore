// The usage statistics page (/usage-statistics): what this site counts, and the switch that turns it
// off. The law lets us count without asking first only with both (docs/usage.md), so the footer
// links here from every page. A deployment that counts nothing has no such page: 404.
import { Fragment } from "react";

import { DocPage } from "~/components/DocPage";
import { UsageSwitch } from "~/components/UsageSwitch";
import { envContext } from "~/lib/env";
import { pageMeta } from "~/lib/seo";
import {
  usageNotice,
  USAGE_NOTICE_DESCRIPTION,
  USAGE_NOTICE_INTRO,
  USAGE_NOTICE_TITLE,
  USAGE_SWITCH_HEADING,
} from "~/lib/usage/notice";
import { usageMode } from "~/lib/usage/relay.server";

import type { Route } from "./+types/usage-statistics";

export function meta({ data, matches }: Route.MetaArgs) {
  // The loader threw: the ErrorBoundary renders its own <title>.
  if (!data) return [];
  return pageMeta({
    rootMatch: matches[0],
    path: "/usage-statistics",
    title: USAGE_NOTICE_TITLE,
    description: USAGE_NOTICE_DESCRIPTION,
  });
}

export function loader({ context }: Route.LoaderArgs) {
  const mode = usageMode(context.get(envContext));
  if (!mode) throw new Response("Not Found", { status: 404 });
  return { journeys: mode === "journeys" };
}

export default function UsageStatisticsRoute({ loaderData }: Route.ComponentProps) {
  const sections = usageNotice(loaderData.journeys);
  return (
    <DocPage
      title={USAGE_NOTICE_TITLE}
      headings={[
        { id: "your-choice", text: USAGE_SWITCH_HEADING },
        ...sections.map(({ id, heading }) => ({ id, text: heading })),
      ]}
    >
      <p>{USAGE_NOTICE_INTRO}</p>
      <h2 id="your-choice">{USAGE_SWITCH_HEADING}</h2>
      <UsageSwitch />
      {sections.map(({ id, heading, text, list }) => (
        <Fragment key={id}>
          <h2 id={id}>{heading}</h2>
          {text.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {list ? (
            <ul role="list">
              {list.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </Fragment>
      ))}
    </DocPage>
  );
}

export { RouteErrorBoundary as ErrorBoundary } from "~/components/NotFound";
