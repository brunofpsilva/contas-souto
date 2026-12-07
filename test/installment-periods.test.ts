// The installment as periods, campaigns, money paid back and the clawback: in the form, through the
// connector and when a change is put together with what is saved. Made-up figures.
import { describe, expect, it } from "vitest";
import type { MortgageOffer } from "@/db/schema";
import { messagesFor } from "@/i18n/config";
import { cleanSources, mergeUpdate, offerChecks, offerInputSchema, OWN_PERIODS, savedAsInput, toOfferValues, type OfferInput } from "@/lib/connector";
import { resolveOffer } from "@/lib/mortgage";
import { EMPTY_OFFER, readOfferForm, validateOffer, type OfferValues } from "@/lib/offer-validation";

const t = messagesFor("pt");
const v = t.validation;

/** A mixed rate typed in the form: 3 fixed years, then Euribor + spread. */
const form = (fields: Partial<OfferValues> = {}): OfferValues => ({
  ...EMPTY_OFFER,
  bank: "Banco A",
  amount: "239 200",
  term: "40",
  rateType: "mixed",
  fixedYears: "3",
  fixedRate: "3,5",
  tan: "3,5",
  indexValue: "2,787",
  spread: "0,65",
  periods: [
    { from: "1", to: "36", rate: "3,5", amount: "926,64", label: "" },
    { from: "37", to: "480", rate: "3,437", amount: "918,12", label: "" },
  ],
  ...fields,
});

describe("the form: periods, campaigns, money paid back, clawback", () => {
  it("reads the rows in the order of N", () => {
    const values = readOfferForm([
      ["period.1.from", "37"],
      ["period.1.to", "480"],
      ["period.0.from", "1"],
      ["period.0.to", "36"],
      ["period.0.amount", "926,64"],
      ["discount.0.from", "1"],
      ["discount.0.to", "24"],
      ["discount.0.rateDiscount", "0,65"],
      ["discount.0.label", "Spread zero"],
      ["credit.0.from", "1"],
      ["credit.0.to", "36"],
      ["credit.0.amount", "40,67"],
      ["credit.0.label", "Seguro de vida"],
      ["credit.0.unknown", "x"],
      ["clawbackUntil", "60"],
      ["clawbackText", "Devolve as campanhas"],
    ]);
    expect(values.periods).toEqual([
      { from: "1", to: "36", rate: "", amount: "926,64", label: "" },
      { from: "37", to: "480", rate: "", amount: "", label: "" },
    ]);
    expect(values.discounts).toEqual([{ from: "1", to: "24", amount: "", rateDiscount: "0,65", label: "Spread zero" }]);
    expect(values.credits).toEqual([{ from: "1", to: "36", amount: "40,67", label: "Seguro de vida" }]);
    expect([values.clawbackUntil, values.clawbackText]).toEqual(["60", "Devolve as campanhas"]);
  });

  it("saves the periods and keeps the old fields in step", () => {
    const r = validateOffer(
      form({
        insuranceMonthly: "64,49",
        discounts: [{ from: "1", to: "24", amount: "", rateDiscount: "0,65", label: "Spread zero" }],
        credits: [{ from: "1", to: "36", amount: "40,67", label: "Seguro de vida zero" }],
        clawbackUntil: "60",
        clawbackText: "Devolve as campanhas se sair até ao 5.º ano",
      }),
      t,
    );
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.offer.installmentPeriods).toEqual([
      { fromMonth: 1, toMonth: 36, rate: 3.5, amount: 926.64 },
      { fromMonth: 37, toMonth: 480, rate: 3.437, amount: 918.12 },
    ]);
    expect([r.offer.installment, r.offer.installmentAfter]).toEqual([926.64, 918.12]);
    expect(r.offer.installmentDiscounts).toEqual([{ fromMonth: 1, toMonth: 24, amount: null, rateDiscount: 0.65, label: "Spread zero" }]);
    expect(r.offer.monthlyCredits).toEqual([{ fromMonth: 1, toMonth: 36, amount: 40.67, label: "Seguro de vida zero" }]);
    expect(r.offer.clawback).toEqual({ untilMonth: 60, description: "Devolve as campanhas se sair até ao 5.º ano" });
    expect(resolveOffer(r.offer, null).perMonth).toBe(820.89);
  });

  it.each([
    ["a gap", [{ from: "1", to: "30" }, { from: "37", to: "480" }], v.periodsCoverage(480)],
    ["an overlap", [{ from: "1", to: "40" }, { from: "37", to: "480" }], v.periodsCoverage(480)],
    ["short of the term", [{ from: "1", to: "36" }, { from: "37", to: "400" }], v.periodsCoverage(480)],
    ["a mixed rate in one period", [{ from: "1", to: "480" }], v.periodsCount],
    ["not where the fixed years end", [{ from: "1", to: "24" }, { from: "25", to: "480" }], v.periodsFixedYears(3)],
  ])("refuses periods with %s", (_, rows, error) => {
    const r = validateOffer(form({ periods: rows.map((p) => ({ ...p, rate: "", amount: "", label: "" })) }), t);
    expect(r).toEqual({ ok: false, errors: { periods: error } });
  });

  it("refuses a fixed rate in two periods, and months past the term", () => {
    const fixed = form({ rateType: "fixed", periods: [{ from: "1", to: "36", rate: "", amount: "", label: "" }, { from: "37", to: "480", rate: "", amount: "", label: "" }] });
    expect(validateOffer(fixed, t)).toEqual({ ok: false, errors: { periods: v.periodsCount } });
    const past = form({ periods: [{ from: "1", to: "36", rate: "", amount: "", label: "" }, { from: "37", to: "481", rate: "", amount: "", label: "" }] });
    expect(validateOffer(past, t)).toEqual({ ok: false, errors: { "period.1": v.monthsInvalid(480) } });
  });

  it("refuses a discount without its amount or points, money paid back without its amount, a clawback without its clause", () => {
    const r = validateOffer(
      form({
        discounts: [{ from: "1", to: "24", amount: "", rateDiscount: "", label: "Spread zero" }],
        credits: [{ from: "1", to: "36", amount: "", label: "Seguro" }],
        clawbackUntil: "60",
      }),
      t,
    );
    expect(r).toEqual({ ok: false, errors: { "discount.0": v.discountRequired, "credit.0": v.amountNotNumber, clawbackText: v.clawbackTextRequired } });
    expect(validateOffer(form({ clawbackUntil: "500", clawbackText: "x" }), t)).toEqual({ ok: false, errors: { clawbackUntil: v.monthsInvalid(480) } });
  });

  it("without rows, the two installment fields become the periods, as the migration did", () => {
    const r = validateOffer(form({ periods: [], installment: "926,64", installmentAfter: "918,12" }), t);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.offer.installmentPeriods).toEqual([
      { fromMonth: 1, toMonth: 36, rate: null, amount: 926.64 },
      { fromMonth: 37, toMonth: 480, rate: null, amount: 918.12 },
    ]);
  });

  it("a mixed rate in one period asks for its fixed years", () => {
    const r = validateOffer(form({ fixedYears: "", periods: [{ from: "1", to: "480", rate: "", amount: "", label: "" }] }), t);
    expect(r).toEqual({ ok: false, errors: { fixedYears: v.fixedYearsRequired } });
  });

  it("a mixed rate without its fixed years takes them from the first period", () => {
    const r = validateOffer(form({ fixedYears: "" }), t);
    expect(r.ok && r.offer.fixedYears).toBe(3);
  });
});

// The connector: a mixed rate with a campaign, as Claude reads it from a document.
const CAMPAIGN: OfferInput = {
  bank: "Banco A",
  amount: 239200,
  termMonths: 480,
  rateType: "mixed",
  rateIndex: "euribor_3m",
  indexValue: 2.787,
  spread: 0.65,
  fixedRate: 3.5,
  fixedYears: 3,
  insuranceMonthly: 64.49,
  installmentPeriods: [
    { fromMonth: 1, toMonth: 36, rate: 3.5, amount: 926.64 },
    { fromMonth: 37, toMonth: 480, rate: 3.437, amount: 918.12 },
  ],
  installmentDiscounts: [{ fromMonth: 1, toMonth: 24, rateDiscount: 0.65, label: "Spread zero" }],
  monthlyCredits: [{ fromMonth: 1, toMonth: 36, amount: 40.67, label: "Seguro de vida zero" }],
  clawback: { untilMonth: 60, description: "Devolve as campanhas se amortizar ou transferir até ao 5.º ano" },
  sources: { installmentDiscounts: "Spread zero nos primeiros 2 anos", "installmentPeriods.1": "Prestação a partir do 37.º mês: 918,12 €" },
};

describe("the connector: periods and campaigns", () => {
  it("takes them, and the app's maths confirms the bank's installments", () => {
    const input = offerInputSchema.parse(CAMPAIGN);
    const r = validateOffer(toOfferValues(input), t);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const resolved = resolveOffer(r.offer, null);
    expect(resolved.perMonth).toBe(820.89);
    expect(offerChecks(resolved).differs).toEqual([]);
    expect(offerChecks(resolved).calculated).toContainEqual({ field: "installmentDiscounts.0.amount", value: 129.57 });
  });

  it("takes the lists and objects as JSON text too, from a chat with an older copy of the tool", () => {
    const fields = ["installmentPeriods", "installmentDiscounts", "monthlyCredits", "clawback", "sources"] as const;
    const asText = { ...CAMPAIGN, ...Object.fromEntries(fields.map((f) => [f, JSON.stringify(CAMPAIGN[f])])) };
    expect(offerInputSchema.parse(asText)).toEqual(offerInputSchema.parse(CAMPAIGN));
    // Text that isn't the field's JSON is still refused.
    expect(offerInputSchema.safeParse({ ...CAMPAIGN, installmentDiscounts: "spread zero" }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...CAMPAIGN, clawback: "[]" }).success).toBe(false);
  });

  it("an installment that doesn't match is kept, with the app's beside it", () => {
    const input = offerInputSchema.parse({ ...CAMPAIGN, installmentPeriods: [CAMPAIGN.installmentPeriods![0], { fromMonth: 37, toMonth: 480, rate: 3.437, amount: 920 }] });
    const r = validateOffer(toOfferValues(input), t);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(offerChecks(resolveOffer(r.offer, null)).differs).toEqual([{ field: "installmentPeriods.1.amount", bank: 920, app: 918.12 }]);
  });

  it("an old client's installment fields become periods", () => {
    const old = offerInputSchema.parse({ ...CAMPAIGN, installmentPeriods: undefined, installmentDiscounts: undefined, installment: 926.64, installmentAfter: 918.12 });
    const r = validateOffer(toOfferValues(old), t);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.offer.installmentPeriods.map((p) => [p.fromMonth, p.toMonth, p.amount])).toEqual([
      [1, 36, 926.64],
      [37, 480, 918.12],
    ]);
  });

  it("refuses a discount without amount or points, and a label too long", () => {
    expect(offerInputSchema.safeParse({ ...CAMPAIGN, installmentDiscounts: [{ fromMonth: 1, toMonth: 24, label: "x".repeat(121), rateDiscount: 0.5 }] }).success).toBe(false);
    const r = validateOffer(toOfferValues(offerInputSchema.parse({ ...CAMPAIGN, installmentDiscounts: [{ fromMonth: 1, toMonth: 24, label: "Campanha" }] })), t);
    expect(r).toEqual({ ok: false, errors: { "discount.0": v.discountRequired } });
  });

  it("keeps a source for each row, by the form's names", () => {
    expect(cleanSources(CAMPAIGN.sources)).toEqual({ discounts: "Spread zero nos primeiros 2 anos", "periods.1": "Prestação a partir do 37.º mês: 918,12 €" });
    expect(cleanSources({ "installmentPeriods.99": "x", "installmentPeriods.x": "x", "perks.0": "x", "constructor.0": "x" })).toBeNull();
  });
});

const SAVED = {
  id: 7,
  bank: "Banco A",
  origin: "",
  status: "active",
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
  installment: 800,
  installmentAfter: 820,
  installmentPeriods: [
    { fromMonth: 1, toMonth: 36, rate: null, amount: 800 },
    { fromMonth: 37, toMonth: 480, rate: null, amount: 820 },
  ],
  installmentDiscounts: [],
  monthlyCredits: [],
  clawback: null,
  insuranceMonthly: 50,
  otherMonthly: null,
  mtic: null,
  upfrontCosts: [],
  conditions: [],
  legacyConditions: [],
  perks: [],
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: null,
  sources: { "periods.0": "Prestação: 800 €", periods: "Plano", spread: "Spread: 0,65%" },
  documentText: null,
  note: "",
  createdBy: null,
  createdAt: new Date("2026-11-13T09:00:00Z"),
  updatedBy: null,
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  claudeEditedAt: null,
} satisfies MortgageOffer;

describe("a change with the old fields", () => {
  it("makes the periods again from them when the saved ones are just those, and forgets their sources", () => {
    const { input, sources, error } = mergeUpdate(SAVED, { id: 7, installment: 810 });
    expect(error).toBeUndefined();
    expect(input.installmentPeriods).toBeNull();
    expect(sources).toEqual({ spread: "Spread: 0,65%" });
    const r = validateOffer(toOfferValues(input), t);
    expect(r.ok && r.offer.installmentPeriods.map((p) => p.amount)).toEqual([810, 820]);
  });

  it("refuses them on periods of their own, which would be lost", () => {
    const own = { ...SAVED, installmentPeriods: [{ ...SAVED.installmentPeriods[0], rate: 2.5 }, SAVED.installmentPeriods[1]] };
    expect(mergeUpdate(own, { id: 7, termMonths: 420 }).error).toBe(OWN_PERIODS);
    // With the periods, it goes through; a change that leaves the old fields as they are, too.
    expect(mergeUpdate(own, { id: 7, termMonths: 420, installmentPeriods: [{ fromMonth: 1, toMonth: 420, rate: 2.9, amount: null }] }).error).toBeUndefined();
    expect(mergeUpdate(own, { id: 7, installment: 800, spread: 0.6 }).error).toBeUndefined();
  });

  it("a row saved before the periods reads as its two fields", () => {
    expect(savedAsInput({ ...SAVED, installmentPeriods: [] }).installmentPeriods).toEqual(SAVED.installmentPeriods);
  });
});
