import { createMcpHandler } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/mcp/route";
import { messagesFor } from "@/i18n/config";
import { cleanSources, offerChecks, offerInputSchema, offerUpdateSchema, SOURCE_MAX, toOfferValues, type OfferInput } from "@/lib/connector";
import { connectorServer } from "@/lib/connector-server";
import { resolveOffer } from "@/lib/mortgage";
import { validateOffer } from "@/lib/offer-validation";
import { sameSecret } from "@/lib/secret";

const t = messagesFor("pt");

// Made-up figures: no real simulation goes in the repository.
const MIXED: OfferInput = {
  bank: "Banco A",
  receivedOn: "2026-11-10",
  validUntil: "2027-02-10",
  amount: 180000,
  termMonths: 420,
  rateType: "mixed",
  rateIndex: "euribor_12m",
  indexValue: 2.5,
  spread: 0.85,
  fixedRate: 2.9,
  fixedYears: 5,
  tan: 2.9,
  taeg: 3.6,
  installment: 682.72,
  insuranceMonthly: 41.5,
  otherMonthly: 3.25,
  upfrontCosts: [
    { name: "Avaliação", amount: 300 },
    { name: "Registos", amount: 250 },
  ],
  conditions: [
    { kind: "salary", detail: "dos dois titulares", required: true },
    { kind: "lifeInsurance", required: false, rateIncrease: 0.25 },
  ],
  perks: [{ text: "Cashback de 1 000 € na escritura", atDeed: 1000 }],
  earlyRepaymentFixed: 2,
  note: "Simulação de teste",
  sources: { spread: "Spread: 0,85%" },
};

describe("connector: from Claude's fields to an offer", () => {
  it("goes through the form's validation and comes out as the same offer", () => {
    const r = validateOffer(toOfferValues(MIXED), t, 2.5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.offer).toMatchObject({
      bank: "Banco A",
      receivedOn: "2026-11-10",
      validUntil: "2027-02-10",
      amount: 180000,
      termMonths: 420,
      rateType: "mixed",
      rateIndex: "euribor_12m",
      indexValue: 2.5,
      spread: 0.85,
      fixedRate: 2.9,
      fixedYears: 5,
      tan: 2.9,
      taeg: 3.6,
      installment: 682.72,
      installmentAfter: null,
      insuranceMonthly: 41.5,
      otherMonthly: 3.25,
      mtic: null,
      upfrontCosts: [
        { name: "Avaliação", amount: 300 },
        { name: "Registos", amount: 250 },
      ],
      conditions: [
        { kind: "salary", detail: "dos dois titulares", required: true, rateIncrease: null },
        { kind: "lifeInsurance", detail: "", required: false, rateIncrease: 0.25 },
      ],
      perks: [{ text: "Cashback de 1 000 € na escritura", atDeed: 1000 }],
      earlyRepaymentFixed: 2,
      earlyRepaymentVariable: null,
      note: "Simulação de teste",
    });
  });

  it("writes decimals with a comma, so three of them are never read as thousands", () => {
    const v = toOfferValues({ ...MIXED, otherMonthly: 1.125, upfrontCosts: [{ name: "Certidão", amount: 1.125 }] });
    expect(v.otherMonthly).toBe("1,125");
    const r = validateOffer(v, t, 2.5);
    expect(r.ok && r.offer.otherMonthly).toBe(1.13);
    expect(r.ok && r.offer.upfrontCosts[0].amount).toBe(1.13);
  });

  it("keeps the term in months and leaves out what doesn't apply to the rate type", () => {
    const r = validateOffer(toOfferValues({ ...MIXED, rateType: "fixed", termMonths: 365 }), t, null);
    expect(r.ok && r.offer).toMatchObject({ termMonths: 365, rateType: "fixed", rateIndex: null, spread: null, indexValue: null, fixedYears: null });
  });

  it("refuses a simulation with neither the installment nor a rate, as the form does", () => {
    const r = validateOffer(toOfferValues({ bank: "Banco B", amount: 150000, termMonths: 360, rateType: "variable" }), t, null);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.installment).toBe(t.validation.installmentOrRate);
  });

  it("takes null as not in the document", () => {
    // The lists, as JSON text from a chat with an older copy of the tool, give the same.
    const lists = ["upfrontCosts", "conditions", "perks"] as const;
    const asText = { id: 3, ...Object.fromEntries(lists.map((f) => [f, JSON.stringify(MIXED[f])])) };
    expect(offerUpdateSchema.parse(asText)).toEqual(offerUpdateSchema.parse({ id: 3, ...Object.fromEntries(lists.map((f) => [f, MIXED[f]])) }));
    const input = offerInputSchema.parse({ ...MIXED, mtic: null, validUntil: null, upfrontCosts: null, sources: null });
    const v = toOfferValues(input);
    expect([v.mtic, v.validUntil, v.costs]).toEqual(["", "", []]);
  });

  it("refuses what the form would never take", () => {
    expect(offerInputSchema.safeParse({ ...MIXED, receivedOn: "10/11/2026" }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...MIXED, termMonths: 601 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...MIXED, bank: " " }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...MIXED, rateType: "floating" }).success).toBe(false);
  });
});

describe("connector: sources", () => {
  it("keeps one line per known field, by the form's field names", () => {
    expect(
      cleanSources({
        spread: "  Spread:\n 0,85% ",
        termMonths: "Prazo: 35 anos",
        upfrontCosts: "Comissão de avaliação 300 €",
        whatever: "ignored",
        tan: "   ",
      }),
    ).toEqual({ spread: "Spread: 0,85%", term: "Prazo: 35 anos", costs: "Comissão de avaliação 300 €" });
  });

  it("cuts a long sentence and is null when nothing is left", () => {
    const long = cleanSources({ note: "x", mtic: "a".repeat(SOURCE_MAX + 50) });
    expect(long?.mtic).toHaveLength(SOURCE_MAX);
    expect(long?.mtic.endsWith("…")).toBe(true);
    expect(cleanSources({ note: "x" })).toBeNull();
    expect(cleanSources(null)).toBeNull();
  });
});

describe("connector: checks sent back to Claude", () => {
  it("lists the bank's figures the app's maths doesn't confirm, and what the app worked out", () => {
    const r = validateOffer(toOfferValues({ ...MIXED, installment: 650 }), t, 2.5);
    if (!r.ok) throw new Error("invalid");
    const { differs, calculated } = offerChecks(resolveOffer(r.offer, 2.5));
    // Each period by its place in installmentPeriods: the first one's installment is the bank's.
    expect(differs).toEqual([{ field: "installmentPeriods.0.amount", bank: 650, app: 682.72 }]);
    expect(calculated.map((c) => c.field)).toEqual([
      "mtic",
      "earlyRepaymentVariable",
      "installmentPeriods.0.rate",
      "installmentPeriods.1.rate",
      "installmentPeriods.1.amount",
      "loanStampDuty",
    ]);
  });
});

describe("connector: secret", () => {
  it("compares the whole secret", () => {
    expect(sameSecret("abc123", "abc123")).toBe(true);
    expect(sameSecret("abc12", "abc123")).toBe(false);
    expect(sameSecret("abc124", "abc123")).toBe(false);
    expect(sameSecret("", "abc123")).toBe(false);
    expect(sameSecret(null, "abc123")).toBe(false);
    expect(sameSecret("abc123", undefined)).toBe(false);
  });
});

/** A JSON-RPC message to the MCP endpoint; the answer comes as one SSE "data:" line or as JSON. */
async function rpc(fetcher: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetcher(
    new Request("https://app.example/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...headers },
      body: JSON.stringify(body),
    }),
  );
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return { status: res.status, json: res.ok ? JSON.parse(data ? data.slice(6) : text) : JSON.parse(text) };
}

describe("connector: the MCP server", () => {
  it("offers five tools: three read only, one to add and one to change", async () => {
    const handler = createMcpHandler(() => connectorServer("https://app.example"));
    const { json } = await rpc(handler.fetch, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    const tools: { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema: { properties: Record<string, unknown>; required?: string[] } }[] =
      json.result.tools;
    expect(tools.map((x) => x.name)).toEqual([
      "list_mortgage_simulations",
      "get_mortgage_simulation",
      "get_mortgage_simulation_document",
      "add_mortgage_simulation",
      "update_mortgage_simulation",
    ]);
    expect(tools.map((x) => x.annotations?.readOnlyHint)).toEqual([true, true, true, false, false]);
    expect(tools[1].inputSchema.required).toEqual(["id"]);
    expect(tools[2].inputSchema.required).toEqual(["id", "documentId"]);
    expect(tools[3].inputSchema.required).toEqual(["bank", "amount", "termMonths", "rateType"]);
    expect(Object.keys(tools[3].inputSchema.properties)).toEqual(
      expect.arrayContaining(["sources", "conditions", "perks", "earlyRepaymentFixed", "origin", "documentText"]),
    );
    // A change needs only the id: every other field is optional.
    expect(tools[4].inputSchema.required).toEqual(["id"]);
    expect(Object.keys(tools[4].inputSchema.properties)).toEqual(expect.arrayContaining(["id", "bank", "conditions", "perks", "sources", "origin", "documentText"]));
    // Taken as JSON text too, but published as what they are.
    const shape = (tool: number, field: string) => (tools[tool].inputSchema.properties[field] as { anyOf: { type: string }[] }).anyOf[0].type;
    expect((tools[4].inputSchema.properties.installmentDiscounts as { description: string }).description).toMatch(/^Campaigns that lower/);
    for (const tool of [3, 4]) {
      expect(["installmentPeriods", "installmentDiscounts", "monthlyCredits", "upfrontCosts", "conditions", "perks"].map((f) => shape(tool, f))).toEqual(Array(6).fill("array"));
      expect([shape(tool, "clawback"), shape(tool, "sources")]).toEqual(["object", "object"]);
    }
  });
});

describe("connector: the endpoint", () => {
  afterEach(() => vi.unstubAllEnvs());
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };

  it("is off without MCP_SECRET", async () => {
    vi.stubEnv("MCP_SECRET", "");
    expect((await rpc(POST, list, { "x-api-key": "anything" })).status).toBe(503);
  });

  it("refuses a request without the secret, or with another one", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    expect((await rpc(POST, list)).status).toBe(401);
    expect((await rpc(POST, list, { "x-api-key": "wrong" })).status).toBe(401);
    expect((await rpc(POST, list, { authorization: "Bearer s3cret-for-tests" })).status).toBe(401);
    const res = await GET(new Request("https://app.example/api/mcp"));
    expect(res.status).toBe(401);
  });

  it("answers with the secret in x-api-key", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    const { status, json } = await rpc(POST, list, { "x-api-key": "s3cret-for-tests" });
    expect(status).toBe(200);
    expect(json.result.tools).toHaveLength(5);
  });
});
