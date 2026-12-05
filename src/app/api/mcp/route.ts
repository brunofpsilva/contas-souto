import { createMcpHandler } from "@modelcontextprotocol/server";
import { connectorServer } from "@/lib/connector-server";
import { sameSecret } from "@/lib/secret";

// The Claude connector (docs/credito-habitacao.md, section 8), a custom connector in claude.ai. It is
// outside the Google login (src/proxy.ts): every request carries the "x-api-key" header with
// MCP_SECRET. Stateless: one server per request. The tools send no notifications, so each answer is
// a single message (no stream to keep open).

/** The app's address, for the links in the answers. */
function appUrl(req: Request | undefined): string {
  return (process.env.NEXTAUTH_URL || (req ? new URL(req.url).origin : "")).replace(/\/+$/, "");
}

const handler = createMcpHandler(({ requestInfo }) => connectorServer(appUrl(requestInfo)), {
  onerror: (e) => console.error("Claude connector:", e),
});

async function serve(req: Request): Promise<Response> {
  const secret = process.env.MCP_SECRET;
  if (!secret) return Response.json({ error: "MCP_SECRET is not set." }, { status: 503 });
  if (!sameSecret(req.headers.get("x-api-key"), secret)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  return handler.fetch(req);
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
