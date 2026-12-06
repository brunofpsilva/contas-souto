import { afterEach, describe, expect, it, vi } from "vitest";

// No database: the list reads one made-up simulation.
vi.mock("@/lib/data", () => ({
  listOffers: async () => [
    {
      id: 7, bank: "Banco A", origin: "", status: "review", source: "claude", receivedOn: "2026-11-10", validUntil: null, amount: 200000, termMonths: 480,
      rateType: "fixed", rateIndex: null, indexValue: null, spread: null, fixedRate: 3.1, referenceEuribor: null, fixedYears: null, tan: null,
      taeg: null, installment: 800, installmentAfter: null, insuranceMonthly: null, otherMonthly: null, mtic: null, upfrontCosts: [],
      conditions: [], legacyConditions: [], perks: [], earlyRepaymentFixed: null, earlyRepaymentVariable: null, sources: null, documentText: null, note: "",
      createdBy: null, createdAt: new Date(), updatedBy: null, updatedAt: new Date(), claudeEditedAt: null,
    },
  ],
  getSettings: async () => ({ housePrice: 250000, depositPaid: 25000, youngBuyerShare: 1 }),
  listBanks: async () => [],
  countOfferDocuments: async () => new Map(),
}));
vi.mock("@/lib/euribor-store", () => ({ getEuriborHistory: async () => ({}), simulationEuribor: async () => ({ receivedOn: "2026-11-10", euribor: null }) }));

const { POST } = await import("@/app/api/mcp/route");

/** The list, asked from `url`, with extra headers; the answer's text (an SSE event). */
const listFrom = (url: string, headers: Record<string, string> = {}) =>
  POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-api-key": "s3cret-for-tests", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_mortgage_simulations", arguments: {} } }),
    }),
  ).then((r) => r.text());

describe("security: the link given to Claude", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("never comes from the request's host, even without NEXTAUTH_URL", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    vi.stubEnv("NEXTAUTH_URL", "");
    const text = await listFrom("https://evil.example/api/mcp", { "x-forwarded-host": "evil.example", "x-forwarded-proto": "http" });
    expect(text).toContain('"link":"/mortgage/7"');
    expect(text).not.toContain("evil.example");
  });

  it("comes from NEXTAUTH_URL, whatever the request's host", async () => {
    vi.stubEnv("MCP_SECRET", "s3cret-for-tests");
    vi.stubEnv("NEXTAUTH_URL", "https://app.example/");
    const text = await listFrom("https://evil.example/api/mcp", { "x-forwarded-host": "evil.example" });
    expect(text).toContain("https://app.example/mortgage/7");
    expect(text).not.toContain("evil.example");
  });
});
