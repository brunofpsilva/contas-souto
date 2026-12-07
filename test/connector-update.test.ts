import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MortgageOffer } from "@/db/schema";

// No database: one made-up simulation, read through `getOffer`, and a transaction that records what it writes.
const store = vi.hoisted(() => ({
  saved: null as MortgageOffer | null,
  /** What the locked row says when the change is saved. */
  lockedAt: null as Date | null,
  writes: [] as Record<string, unknown>[],
  /** The revisions inserted, to undo a change. */
  revisions: [] as Record<string, unknown>[],
  /** The files attached to simulation 3. */
  files: [] as { id: number; offerId: number; name: string; type: string; data: Buffer; createdBy: null; createdAt: Date }[],
}));

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: async () => (store.lockedAt ? [{ updatedAt: store.lockedAt }] : []) }) }) }),
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        returning: async () => [{ id: store.revisions.push(values) }],
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          store.writes.push(values);
        },
      }),
    }),
  };
  return { schema, db: { transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
vi.mock("@/lib/data", () => ({
  getOffer: async (id: number) => (store.saved && id === store.saved.id ? store.saved : null),
  getSettings: async () => ({ housePrice: 250000, depositPaid: 25000, youngBuyerShare: 1 }),
  listBanks: async () => ["Banco A"],
  listOrigins: async () => ["Banco", "Intermediário X"],
  listOffers: async () => (store.saved ? [store.saved] : []),
  countOfferDocuments: async () => new Map([[3, store.files.length]]),
  listOfferDocuments: async (id: number) => (id === 3 ? store.files.map(({ data, ...f }) => ({ ...f, size: data.length })) : []),
  getOfferDocument: async (offerId: number, id: number) => {
    const f = offerId === 3 && store.files.find((x) => x.id === id);
    return f ? { ...f, size: f.data.length } : null;
  },
}));
vi.mock("@/lib/euribor-store", () => ({
  getEuriborHistory: async () => ({}),
  simulationEuribor: async (v: { receivedOn: string }) => ({ receivedOn: v.receivedOn || "2026-12-06", euribor: 2.4 }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { connectorServer } = await import("@/lib/connector-server");
const { changedFields, mergeUpdate, offerUpdateSchema, savedAsInput } = await import("@/lib/connector");

const UPDATED = new Date("2026-12-01T10:00:00.123Z");
const SAVED: MortgageOffer = {
  id: 3,
  bank: "Banco A",
  origin: "Banco",
  status: "chosen",
  source: "claude",
  receivedOn: "2026-11-13",
  validUntil: null,
  amount: 200000,
  termMonths: 480,
  rateType: "mixed",
  rateIndex: "euribor_6m",
  indexValue: null,
  spread: 0.65,
  fixedRate: 2.9,
  referenceEuribor: 2.4,
  fixedYears: 3,
  tan: 2.9,
  taeg: null,
  installment: null,
  installmentAfter: null,
  insuranceMonthly: 50,
  otherMonthly: null,
  mtic: 420000,
  upfrontCosts: [{ name: "Avaliação", amount: 300 }],
  conditions: [{ kind: "salary", detail: "", required: false, rateIncrease: 0.2 }],
  legacyConditions: [],
  perks: [],
  // Saved by the version before the periods: they come from the two installment fields.
  installmentPeriods: [],
  installmentDiscounts: [],
  monthlyCredits: [],
  clawback: null,
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: null,
  sources: { spread: "Spread: 0,65%", mtic: "MTIC: 420 000 €", term: "Prazo: 40 anos" },
  documentText: "FINE\nSpread: 0,65%",
  note: "",
  createdBy: null,
  createdAt: new Date("2026-11-13T09:00:00Z"),
  updatedBy: "ana@example.com",
  updatedAt: UPDATED,
  claudeEditedAt: null,
};

/** Calls the tool `name` with `args`; the answer as it comes. */
async function call(name: string, args: Record<string, unknown>) {
  const handler = createMcpHandler(() => connectorServer("https://app.example"));
  const res = await handler.fetch(
    new Request("https://app.example/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(data ? data.slice(6) : text).result as { isError?: boolean; content: { type: string; text?: string; data?: string; mimeType?: string }[] };
}

/** Calls `update_mortgage_simulation` with `args`; the tool's answer. */
async function update(args: Record<string, unknown>) {
  const handler = createMcpHandler(() => connectorServer("https://app.example"));
  const res = await handler.fetch(
    new Request("https://app.example/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_mortgage_simulation", arguments: args } }),
    }),
  );
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  const json = JSON.parse(data ? data.slice(6) : text);
  return { isError: Boolean(json.result?.isError), body: JSON.parse(json.result.content[0].text) as Record<string, unknown> };
}

beforeEach(() => {
  store.saved = structuredClone(SAVED);
  store.lockedAt = new Date(UPDATED);
  store.writes = [];
  store.revisions = [];
  store.files = [];
});

describe("connector: putting a change together with what is saved", () => {
  it("replaces what is sent, empties what is null and keeps the rest; the sources of what changed go", () => {
    const { input, sources } = mergeUpdate(SAVED, { id: 3, spread: 0.6, mtic: null, sources: { spread: "Spread: 0,60%" } });
    expect(input).toMatchObject({ bank: "Banco A", spread: 0.6, mtic: null, fixedRate: 2.9, conditions: SAVED.conditions, upfrontCosts: SAVED.upfrontCosts });
    expect(sources).toEqual({ spread: "Spread: 0,60%", term: "Prazo: 40 anos" });
  });

  it("can't empty the bank, the amount, the term or the rate type", () => {
    for (const field of ["bank", "amount", "termMonths", "rateType"]) {
      expect(offerUpdateSchema.safeParse({ id: 3, [field]: null }).success).toBe(false);
    }
    expect(offerUpdateSchema.safeParse({ id: 3 }).success).toBe(true);
    expect(offerUpdateSchema.safeParse({ spread: 0.5 }).success).toBe(false);
  });

  it("names the fields that changed, whatever the order of the keys", () => {
    const before = savedAsInput(SAVED);
    const after = { ...before, conditions: [{ rateIncrease: 0.2, required: false, detail: "", kind: "salary" as const }], spread: 0.6 };
    expect(changedFields(before, after as never)).toEqual(["spread"]);
  });
});

describe("connector: update_mortgage_simulation", () => {
  it("saves the change at once, keeping the status, as changed by Claude", async () => {
    const { isError, body } = await update({
      id: 3,
      spread: 0.6,
      perks: [{ text: "Cashback de 500 €", atDeed: 500 }],
      sources: { spread: "Spread: 0,60%" },
    });
    expect(isError).toBe(false);
    expect(body).toMatchObject({ saved: true, id: 3, status: "chosen", changed: ["spread", "perks"], link: "https://app.example/mortgage/3" });
    expect(body.inForecast).toBeTruthy();
    expect(store.writes).toHaveLength(1);
    const w = store.writes[0];
    expect(w).toMatchObject({
      bank: "Banco A",
      spread: 0.6,
      mtic: 420000,
      perks: [{ text: "Cashback de 500 €", atDeed: 500 }],
      conditions: SAVED.conditions,
      sources: { spread: "Spread: 0,60%", mtic: "MTIC: 420 000 €", term: "Prazo: 40 anos" },
      updatedBy: null,
    });
    expect(w).not.toHaveProperty("status");
    expect(w.claudeEditedAt).toBeInstanceOf(Date);
  });

  it("keeps the simulation as it was, once per change, at the moment it leaves", async () => {
    const { body } = await update({ id: 3, spread: 0.6, sources: { spread: "Spread: 0,60%" } });
    expect(body.revisionId).toBe(1);
    expect(store.revisions).toHaveLength(1);
    const r = store.revisions[0];
    const { id: _id, status: _s, source: _src, createdBy: _cb, createdAt: _ca, updatedBy: _ub, updatedAt: _ua, legacyConditions: _lc, ...columns } = SAVED;
    expect(r).toEqual({ offerId: 3, before: { ...columns, claudeEditedAt: null }, changed: ["spread"], source: "claude", createdAt: store.writes[0].updatedAt });
  });

  it("empties a field sent as null, and the app works it out again", async () => {
    const { body } = await update({ id: 3, mtic: null });
    expect(body).toMatchObject({ saved: true, changed: ["mtic"] });
    expect(store.writes[0]).toMatchObject({ mtic: null });
    expect((body.calculated as { field: string }[]).map((c) => c.field)).toContain("mtic");
  });

  it("writes nothing when nothing changes", async () => {
    const { body } = await update({ id: 3, spread: 0.65 });
    expect(body).toMatchObject({ saved: false, changed: [] });
    expect(store.writes).toHaveLength(0);
    expect(store.revisions).toHaveLength(0);
  });

  it("refuses what the form would refuse", async () => {
    // "Other" without saying what: the tool's fields allow it, the form doesn't.
    const { isError, body } = await update({ id: 3, conditions: [{ kind: "other", required: false }] });
    expect(isError).toBe(true);
    expect(body).toMatchObject({ saved: false, errors: { "condition.0": "Falta dizer qual é a condição." } });
    expect(store.writes).toHaveLength(0);
    expect(store.revisions).toHaveLength(0);
  });

  it("doesn't undo a change saved since it was read", async () => {
    store.lockedAt = new Date("2026-12-05T08:00:00Z");
    const { isError, body } = await update({ id: 3, spread: 0.6 });
    expect(isError).toBe(true);
    expect(body.saved).toBe(false);
    expect(store.writes).toHaveLength(0);
    expect(store.revisions).toHaveLength(0);
  });

  it("says so when the simulation isn't there", async () => {
    const { isError, body } = await update({ id: 99, spread: 0.6 });
    expect(isError).toBe(true);
    expect(body).toMatchObject({ saved: false });
    expect(store.writes).toHaveLength(0);
    expect(store.revisions).toHaveLength(0);
  });
});

describe("connector: where a simulation came from", () => {
  it("changes the origin (in the spelling already used) and the transcription, as any field", async () => {
    const { body } = await update({ id: 3, origin: "intermediário x", documentText: "FINE\r\nSpread: 0,60%\u202E", spread: 0.6 });
    expect(body).toMatchObject({ saved: true, changed: ["origin", "spread", "documentText"] });
    expect(store.writes[0]).toMatchObject({ origin: "Intermediário X", documentText: "FINE\nSpread: 0,60%" });
  });

  it("keeps the transcription when it isn't sent, and empties it with null", async () => {
    await update({ id: 3, spread: 0.6 });
    expect(store.writes[0]).toMatchObject({ documentText: "FINE\nSpread: 0,65%" });
    const { body } = await update({ id: 3, documentText: null });
    expect(body).toMatchObject({ saved: true, changed: ["documentText"] });
    expect(store.writes[1]).toMatchObject({ documentText: null });
  });

  it("writes nothing when the transcription sent is the one saved", async () => {
    const { body } = await update({ id: 3, documentText: "FINE\nSpread: 0,65%" });
    expect(body).toMatchObject({ saved: false, changed: [] });
  });

  it("reads them with the simulation: the origin, the transcription and the files, with their links", async () => {
    store.files = [{ id: 11, offerId: 3, name: "FINE.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.7"), createdBy: null, createdAt: new Date("2026-12-02T10:00:00Z") }];
    const r = await call("get_mortgage_simulation", { id: 3 });
    const body = JSON.parse(r.content[0].text!);
    expect(body.simulation.origin).toBe("Banco");
    expect(body.documentText).toBe("FINE\nSpread: 0,65%");
    expect(body.documents).toEqual([
      { documentId: 11, name: "FINE.pdf", type: "application/pdf", size: 8, attachedOn: "2026-12-02", link: "https://app.example/mortgage/3/documents/11" },
    ]);
  });

  it("lists them by bank, with how many files each has", async () => {
    store.files = [{ id: 11, offerId: 3, name: "print.png", type: "image/png", data: Buffer.from("x"), createdBy: null, createdAt: new Date() }];
    const r = await call("list_mortgage_simulations", {});
    const body = JSON.parse(r.content[0].text!);
    expect(body.simulations[0]).toMatchObject({ id: 3, origin: "Banco", documents: 1, hasTranscription: true });
    // One simulation: no best, so nothing to say about the Euribor.
    expect(body.euriborBreakEven).toBeNull();
  });
});

describe("connector: get_mortgage_simulation_document", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it("hands a print back as an image to read", async () => {
    store.files = [{ id: 12, offerId: 3, name: "print.png", type: "image/png", data: png, createdBy: null, createdAt: new Date() }];
    const r = await call("get_mortgage_simulation_document", { id: 3, documentId: 12 });
    expect(r.isError).toBeFalsy();
    expect(r.content[1]).toEqual({ type: "image", data: png.toString("base64"), mimeType: "image/png" });
    expect(JSON.parse(r.content[0].text!)).toMatchObject({ name: "print.png", link: "https://app.example/mortgage/3/documents/12" });
  });

  it("gives a PDF's link instead, for the user to attach it to the chat", async () => {
    store.files = [{ id: 13, offerId: 3, name: "FINE.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.7"), createdBy: null, createdAt: new Date() }];
    const r = await call("get_mortgage_simulation_document", { id: 3, documentId: 13 });
    expect(r.content).toHaveLength(1);
    const body = JSON.parse(r.content[0].text!);
    expect(body).toMatchObject({ link: "https://app.example/mortgage/3/documents/13" });
    expect(body.message).toMatch(/attach it to this chat/);
  });

  it("says so when the simulation has no such file", async () => {
    const r = await call("get_mortgage_simulation_document", { id: 3, documentId: 99 });
    expect(r.isError).toBe(true);
  });
});
