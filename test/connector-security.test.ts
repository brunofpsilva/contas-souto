import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { messagesFor } from "@/i18n/config";
import { cleanSources, offerInputSchema, plainText, toOfferValues, type OfferInput } from "@/lib/connector";
import { isRowId } from "@/lib/domain";
import { validateOffer } from "@/lib/offer-validation";
import { sameSecret } from "@/lib/secret";

const t = messagesFor("pt");
// Made-up figures: no real simulation goes in the repository.
const FIXED: OfferInput = { bank: "Banco A", amount: 200000, termMonths: 480, rateType: "fixed", fixedRate: 3.1 };

describe("security: what a document read by Claude can't do", () => {
  it("can't sneak keys from Object.prototype into the sources", () => {
    expect(cleanSources({ constructor: "a", toString: "b", hasOwnProperty: "c", spread: "Spread: 0,85%" })).toEqual({ spread: "Spread: 0,85%" });
  });

  it("can't send more sources, or longer ones, than a simulation has", () => {
    const many = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, "x"]));
    expect(offerInputSchema.safeParse({ ...FIXED, sources: many }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...FIXED, sources: { spread: "x".repeat(2001) } }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...FIXED, sources: { ["k".repeat(41)]: "x" } }).success).toBe(false);
  });

  it("sent as JSON text, a list or the sources keep the same limits", () => {
    const many = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, "x"]));
    expect(offerInputSchema.safeParse({ ...FIXED, sources: JSON.stringify(many) }).success).toBe(false);
    const rows = JSON.stringify(Array.from({ length: 21 }, () => ({ name: "Avaliação", amount: 300 })));
    expect(offerInputSchema.safeParse({ ...FIXED, upfrontCosts: rows }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...FIXED, perks: JSON.stringify([{ text: "x".repeat(121) }]) }).success).toBe(false);
  });

  it("loses control and invisible characters (NUL, bidi overrides, zero-width), not line breaks", () => {
    expect(plainText("Banco\u0000 A‮​")).toBe("Banco A");
    expect(plainText("linha 1\nlinha 2")).toBe("linha 1\nlinha 2");
    const v = toOfferValues({
      ...FIXED,
      bank: "Banco‮ A",
      note: "a\u0000b",
      conditions: [{ kind: "other", detail: "c​d", required: false }],
      perks: [{ text: "g‮h" }],
      upfrontCosts: [{ name: "e\u0007f", amount: 1 }],
    });
    expect([v.bank, v.note, v.conditions[0].detail, v.perks[0].text, v.costs[0].name]).toEqual(["Banco A", "ab", "cd", "gh", "ef"]);
    expect(cleanSources({ spread: "Spread‮: 0,85%" })).toEqual({ spread: "Spread: 0,85%" });
  });

  it("can't save an installment of zero, which would make it the cheapest", () => {
    for (const installment of [0, 0.001]) {
      const r = validateOffer(toOfferValues({ ...FIXED, installment }), t, null);
      expect(r.ok).toBe(false);
    }
  });
});

describe("security: the secret", () => {
  it("is compared whole, whatever the lengths", () => {
    expect(sameSecret("abc123", "abc123")).toBe(true);
    expect(sameSecret("abc123x", "abc123")).toBe(false);
    expect(sameSecret("", "abc123")).toBe(false);
    expect(sameSecret("abc123", "")).toBe(false);
  });
});

describe("security: ids from an address or an action", () => {
  it("are rows only up to the largest Postgres integer, never sent to the database past it", () => {
    expect([1, 2_147_483_647].map(isRowId)).toEqual([true, true]);
    expect([0, -1, 1.5, 2_147_483_648, 1e20, Number.NaN, "7", null].map(isRowId)).toEqual(Array(8).fill(false));
  });
});

describe("security: the endpoint", () => {
  afterEach(() => vi.unstubAllEnvs());
  const H = { "content-type": "application/json", accept: "application/json, text/event-stream", "x-api-key": "s3cret-for-tests" };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    POST(new Request("https://app.example/api/mcp", { method: "POST", headers: { ...H, ...headers }, body: JSON.stringify(body) }));

  it("refuses batches, so one request can't add many simulations", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    const res = await post([
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ]);
    expect(res.status).toBe(400);
  });

  it("refuses bodies bigger than a simulation with its transcription", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    const res = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { pad: "a".repeat(200 * 1024) } }, { "mcp-protocol-version": "2025-06-18" });
    expect(res.status).toBe(413);
  });

  it("keeps no stream open: subscriptions/listen is refused at once", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    const meta = {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": { name: "test", version: "0" },
      "io.modelcontextprotocol/clientCapabilities": {},
    };
    const res = await post(
      { jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: { notifications: { toolsListChanged: true }, _meta: meta } },
      { "mcp-protocol-version": "2026-07-28", "mcp-method": "subscriptions/listen" },
    );
    expect(res.headers.get("content-type")).not.toContain("event-stream");
    expect(await res.text()).toContain("Subscription limit reached");
  });
});

describe("security: every page checks the session itself", () => {
  // The layout's check doesn't stop a page from running and sending its data (Next.js docs,
  // "Layouts and auth checks"); only the proxy did, and a matcher change would undo that.
  const root = join(process.cwd(), "src/app/(app)");
  const pages: string[] = [];
  (function walk(dir: string) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name));
      else if (e.name === "page.tsx") pages.push(join(dir, e.name));
    }
  })(root);

  it.each(pages.map((p) => [p.slice(root.length)]))("%s", (page) => {
    const src = readFileSync(join(root, page), "utf8");
    const head = /export default async function \w+\([^)]*\)[^{]*\{/.exec(src);
    expect(head).not.toBeNull();
    const body = src.slice(head!.index + head![0].length).trimStart();
    expect(body.startsWith("await requireUser();") || /^const \[[^\]]*\] = await Promise\.all\(\[\s*requireUser\(\)/.test(body)).toBe(true);
  });
});
