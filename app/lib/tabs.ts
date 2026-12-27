// Keys for a row of tabs, as in the WAI-ARIA APG Tabs pattern. Pure, so it's tested without React.

/** Which tab a key moves to from `index`, or -1 to leave the key alone. The arrows wrap. */
export function tabTarget(key: string, index: number, count: number): number {
  if (count < 2 || index < 0 || index >= count) return -1;
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return -1;
  }
}
