import { currentUser } from "@/lib/auth";
import { getOfferDocument } from "@/lib/data";
import { documentHeaders } from "@/lib/offer-documents";

/**
 * A file attached to a simulation, shown in the browser (a PDF in its viewer). Behind the sign-in
 * (src/proxy.ts) and checked again here; served with the kind its first bytes said when it was
 * attached, never guessed (X-Content-Type-Options: nosniff, next.config.ts).
 */
export async function GET(_req: Request, ctx: RouteContext<"/mortgage/[id]/documents/[documentId]">) {
  if (!(await currentUser())) return new Response(null, { status: 401 });
  const { id, documentId } = await ctx.params;
  const doc = await getOfferDocument(Number(id), Number(documentId));
  if (!doc) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(doc.data), { headers: documentHeaders({ ...doc, size: doc.data.length }) });
}
