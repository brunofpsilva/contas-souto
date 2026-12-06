import { createMcpHandler } from "@modelcontextprotocol/server";
import { connectorServer } from "@/lib/connector-server";
import { sameSecret } from "@/lib/secret";

// The Claude connector (docs/credito-habitacao.md, section 8), a custom connector in claude.ai. It is
// outside the Google login (src/proxy.ts): every request carries the "x-api-key" header with
// MCP_SECRET. Stateless: one server per request, one message per request (no batches), and no
// stream kept open (subscriptions/listen is refused).

/** Each answer is a single message: a request that runs longer is stuck. */
export const maxDuration = 30;

/**
 * A simulation with every field and its sources is a few KB; its document's transcription adds up
 * to DOCUMENT_TEXT_MAX characters (up to 3 bytes each in UTF-8, some escaped in the JSON).
 */
const MAX_BODY = 192 * 1024;

/** The app's address, for the links in the answers: always the configured one, never the request's. */
const appUrl = () => (process.env.NEXTAUTH_URL ?? "").replace(/\/+$/, "");

const handler = createMcpHandler(() => connectorServer(appUrl()), {
  onerror: (e) => console.error("Claude connector:", e),
  maxRequestBodySize: MAX_BODY,
  // Nothing is ever published to subscribers, and an open stream keeps a function running.
  maxSubscriptions: 0,
});

/** A JSON-RPC batch: the 2025 protocol still accepts them, so one request could add many simulations. */
async function isBatch(req: Request): Promise<boolean> {
  if (req.method !== "POST" || Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return false; // the handler answers 413
  return (await req.clone().text()).trimStart().startsWith("[");
}

async function serve(req: Request): Promise<Response> {
  const secret = process.env.MCP_SECRET;
  if (!secret) return Response.json({ error: "MCP_SECRET is not set." }, { status: 503 });
  if (!sameSecret(req.headers.get("x-api-key"), secret)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  if (await isBatch(req)) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batches are not supported." } }, { status: 400 });
  }
  return handler.fetch(req);
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
