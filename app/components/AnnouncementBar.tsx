import type { ReactElement } from "react";

interface Announcement {
  content: ReactElement;
}

// Keep announcements factual: no countdowns, invented offers or delivery promises.
const ANNOUNCEMENTS: Announcement[] = [{ content: <>Thoughtful essentials for happier pets.</> }];

export function AnnouncementBar() {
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
