/** Claims a one-shot operation key, preventing duplicate submissions from rapid repeated taps. */
export function claimOnce(claimed: Set<string>, key: string): boolean {
  if (claimed.has(key)) return false;
  claimed.add(key);
  return true;
}
