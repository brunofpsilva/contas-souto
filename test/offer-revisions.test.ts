import { describe, expect, it } from "vitest";
import type { MortgageOffer } from "@/db/schema";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { revisionBefore, undoRevision } from "@/lib/offer-revisions";

const EDITED = new Date("2026-12-01T10:00:00.123Z");

// Made-up: a simulation as Claude's change found it, with every kind of column a change writes.
const SAVED: MortgageOffer = {
  id: 3,
  bank: "Banco A",
  origin: "",
  status: "chosen",
  source: "claude",
  receivedOn: null,
  validUntil: "2027-01-31",
  amount: 200000,
  termMonths: 480,
  rateType: "mixed",
  rateIndex: "euribor_6m",
  indexValue: 2.412,
  spread: 0.65,
  fixedRate: 2.9,
  referenceEuribor: 2.4,
  fixedYears: 3,
  tan: 2.9,
  taeg: null,
  installment: 810.12,
  installmentAfter: null,
  insuranceMonthly: 50,
  otherMonthly: null,
  mtic: 420000,
  upfrontCosts: [{ name: "Avaliação", amount: 300 }],
  conditions: [{ kind: "salary", detail: "", required: false, rateIncrease: 0.2 }],
  legacyConditions: [],
  perks: [],
  installmentPeriods: [],
  installmentDiscounts: [{ fromMonth: 1, toMonth: 24, amount: null, rateDiscount: 0.65, label: "Spread zero" }],
  monthlyCredits: [],
  clawback: { untilMonth: 36, description: "Devolve as campanhas." },
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: 0,
  sources: { spread: "Spread: 0,65%" },
  documentText: "FINE\nSpread: 0,65%",
  note: "",
  createdBy: null,
  createdAt: new Date("2026-11-13T09:00:00Z"),
  updatedBy: null,
  updatedAt: new Date("2026-11-20T09:00:00Z"),
  claudeEditedAt: new Date("2026-11-20T09:00:00Z"),
};

/** A revision as the database gives it back: `before` through jsonb (JSON text). */
function revision(saved: MortgageOffer, undoneAt: Date | null = null) {
  return { before: JSON.parse(JSON.stringify(revisionBefore(saved))), createdAt: EDITED, undoneAt };
}

describe("undoing Claude's change to a simulation", () => {
  it("writes back the exact values before it, the mark of Claude's change before it included", () => {
    const undo = undoRevision(revision(SAVED), EDITED);
    expect(undo.ok).toBe(true);
    const { id: _id, status: _s, source: _src, createdBy: _cb, createdAt: _ca, updatedBy: _ub, updatedAt: _ua, legacyConditions: _lc, ...columns } = SAVED;
    expect(undo.ok && undo.values).toEqual(columns);
  });

  it("clears the mark when it was Claude's first change", () => {
    const undo = undoRevision(revision({ ...SAVED, claudeEditedAt: null }), EDITED);
    expect(undo.ok && undo.values.claudeEditedAt).toBeNull();
  });

  it("is refused when the simulation changed after it", () => {
    expect(undoRevision(revision(SAVED), new Date(EDITED.getTime() + 1))).toEqual({ ok: false, reason: "changed" });
  });

  it("has a name on screen for every field a change can touch, in both languages", () => {
    // `changed` holds the form's fields (columns) and the transcription; never the Euribor, the sources or the mark.
    const { referenceEuribor: _r, sources: _so, claudeEditedAt: _c, ...fields } = revisionBefore(SAVED);
    for (const t of [pt, en]) expect(Object.keys(t.mortgage.fieldNames).sort()).toEqual(Object.keys(fields).sort());
  });

  it("is refused a second time", () => {
    expect(undoRevision(revision(SAVED, new Date("2026-12-02T08:00:00Z")), EDITED)).toEqual({ ok: false, reason: "undone" });
  });
});
