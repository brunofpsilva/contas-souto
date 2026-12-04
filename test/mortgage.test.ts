import { describe, expect, test } from "vitest";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { formatPercent } from "@/lib/format";
import { isExpired, monthlyCost, rateSummary, sortOffers } from "@/lib/mortgage";
import { EMPTY_OFFER, readOfferForm, validateHousePurchase, validateOffer, type OfferValues } from "@/lib/offer-validation";
import { routeOf } from "@/lib/routes";
import { parseAmount, parsePercent } from "@/lib/validation";

const offer = (fields: Partial<OfferValues>): OfferValues => ({
  ...EMPTY_OFFER,
  bank: "Banco A",
  amount: "180 000",
  term: "35",
  installment: "812,40",
  ...fields,
});

describe("parsePercent", () => {
  test.each([
    ["0,85", 0.85],
    ["0.85", 0.85],
    ["3.250", 3.25],
    ["3,250 %", 3.25],
    ["0,875", 0.875],
    ["-0,3", -0.3],
    ["2,5%", 2.5],
    [3.9999, 4],
  ])("%s -> %s", (input, expected) => {
    expect(parsePercent(input)).toBe(expected);
  });

  test.each(["", "abc", "1,2,3", "%"])("invalid: %s", (input) => {
    expect(parsePercent(input)).toBeNull();
  });

  test("amounts still read a lone dot with 3 digits as thousands", () => {
    expect(parseAmount("1.234")).toBe(1234);
  });
});

describe("readOfferForm", () => {
  test("reads the fields and the rows in the order of N", () => {
    const v = readOfferForm([
      ["bank", "Banco A"],
      ["cost.1.name", "Avaliação"],
      ["cost.1.amount", "300"],
      ["cost.0.name", "Imposto do selo"],
      ["cost.0.amount", "1 080"],
      ["condition.1", "Cartão"],
      ["condition.0", "Ordenado"],
      ["unknown", "x"],
    ]);
    expect(v.bank).toBe("Banco A");
    expect(v.costs).toEqual([
      { name: "Imposto do selo", amount: "1 080" },
      { name: "Avaliação", amount: "300" },
    ]);
    expect(v.conditions).toEqual(["Ordenado", "Cartão"]);
    expect(v).not.toHaveProperty("unknown");
  });
});

describe("validateOffer", () => {
  test("a variable offer with only the required fields", () => {
    const r = validateOffer(offer({}), pt);
    expect(r).toEqual({
      ok: true,
      offer: expect.objectContaining({
        bank: "Banco A",
        phase: "simulation",
        amount: 180000,
        termMonths: 420,
        rateType: "variable",
        rateIndex: "euribor_12m",
        spread: null,
        fixedRate: null,
        installment: 812.4,
        upfrontCosts: [],
        conditions: [],
      }),
    });
  });

  test("the term in months stays in months", () => {
    const r = validateOffer(offer({ term: "400", termUnit: "months" }), pt);
    expect(r.ok && r.offer.termMonths).toBe(400);
  });

  test("required fields and their messages", () => {
    const r = validateOffer({ ...EMPTY_OFFER }, pt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.bank).toBe(pt.validation.bankRequired);
    expect(r.errors.amount).toBe(pt.validation.amountNotNumber);
    expect(r.errors.term).toBe(pt.validation.termInvalid(50));
    expect(r.errors.installment).toBe(pt.validation.amountNotNumber);
  });

  test.each([
    [{ amount: "0" }, "amount", pt.validation.amountPositive],
    [{ term: "51" }, "term", pt.validation.termInvalid(50)],
    [{ term: "2,5" }, "term", pt.validation.termInvalid(50)],
    [{ spread: "45" }, "spread", pt.validation.rateInvalid(0)],
    [{ spread: "-1" }, "spread", pt.validation.rateInvalid(0)],
    [{ validUntil: "2026-02-30" }, "validUntil", pt.validation.dateInvalid],
    [{ installment: "-5" }, "installment", pt.validation.amountNegative],
  ])("%o -> error on %s", (fields, key, message) => {
    const r = validateOffer(offer(fields), pt);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[key]).toBe(message);
  });

  test("a negative Euribor is accepted", () => {
    const r = validateOffer(offer({ indexValue: "-0,25" }), pt);
    expect(r.ok && r.offer.indexValue).toBe(-0.25);
  });

  test("fields that don't apply to the rate type are cleared", () => {
    const fixed = validateOffer(offer({ rateType: "fixed", spread: "0,85", indexValue: "2,4", fixedRate: "3,1", fixedYears: "5", installmentAfter: "900" }), pt);
    expect(fixed).toMatchObject({ ok: true, offer: { rateIndex: null, spread: null, indexValue: null, fixedRate: 3.1, fixedYears: null, installmentAfter: null } });
    const variable = validateOffer(offer({ fixedRate: "3,1", spread: "0,85" }), pt);
    expect(variable).toMatchObject({ ok: true, offer: { fixedRate: null, spread: 0.85 } });
  });

  test("a mixed rate keeps its fixed years only inside the term", () => {
    const ok = validateOffer(offer({ rateType: "mixed", fixedYears: "5", fixedRate: "2,9", spread: "0,9", installmentAfter: "850" }), pt);
    expect(ok).toMatchObject({ ok: true, offer: { fixedYears: 5, fixedRate: 2.9, spread: 0.9, installmentAfter: 850 } });
    const tooLong = validateOffer(offer({ rateType: "mixed", fixedYears: "35" }), pt);
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.errors.fixedYears).toBe(pt.validation.fixedYearsInvalid);
  });

  test("rows: empty ones are ignored, half-filled ones are errors", () => {
    const r = validateOffer(
      offer({
        costs: [
          { name: "Imposto do selo", amount: "1 080" },
          { name: "", amount: "" },
          { name: "", amount: "300" },
        ],
        conditions: ["  Domiciliar  o ordenado ", ""],
      }),
      pt,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ "cost.2": pt.validation.costNameRequired });

    const fixed = validateOffer(offer({ costs: [{ name: "Imposto do selo", amount: "1 080" }], conditions: ["  Domiciliar  o ordenado ", ""] }), pt);
    expect(fixed).toMatchObject({ ok: true, offer: { upfrontCosts: [{ name: "Imposto do selo", amount: 1080 }], conditions: ["Domiciliar o ordenado"] } });
  });

  test("messages follow the language", () => {
    const r = validateOffer({ ...EMPTY_OFFER }, en);
    expect(!r.ok && r.errors.bank).toBe(en.validation.bankRequired);
  });
});

describe("validateHousePurchase", () => {
  test("all empty is allowed", () => {
    expect(validateHousePurchase({ housePrice: "", depositPaid: "", referenceEuribor: "" }, pt)).toEqual({
      ok: true,
      purchase: { housePrice: null, depositPaid: null, referenceEuribor: null },
    });
  });

  test("reads euros and a percentage", () => {
    expect(validateHousePurchase({ housePrice: "250 000", depositPaid: "25.000", referenceEuribor: "2,45" }, pt)).toEqual({
      ok: true,
      purchase: { housePrice: 250000, depositPaid: 25000, referenceEuribor: 2.45 },
    });
  });

  test("the deposit can't be more than the price", () => {
    expect(validateHousePurchase({ housePrice: "100", depositPaid: "200", referenceEuribor: "" }, pt)).toEqual({
      ok: false,
      errors: { depositPaid: pt.validation.depositOverPrice },
    });
  });
});

const row = (bank: string, installment: number, status: "review" | "active" | "chosen" | "rejected" | "archived" = "active", insurance: number | null = null) => ({
  bank,
  status,
  installment,
  insuranceMonthly: insurance,
  otherMonthly: null,
});

describe("offers", () => {
  test("monthly cost adds insurance and other costs", () => {
    expect(monthlyCost({ installment: 812.4, insuranceMonthly: 30.25, otherMonthly: 3.5 })).toBe(846.15);
    expect(monthlyCost({ installment: 800, insuranceMonthly: null, otherMonthly: null })).toBe(800);
  });

  test("to review first, then cheapest per month, rejected and archived last", () => {
    const list = sortOffers([row("C", 900, "rejected"), row("B", 800, "active", 50), row("A", 840), row("D", 700, "review"), row("E", 600, "archived")]);
    expect(list.map((o) => o.bank)).toEqual(["D", "A", "B", "C", "E"]);
  });

  test("rate summary", () => {
    expect(rateSummary(pt, { rateType: "variable", rateIndex: "euribor_12m", fixedYears: null })).toBe("Variável 12M");
    expect(rateSummary(pt, { rateType: "mixed", rateIndex: "euribor_6m", fixedYears: 5 })).toBe("Mista 5 anos");
    expect(rateSummary(en, { rateType: "fixed", rateIndex: null, fixedYears: null })).toBe("Fixed");
  });

  test("expired only after the validity date", () => {
    expect(isExpired({ validUntil: "2026-12-04" }, "2026-12-04")).toBe(false);
    expect(isExpired({ validUntil: "2026-12-03" }, "2026-12-04")).toBe(true);
    expect(isExpired({ validUntil: null }, "2026-12-04")).toBe(false);
  });

  test("percent format", () => {
    expect(formatPercent(pt, 3.95)).toBe("3,95 %");
    expect(formatPercent(pt, 0.875)).toBe("0,875 %");
    expect(formatPercent(en, 3.95)).toBe("3.95%");
    expect(formatPercent(pt, -0.25)).toBe("−0,25 %");
    expect(formatPercent(pt, null)).toBe("—");
  });

  test("the mortgage pages hang from Home", () => {
    expect(routeOf("/mortgage")).toMatchObject({ title: "mortgage", tab: "/", parent: "/" });
    expect(routeOf("/mortgage/new")).toMatchObject({ title: "newOffer", parent: "/mortgage" });
    expect(routeOf("/mortgage/12")).toMatchObject({ title: "editOffer", parent: "/mortgage" });
  });
});
