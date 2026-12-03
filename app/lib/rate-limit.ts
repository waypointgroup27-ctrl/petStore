// A best-effort, in-memory rate limiter for public write endpoints (the newsletter sign-up in
// `lib/newsletter.server.ts`). Oxygen runs many worker isolates with no shared storage, and each
// one starts empty, so the counts live in one isolate's memory only. That slows a naive script
// that keeps hitting the same isolate; it can't stop one spread across isolates or addresses.
// Nothing here is edited in Shopify admin.

/** Counts attempts per key within a sliding window. */
export type RateLimiter = {
  /**
   * Records an attempt by `key` at `nowMs` and returns `true`, or returns `false` without recording
   * it when `key` already has the limit of attempts in the window before `nowMs`.
   */
  attempt(key: string, nowMs: number): boolean;
  /** How many keys are held now. Never more than `maxKeys`. */
  size(): number;
};

export type RateLimiterOptions = {
  /** Attempts allowed per key in any window. */
  limit: number;
  windowMs: number;
  /** Most keys held. Past it, the key that tried least recently is forgotten. */
  maxKeys: number;
};

/**
 * Creates an empty limiter. Memory is capped: at most `maxKeys` keys, each with at most `limit`
 * timestamps. Keys whose attempts have all left the window are dropped as later attempts arrive,
 * so a key (an IP address) isn't held much longer than the window. A refused attempt isn't
 * recorded, so a key gets an attempt back as each old one leaves the window, however often it was
 * refused meanwhile.
 */
export function createRateLimiter({ limit, windowMs, maxKeys }: RateLimiterOptions): RateLimiter {
  // A Map iterates in insertion order. Each attempt re-inserts its key, so the first key is the
  // one that tried least recently.
  const attempts = new Map<string, number[]>();

  return {
    attempt(key, nowMs) {
      const recent = (attempts.get(key) ?? []).filter((at) => nowMs - at < windowMs);
      attempts.delete(key);
      const allowed = recent.length < limit;
      if (allowed) recent.push(nowMs);

      // Forget keys from the least recent end until one still has an attempt in the window.
      for (const [oldKey, times] of attempts) {
        const newest = times.at(-1);
        if (newest !== undefined && nowMs - newest < windowMs) break;
        attempts.delete(oldKey);
      }
      attempts.set(key, recent);
      if (attempts.size > maxKeys) {
        const oldest = attempts.keys().next();
        if (!oldest.done) attempts.delete(oldest.value);
      }
      return allowed;
    },
    size: () => attempts.size,
  };
}

// The longest written IPv6 address, with an IPv4 tail, is 45 characters.
const MAX_IP_LENGTH = 45;
const IPV6_GROUP = /^[0-9a-f]{1,4}$/;
// Only the IPv4-mapped (`::ffff:a.b.c.d`) and IPv4-compatible (`::a.b.c.d`) forms stand for an
// IPv4 address. Any other IPv6 address written with a dotted tail is keyed as it is written.
const IPV4_TAIL = /^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/;

/**
 * The rate-limit key for a client IP, or `null` when there's no usable IP. An IPv4 address is its
 * own key. An IPv6 address is keyed by its /64 network, because one home or phone is normally
 * given a whole /64 and can use any address in it. An IPv6 address with an IPv4 tail
 * (`::ffff:192.0.2.1`) is keyed by the IPv4 address. Anything else is keyed as it is.
 */
export function rateLimitKey(ip: string | null | undefined): string | null {
  const address = ip?.trim().toLowerCase();
  if (!address || address.length > MAX_IP_LENGTH) return null;
  if (!address.includes(":")) return address;
  const ipv4 = IPV4_TAIL.exec(address)?.[1];
  if (ipv4) return ipv4;
  return ipv6Network(address) ?? address;
}

/** The first four groups of an IPv6 address, as `2001:db8:0:1::/64`, or `null` if it's malformed. */
function ipv6Network(address: string): string | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const zeros = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (zeros < 0 || head.length + zeros + tail.length !== 8) return null;

  const groups = [...head, ...Array<string>(zeros).fill("0"), ...tail];
  if (!groups.every((group) => IPV6_GROUP.test(group))) return null;
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}
