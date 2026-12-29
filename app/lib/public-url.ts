// Tidies the URL of an incoming request, before any route sees it (`server.ts`).

/**
 * Where to redirect a path with repeated slashes (`//collections///dogs?sort=price`), or null when
 * the path is fine. Always one path on this site, starting with a single slash, with its query kept.
 */
export function repeatedSlashRedirect(url: URL): string | null {
  if (!url.pathname.includes("//")) return null;
  return `${url.pathname.replace(/\/+/g, "/")}${url.search}`;
}
