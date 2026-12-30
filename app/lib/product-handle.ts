// Checks a product handle that came from the browser (a URL or localStorage) before it's looked up.

/**
 * Whether a handle could be a product's. Looser than a-z, 0-9 and hyphens, because suppliers'
 * titles put characters such as "™" in handles.
 */
export function isProductHandle(handle: string): boolean {
  return /^[^\s/\\?#"'<>]{1,255}$/u.test(handle);
}
