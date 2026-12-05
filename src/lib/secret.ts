// Shared secrets for the endpoints outside the Google login (the cron, the Claude connector).
import { timingSafeEqual } from "node:crypto";

/** Whether `given` is the secret, compared in constant time. False when either is missing. */
export function sameSecret(given: string | null | undefined, secret: string | undefined): boolean {
  if (!given || !secret) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
