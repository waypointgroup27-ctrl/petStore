// The shop's icon: browser tabs, bookmarks, Google's results and a phone's home screen. The files
// are the owner's set (31 December 2026). The .ico and the iPhone icon sit at the site's root because
// browsers and search engines ask for them there without reading the page. The rest are in
// `public/icons/`; the large ones are named by `public/site.webmanifest`, not here.
//
// Oxygen sends these files with a one-year cache (`max-age=31536000`), so a changed one needs a new
// address: a new name in `public/icons/`, or `?v=2` on the link to one at the root, the manifest too.
import type { LinkDescriptor } from "react-router";

/** The icon's own brown, for the browser's bar on a phone. Here, not in app.css: a meta tag can't read CSS. */
export const THEME_COLOUR = "#311C0A";

/** The icon links every page carries. The .ico is for browsers that can't draw an SVG. */
export const SITE_ICON_LINKS = [
  { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
  { rel: "icon", href: "/icons/favicon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
  { rel: "manifest", href: "/site.webmanifest" },
] satisfies LinkDescriptor[];
