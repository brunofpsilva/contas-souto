import { describe, expect, test } from "vitest";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { euriborMonthFor, euriborOn, latestEuribor, parseEcbCsv, type EuriborHistory } from "@/lib/euribor";
import { formatPercent } from "@/lib/format";
import { purchaseTaxes } from "@/lib/house-taxes";
import {
  atDeed,
  firstYears,
  hasStampDuty,
  installmentWithEuribor,
  isExpired,
  offerEuribor,
  offerPhases,
  perMonth,
  rateSummary,
  resolveOffer,
  type OfferFigures,
} from "@/lib/mortgage";
import { annuity, aprc, balanceAfter, loanStampDuty } from "@/lib/mortgage-math";
import { EMPTY_CONDITION, EMPTY_OFFER, offerFigures, readOfferForm, validateHousePurchase, validateOffer, type OfferValues } from "@/lib/offer-validation";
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
      ["condition.1.kind", "card"],
      ["condition.1.required", "rate"],
      ["condition.1.rateIncrease", "0,1"],
      ["condition.0.kind", "salary"],
      ["condition.0.detail", "Dos dois"],
      ["condition.0.required", "loan"],
      // A form from before the conditions had a kind: the sentence is its detail.
      ["condition.2", "Subscrever um PPR"],
      ["perk.0.text", "Cashback"],
      ["perk.0.atDeed", "1 000"],
      ["unknown", "x"],
    ]);
    expect(v.bank).toBe("Banco A");
    expect(v.costs).toEqual([
      { name: "Imposto do selo", amount: "1 080" },
      { name: "Avaliação", amount: "300" },
    ]);
    expect(v.conditions).toEqual([
      { kind: "salary", detail: "Dos dois", required: "loan", rateIncrease: "" },
      { kind: "card", detail: "", required: "rate", rateIncrease: "0,1" },
      { kind: "", detail: "Subscrever um PPR", required: "", rateIncrease: "" },
    ]);
    expect(v.perks).toEqual([{ text: "Cashback", atDeed: "1 000" }]);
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
  });

  test("the installment can be left empty when the rate gives it", () => {
    const noRate = validateOffer(offer({ installment: "" }), pt, 2.45);
    expect(noRate).toEqual({ ok: false, errors: { installment: pt.validation.installmentOrRate } });
    const withSpread = validateOffer(offer({ installment: "", spread: "0,85" }), pt, 2.45);
    expect(withSpread).toMatchObject({ ok: true, offer: { installment: null, spread: 0.85, indexValue: null } });
    // Without the reference Euribor, the spread alone is not enough; the TAN is.
    expect(validateOffer(offer({ installment: "", spread: "0,85" }), pt).ok).toBe(false);
    expect(validateOffer(offer({ installment: "", tan: "3,3" }), pt).ok).toBe(true);
  });

  test.each([
    [{ amount: "0" }, "amount", pt.validation.amountPositive],
    [{ term: "51" }, "term", pt.validation.termInvalid(50)],
    [{ term: "2,5" }, "term", pt.validation.termInvalid(50)],
    [{ spread: "45" }, "spread", pt.validation.rateInvalid(0, 30)],
    [{ spread: "-1" }, "spread", pt.validation.rateInvalid(0, 30)],
    [{ rateType: "fixed", fixedRate: "3", earlyRepaymentFixed: "12" }, "earlyRepaymentFixed", pt.validation.rateInvalid(0, 10)],
    [{ validUntil: "2026-02-30" }, "validUntil", pt.validation.dateInvalid],
    [{ installment: "-5" }, "installment", pt.validation.amountPositive],
    [{ installment: "0" }, "installment", pt.validation.amountPositive],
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
        conditions: [{ ...EMPTY_CONDITION, kind: "salary", detail: "  dos  dois " }, { ...EMPTY_CONDITION }],
      }),
      pt,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ "cost.2": pt.validation.costNameRequired });

    const fixed = validateOffer(
      offer({ costs: [{ name: "Imposto do selo", amount: "1 080" }], conditions: [{ ...EMPTY_CONDITION, kind: "salary", detail: "  dos  dois " }, { ...EMPTY_CONDITION }] }),
      pt,
    );
    expect(fixed).toMatchObject({
      ok: true,
      offer: { upfrontCosts: [{ name: "Imposto do selo", amount: 1080 }], conditions: [{ kind: "salary", detail: "dos dois", required: false, rateIncrease: null }] },
    });
  });

  test("messages follow the language", () => {
    const r = validateOffer({ ...EMPTY_OFFER }, en);
    expect(!r.ok && r.errors.bank).toBe(en.validation.bankRequired);
  });
});

describe("validateHousePurchase", () => {
  test("all empty is allowed", () => {
    expect(validateHousePurchase({ housePrice: "", depositPaid: "" }, pt)).toEqual({
      ok: true,
      purchase: { housePrice: null, depositPaid: null, youngBuyerShare: 0 },
    });
  });

  test("reads euros", () => {
    expect(validateHousePurchase({ housePrice: "250 000", depositPaid: "25.000", youngBuyerShare: "0.5" }, pt)).toEqual({
      ok: true,
      purchase: { housePrice: 250000, depositPaid: 25000, youngBuyerShare: 0.5 },
    });
  });

  test("IMT Jovem: only none, half or all", () => {
    const share = (v: string) => {
      const r = validateHousePurchase({ housePrice: "", depositPaid: "", youngBuyerShare: v }, pt);
      return r.ok ? r.purchase.youngBuyerShare : null;
    };
    expect([share("0"), share("0.5"), share("1"), share("2"), share("")]).toEqual([0, 0.5, 1, 0, 0]);
  });

  test("the deposit can't be more than the price", () => {
    expect(validateHousePurchase({ housePrice: "100", depositPaid: "200" }, pt)).toEqual({
      ok: false,
      errors: { depositPaid: pt.validation.depositOverPrice },
    });
  });
});

describe("offers", () => {
  test("per month adds insurance and other costs", () => {
    expect(perMonth(812.4, { insuranceMonthly: 30.25, otherMonthly: 3.5 })).toBe(846.15);
    expect(perMonth(800, { insuranceMonthly: null, otherMonthly: null })).toBe(800);
    expect(perMonth(null, { insuranceMonthly: 30, otherMonthly: null })).toBeNull();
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
    expect(routeOf("/mortgage/12")).toMatchObject({ title: "offer", parent: "/mortgage" });
    // Editing goes back to the simulation it came from.
    expect(routeOf("/mortgage/12/edit")).toMatchObject({ title: "editOffer", tab: "/", parent: "/mortgage/12" });
    expect(routeOf("/mortgage/house")).toMatchObject({ title: "housePurchase", parent: "/mortgage" });
    expect(routeOf("/mortgage/compare")).toMatchObject({ title: "compareOffers", tab: "/", parent: "/mortgage" });
    expect(routeOf("/mortgage/house/edit").title).toBeNull();
  });
});

describe("mortgage maths", () => {
  test("installment by the French method", () => {
    expect(annuity(180000, 3.3, 420)).toBe(723.22);
    expect(annuity(180000, 3.1, 360)).toBe(768.63);
    expect(annuity(120000, 0, 120)).toBe(1000);
  });

  test("what is still owed", () => {
    expect(balanceAfter(180000, 2.9, 420, 0)).toBeCloseTo(180000, 6);
    expect(balanceAfter(180000, 2.9, 420, 420)).toBeCloseTo(0, 6);
    expect(balanceAfter(180000, 2.9, 420, 60)).toBeCloseTo(164025.66, 2);
    expect(balanceAfter(120000, 0, 120, 30)).toBe(90000);
  });

  test("stamp duty on the loan by term", () => {
    expect(loanStampDuty(180000, 420)).toBe(1080);
    expect(loanStampDuty(180000, 36)).toBe(900);
    expect(loanStampDuty(10000, 6)).toBe(24);
  });

  test("APRC: without costs it is the effective rate of the TAN", () => {
    expect(aprc(180000, Array(420).fill(723.22))).toBe(3.4);
    expect(aprc(180000 - 1080, Array(420).fill(723.22 + 30))).toBe(3.7);
    expect(aprc(0, [100])).toBeNull();
    expect(aprc(1000, [])).toBeNull();
  });
});

describe("purchase taxes", () => {
  test.each([
    [100000, 0, 0, 800],
    [150000, 0, 1008.98, 1200],
    [250000, 0, 7042.04, 2000],
    [330539, 0, 12679.77, 2644.31],
    [700000, 0, 42000, 5600],
    [2000000, 0, 150000, 16000],
    // IMT Jovem: nothing up to 330 539 €, 8 % and 0,8 % on the part above it up to 660 982 €.
    [250000, 1, 0, 0],
    [400000, 1, 5556.88, 555.69],
    [700000, 1, 42000, 5600],
    // Half the house (a couple where only one qualifies).
    [250000, 0.5, 3521.02, 1000],
  ])("%d € with %d IMT Jovem -> IMT %d, stamp duty %d", (price, share, imt, stampDuty) => {
    expect(purchaseTaxes(price, share)).toEqual({ imt, stampDuty });
  });
});

const figures = (fields: Partial<OfferFigures>): OfferFigures => ({
  amount: 180000,
  termMonths: 420,
  rateType: "variable",
  indexValue: null,
  spread: null,
  fixedRate: null,
  fixedYears: null,
  tan: null,
  taeg: null,
  installment: null,
  installmentAfter: null,
  insuranceMonthly: null,
  otherMonthly: null,
  mtic: null,
  upfrontCosts: [],
  perks: [],
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: null,
  ...fields,
});

describe("resolveOffer", () => {
  test("variable: everything from the spread and the reference Euribor", () => {
    const r = resolveOffer(figures({ spread: 0.85 }), 2.45);
    expect(r.indexValue).toEqual({ value: 2.45, calculated: true });
    expect(r.tan).toEqual({ value: 3.3, calculated: true });
    expect(r.installment).toEqual({ value: 723.22, calculated: true });
    expect(r.loanStampDuty).toBe(1080);
    expect(r.upfrontTotal).toBe(1080);
    expect(r.mtic).toEqual({ value: 304832.4, calculated: true });
    expect(r.taeg).toEqual({ value: 3.4, calculated: true });
  });

  test("variable: the Euribor and the spread from the TAN", () => {
    expect(resolveOffer(figures({ tan: 3.3, spread: 0.85 }), null).indexValue).toEqual({ value: 2.45, calculated: true });
    expect(resolveOffer(figures({ tan: 3.3, indexValue: 2.45 }), null).spread).toEqual({ value: 0.85, calculated: true });
    // Nothing to work the installment out from.
    expect(resolveOffer(figures({ spread: 0.85 }), null).installment).toEqual({ value: null, calculated: false });
  });

  test("the bank's figures win, with the app's when they differ", () => {
    const r = resolveOffer(figures({ indexValue: 2.45, spread: 0.85, tan: 3.5, installment: 812.4, taeg: 3.95 }), null);
    expect(r.tan).toEqual({ value: 3.5, calculated: false, expected: 3.3 });
    // The installment is checked against the bank's own TAN.
    expect(r.installment).toEqual({ value: 812.4, calculated: false, expected: annuity(180000, 3.5, 420) });
    // The installment is checked to the cent; the APRC within 0,2 points.
    const close = resolveOffer(figures({ indexValue: 2.45, spread: 0.85, installment: 723.23, insuranceMonthly: 30, taeg: 3.8 }), null);
    expect(close.installment).toEqual({ value: 723.23, calculated: false });
    expect(close.taeg).toEqual({ value: 3.8, calculated: false });
    const off = resolveOffer(figures({ indexValue: 2.45, spread: 0.85, installment: 724 }), null);
    expect(off.installment).toEqual({ value: 724, calculated: false, expected: 723.22 });
  });

  test("fixed: the TAN and the fixed rate stand for each other", () => {
    expect(resolveOffer(figures({ rateType: "fixed", tan: 3.1, termMonths: 360 }), 2.45)).toMatchObject({
      fixedRate: { value: 3.1, calculated: true },
      installment: { value: 768.63, calculated: true },
      indexValue: { value: null },
      installmentAfter: { value: null },
    });
  });

  test("mixed: after the fixed years, Euribor + spread on what is still owed", () => {
    const r = resolveOffer(figures({ rateType: "mixed", fixedRate: 2.9, fixedYears: 5, spread: 0.9 }), 2.45);
    expect(r.tan).toEqual({ value: 2.9, calculated: true });
    expect(r.tanAfter).toBe(3.35);
    expect(r.installment.value).toBe(682.72);
    expect(r.installmentAfter).toEqual({ value: 722.88, calculated: true });
    expect(r.mtic.value).toBe(Math.round((60 * 682.72 + 360 * 722.88 + 1080) * 100) / 100);
  });

  test("a cost row that is already the stamp duty", () => {
    expect(hasStampDuty([{ name: "Imposto do Selo" }])).toBe(true);
    expect(hasStampDuty([{ name: "IMPOSTO DE SELO s/ crédito" }])).toBe(true);
    expect(hasStampDuty([{ name: "Avaliação" }])).toBe(false);
    const r = resolveOffer(figures({ spread: 0.85, upfrontCosts: [{ name: "Imposto do selo", amount: 1080 }, { name: "Avaliação", amount: 250 }] }), 2.45);
    expect(r.loanStampDuty).toBeNull();
    expect(r.upfrontTotal).toBe(1330);
  });
});

describe("offer view", () => {
  const mixed = figures({ amount: 200000, termMonths: 480, rateType: "mixed", fixedYears: 5, fixedRate: 3, spread: 0.8, insuranceMonthly: 40, otherMonthly: 3 });
  const mixedR = resolveOffer(mixed, 2.5);
  const variable = figures({ spread: 0.85 });
  const variableR = resolveOffer(variable, 2.45);
  const fixed = figures({ rateType: "fixed", fixedRate: 3.2 });
  const fixedR = resolveOffer(fixed, null);

  test("phases: one on a variable or fixed rate, two on a mixed rate", () => {
    expect(offerPhases(variable, variableR)).toEqual([{ from: 1, to: 420, kind: "variable", rate: 3.3, installment: variableR.installment }]);
    expect(offerPhases(fixed, fixedR)).toEqual([{ from: 1, to: 420, kind: "fixed", rate: 3.2, installment: fixedR.installment }]);
    expect(offerPhases(mixed, mixedR)).toEqual([
      { from: 1, to: 60, kind: "fixed", rate: 3, installment: mixedR.installment },
      { from: 61, to: 480, kind: "variable", rate: 3.3, installment: mixedR.installmentAfter },
    ]);
    // Mixed without the fixed years: treated as fixed for the whole term, like resolveOffer.
    const noYears = figures({ rateType: "mixed", fixedRate: 3 });
    expect(offerPhases(noYears, resolveOffer(noYears, 2.5))).toHaveLength(1);
  });

  test("installment with another Euribor", () => {
    // The simulation's own Euribor gives the installment after the fixed years back.
    expect(installmentWithEuribor(mixed, mixedR, 2.5)).toBe(mixedR.installmentAfter.value);
    expect(installmentWithEuribor(mixed, mixedR, 3.5)!).toBeGreaterThan(mixedR.installmentAfter.value!);
    expect(installmentWithEuribor(variable, variableR, 3)).toBe(annuity(180000, 3.85, 420));
    expect(installmentWithEuribor(fixed, fixedR, 3)).toBeNull();
    // Without the spread there is nothing to add the Euribor to.
    const noSpread = figures({ rateType: "mixed", fixedYears: 5, fixedRate: 3 });
    expect(installmentWithEuribor(noSpread, resolveOffer(noSpread, 2.5), 3)).toBeNull();
  });

  test("at the deed: rest of the price, purchase taxes and the offer's costs", () => {
    const r = resolveOffer(figures({ amount: 200000, spread: 0.85, upfrontCosts: [{ name: "Avaliação", amount: 300 }] }), 2.45);
    expect(r.upfrontTotal).toBe(1500); // 300 + stamp duty on the loan, 1 200
    // IMT Jovem on the whole house, below the limit: no taxes.
    expect(atDeed({ amount: 200000, perks: [] }, r, { housePrice: 250000, depositPaid: 25000, youngBuyerShare: 1 })).toEqual({ rest: 25000, taxes: 0, perks: 0, total: 26500 });
    const taxes = purchaseTaxes(250000, 0);
    expect(atDeed({ amount: 200000, perks: [] }, r, { housePrice: 250000, depositPaid: 25000, youngBuyerShare: 0 })).toEqual({
      rest: 25000,
      taxes: Math.round((taxes.imt + taxes.stampDuty) * 100) / 100,
      perks: 0,
      total: Math.round((26500 + taxes.imt + taxes.stampDuty) * 100) / 100,
    });
    // A loan bigger than what is missing leaves nothing to pay of the price.
    expect(atDeed({ amount: 240000, perks: [] }, r, { housePrice: 250000, depositPaid: 25000, youngBuyerShare: 1 }).rest).toBe(0);
    // Without the house price: only the offer's costs.
    expect(atDeed({ amount: 200000, perks: [] }, r, { housePrice: null, depositPaid: 25000, youngBuyerShare: 1 })).toEqual({ rest: null, taxes: null, perks: 0, total: 1500 });
    // The perks' value at the deed comes off, never below zero.
    const cashback = [{ text: "Cashback", atDeed: 2000 }, { text: "Cartão sem anuidade", atDeed: null }];
    expect(atDeed({ amount: 200000, perks: cashback }, r, { housePrice: 250000, depositPaid: 25000, youngBuyerShare: 1 })).toMatchObject({ perks: 2000, total: 24500 });
    expect(atDeed({ amount: 200000, perks: cashback }, r, { housePrice: null, depositPaid: null, youngBuyerShare: 1 }).total).toBe(0);
  });

  test("first years: the fixed ones on a mixed rate, five otherwise", () => {
    const y = firstYears(mixed, mixedR)!;
    expect(y).toMatchObject({ years: 5, fixed: true, paid: Math.round(perMonth(mixedR.installment.value, mixed)! * 60 * 100) / 100 });
    expect(y.principal).toBeCloseTo(200000 - balanceAfter(200000, 3, 480, 60), 2);
    expect(firstYears(variable, variableR)).toMatchObject({ years: 5, fixed: false });
    // A loan shorter than five years: the whole of it, all paid off.
    const short = figures({ rateType: "fixed", fixedRate: 3, termMonths: 36 });
    expect(firstYears(short, resolveOffer(short, null))).toMatchObject({ years: 3, principal: 180000 });
    expect(firstYears(figures({}), resolveOffer(figures({}), null))).toBeNull();
  });
});

describe("offerFigures", () => {
  test("reads what is typed so far; what isn't a number counts as empty", () => {
    expect(offerFigures(offer({ term: "420", termUnit: "months", spread: "0,85", tan: "abc", costs: [{ name: "Avaliação", amount: "250" }, { name: "", amount: "9" }] }))).toMatchObject({
      amount: 180000,
      termMonths: 420,
      spread: 0.85,
      tan: null,
      installment: 812.4,
      upfrontCosts: [{ name: "Avaliação", amount: 250 }],
    });
    expect(offerFigures(offer({ amount: "" }))).toBeNull();
    expect(offerFigures(offer({ term: "70" }))).toBeNull();
  });
});

describe("simulation date", () => {
  test("kept as typed; empty is allowed; a wrong date is an error", () => {
    const made = (receivedOn: string) => {
      const r = validateOffer(offer({ receivedOn }), pt);
      return r.ok ? r.offer.receivedOn : r.errors.receivedOn;
    };
    expect([made("2026-10-15"), made(""), made("2026-13-40")]).toEqual(["2026-10-15", null, pt.validation.dateInvalid]);
  });
});

// An ECB answer as it comes, cut short: a title with commas in quotes, the columns in their place.
const ECB_CSV = [
  "KEY,FREQ,REF_AREA,CURRENCY,PROVIDER_FM,INSTRUMENT_FM,PROVIDER_FM_ID,DATA_TYPE_FM,TIME_PERIOD,OBS_VALUE,OBS_STATUS,TITLE",
  'FM.M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA,M,U2,EUR,RT,MM,EURIBOR1YD_,HSTA,2026-09,3.2104,A,"Euribor 1-year, Historical close, average of observations through period"',
  'FM.M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA,M,U2,EUR,RT,MM,EURIBOR1YD_,HSTA,2026-10,3.2556,A,"Euribor 1-year, Historical close, average of observations through period"',
  'FM.M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA,M,U2,EUR,RT,MM,EURIBOR1YD_,HSTA,2026-11,,M,"Not yet"',
].join("\r\n");

describe("parseEcbCsv", () => {
  test("reads the month and the value by column name, with 3 decimals; skips rows without a value", () => {
    expect(parseEcbCsv(ECB_CSV)).toEqual([
      { month: "2026-09", value: 3.21 },
      { month: "2026-10", value: 3.256 },
    ]);
  });

  test("an answer without those columns, or empty, gives nothing", () => {
    expect(parseEcbCsv("")).toEqual([]);
    expect(parseEcbCsv("<html>Service unavailable</html>")).toEqual([]);
  });
});

const HISTORY: EuriborHistory = {
  euribor_3m: { "2026-08": 2.7, "2026-09": 2.75, "2026-10": 2.78 },
  euribor_6m: { "2026-08": 2.95, "2026-09": 3.0, "2026-10": 3.02 },
  euribor_12m: { "2026-08": 3.18, "2026-09": 3.21, "2026-10": 3.256, "2026-11": 3.314 },
};

describe("euriborOn", () => {
  test("the average of the month before the simulation's date", () => {
    expect(euriborMonthFor("2026-11-03")).toBe("2026-10");
    expect(euriborMonthFor("2026-01-20")).toBe("2025-12");
    expect(euriborOn(HISTORY, "euribor_12m", "2026-10-15")).toEqual({ month: "2026-09", value: 3.21 });
    expect(euriborOn(HISTORY, "euribor_6m", "2026-09-01")).toEqual({ month: "2026-08", value: 2.95 });
  });

  test("while the ECB hasn't published it yet, the latest month up to 2 months earlier", () => {
    expect(euriborOn(HISTORY, "euribor_3m", "2026-12-05")).toEqual({ month: "2026-10", value: 2.78 });
    expect(euriborOn(HISTORY, "euribor_3m", "2027-01-05")).toEqual({ month: "2026-10", value: 2.78 });
    expect(euriborOn(HISTORY, "euribor_3m", "2027-02-05")).toBeNull();
  });

  test("nothing before the history, or without an index", () => {
    expect(euriborOn(HISTORY, "euribor_12m", "2026-08-10")).toBeNull();
    expect(euriborOn(HISTORY, null, "2026-10-15")).toBeNull();
    expect(euriborOn({}, "euribor_12m", "2026-10-15")).toBeNull();
  });
});

describe("latestEuribor", () => {
  test("the latest month every index has", () => {
    expect(latestEuribor(HISTORY)).toEqual({ month: "2026-10", values: { euribor_3m: 2.78, euribor_6m: 3.02, euribor_12m: 3.256 } });
  });

  test("none while an index has nothing", () => {
    expect(latestEuribor({ euribor_12m: { "2026-10": 3.256 } })).toBeNull();
    expect(latestEuribor({})).toBeNull();
  });
});

describe("offerEuribor", () => {
  const saved = {
    rateType: "variable" as const,
    rateIndex: "euribor_12m" as const,
    referenceEuribor: null,
    receivedOn: "2026-10-15",
    createdAt: new Date("2026-11-20T10:00:00Z"),
  };

  test("the one saved with the simulation wins", () => {
    expect(offerEuribor({ ...saved, referenceEuribor: 2.9 }, HISTORY)).toBe(2.9);
  });

  test("without one, the ECB's of its date; without a date, of the day it was saved", () => {
    expect(offerEuribor(saved, HISTORY)).toBe(3.21);
    expect(offerEuribor({ ...saved, receivedOn: null }, HISTORY)).toBe(3.256);
  });

  test("a fixed rate has none", () => {
    expect(offerEuribor({ ...saved, rateType: "fixed", referenceEuribor: 2.9 }, HISTORY)).toBeNull();
  });

  test("an old simulation keeps its month's Euribor when the rate goes up", () => {
    // The same offer, typed with spread only: the installment follows the Euribor of its date.
    const figures: OfferFigures = {
      amount: 180000,
      termMonths: 420,
      rateType: "variable",
      indexValue: null,
      spread: 0.85,
      fixedRate: null,
      fixedYears: null,
      tan: null,
      taeg: null,
      installment: null,
      installmentAfter: null,
      insuranceMonthly: null,
      otherMonthly: null,
      mtic: null,
      upfrontCosts: [],
      perks: [],
      earlyRepaymentFixed: null,
      earlyRepaymentVariable: null,
    };
    const september = resolveOffer(figures, offerEuribor(saved, HISTORY));
    const october = resolveOffer(figures, offerEuribor({ ...saved, receivedOn: "2026-11-02" }, HISTORY));
    expect(september.tan).toEqual({ value: 4.06, calculated: true });
    expect(october.tan).toEqual({ value: 4.106, calculated: true });
  });
});
