import type { ReactElement } from "react";
import { Link, useLocation } from "react-router";

import { useDesignState, useSubmitDesign } from "~/lib/design";
import { withoutNewsletterOutcome } from "~/lib/newsletter";

interface Announcement {
  content: ReactElement;
}

// Keep announcements factual: no countdowns, invented offers or delivery promises.
const ANNOUNCEMENTS: Announcement[] = [{ content: <>Thoughtful essentials for happier pets.</> }];

const barLink =
  "text-on-inverse inline-flex min-h-11 cursor-pointer items-center font-medium underline underline-offset-2 hover:no-underline";

/**
 * While this browser previews design settings, the bar says so and offers a way back,
 * so a preview is never mistaken for what customers see.
 */
function DesignPreviewNotice() {
  const submit = useSubmitDesign();
  const location = useLocation();
  // Reset returns to this page, without a newsletter sign-up message the URL may still carry.
  const returnSearch = withoutNewsletterOutcome(new URLSearchParams(location.search)).toString();

  return (
    <div
      role="region"
      aria-label="Design preview"
      className="bg-surface-inverse px-margin py-1.5 text-center"
    >
      <form
        method="post"
        action="/settings"
        className="text-on-inverse flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs tracking-wide"
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget, "reset");
        }}
      >
        <p>
          Design preview
          <span className="max-sm:hidden">: only this browser sees these settings</span>
          <span className="sm:hidden">, only you see it</span>
        </p>
        <span className="flex items-center gap-4">
          {location.pathname === "/settings" ? null : (
            <Link to="/settings" className={barLink}>
              Change
            </Link>
          )}
          <input type="hidden" name="intent" value="reset" />
          <input
            type="hidden"
            name="redirectTo"
            value={`${location.pathname}${returnSearch ? `?${returnSearch}` : ""}`}
          />
          <button type="submit" className={barLink}>
            Reset to store defaults
          </button>
        </span>
      </form>
    </div>
  );
}

export function AnnouncementBar() {
  const { previewing } = useDesignState();
  if (previewing) return <DesignPreviewNotice />;
  if (ANNOUNCEMENTS.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Announcement"
      className="bg-surface-inverse px-margin py-2 text-center"
    >
      <ul role="list">
        {ANNOUNCEMENTS.map((announcement, index) => (
          <AnnouncementBarItem key={index} {...announcement} />
        ))}
      </ul>
    </div>
  );
}

function AnnouncementBarItem({ content }: Announcement) {
  return <li className="text-on-inverse text-xs tracking-wide wrap-anywhere">{content}</li>;
}
