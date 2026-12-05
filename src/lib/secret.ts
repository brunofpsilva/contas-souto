// Shared secrets for the endpoints outside the Google login (the cron, the Claude connector).
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Whether `given` is the secret, compared in constant time (its length too). False when either is missing. */
export function sameSecret(given: string | null | undefined, secret: string | undefined): boolean {
  if (!given || !secret) return false;
  return timingSafeEqual(digest(given), digest(secret));
}
