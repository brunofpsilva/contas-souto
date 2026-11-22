// Decides whether the Postgres connection uses SSL.
// - Railway's private network and the local machine: no SSL.
// - Any other address (e.g. Railway's public TCP Proxy): SSL required.
//   "require" encrypts but doesn't validate the certificate (Railway uses its own certificates).
// - If the URL already has ?sslmode=..., that one wins (e.g. Neon's sslmode=require).
//   Returned explicitly: postgres-js ignores the URL's sslmode once an `ssl` option is passed, even undefined.
export function sslFor(url) {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  if (mode) return mode === "disable" ? false : mode;
  if (isLocalDatabase(url) || u.hostname.endsWith(".railway.internal")) return false;
  return "require";
}

/** Whether the database runs on this machine (the demo seed refuses anything else). */
export function isLocalDatabase(url) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
}
