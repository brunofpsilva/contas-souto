import { describe, expect, test } from "vitest";
import { offerChecks } from "@/lib/connector";
import { firstYears, installmentWithEuribor, legacyPeriods, offerSummary, resolveOffer, withoutConditions, type OfferFigures } from "@/lib/mortgage";
import { annuity } from "@/lib/mortgage-math";
import { averageCost, coverageGap, monthlyPlan, planSteps, rateDiscountAmount } from "@/lib/mortgage-plan";

const base: OfferFigures = {
  amount: 180_000,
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
};
const house = { housePrice: null, depositPaid: null, youngBuyerShare: 1 };

/**
 * A mixed rate with "spread zero" for two years, life insurance paid back for three and a clawback:
 * 239 200 € over 40 years, 36 months at 3,5 %, then Euribor 3M 2,787 % + 0,65 %.
 */
const campaign: OfferFigures = {
  ...base,
  amount: 239_200,
  termMonths: 480,
  rateType: "mixed",
  fixedYears: 3,
  fixedRate: 3.5,
  indexValue: 2.787,
  spread: 0.65,
  insuranceMonthly: 64.49,
  installmentPeriods: [
    { fromMonth: 1, toMonth: 36, rate: 3.5, amount: 926.64 },
    { fromMonth: 37, toMonth: 480, rate: 3.437, amount: 918.12 },
  ],
  installmentDiscounts: [{ fromMonth: 1, toMonth: 24, amount: null, rateDiscount: 0.65, label: "Spread zero" }],
  monthlyCredits: [{ fromMonth: 1, toMonth: 36, amount: 40.67, label: "Seguro de vida zero" }],
  clawback: { untilMonth: 60, description: "Devolve as campanhas se amortizar tudo ou transferir até ao 5.º ano" },
};

describe("a mixed rate with campaigns", () => {
  const r = resolveOffer(campaign, null);

  test("the bank's installments match the app's to the cent", () => {
    expect(r.periods.map((p) => p.installment)).toEqual([
      { value: 926.64, calculated: false },
      { value: 918.12, calculated: false },
    ]);
    expect(offerChecks(r).differs).toEqual([]);
  });

  test("what is owed after the fixed years doesn't depend on the campaign", () => {
    expect(r.plan[35].balance).toBeCloseTo(230_522, 1);
    const without = resolveOffer({ ...campaign, installmentDiscounts: [], monthlyCredits: [] }, null);
    expect(r.plan[35].balance).toBe(without.plan[35].balance);
  });

  test("spread zero: 0,65 points on the amount, 129,57 € a month for 24 months", () => {
    expect(rateDiscountAmount(239_200, 0.65)).toBe(129.57);
    expect(r.discounts[0].amount).toEqual({ value: 129.57, calculated: true });
    expect(r.plan[0].paid).toBe(797.07);
    expect(r.plan[24].discount).toBe(0);
    expect(r.plan[24].installment).toBe(926.64);
    expect(r.plan.reduce((s, m) => s + m.discount, 0)).toBeCloseTo(3109.68, 2);
  });

  test("the first month: 797,07 + 64,49 − 40,67", () => {
    expect(r.perMonth).toBe(820.89);
    expect(r.plan[0]).toMatchObject({ installment: 926.64, discount: 129.57, credit: 40.67, extras: 64.49, total: 820.89 });
  });

  test("the steps: campaign, insurance paid back, fixed rate, variable rate", () => {
    expect(planSteps(r.plan).map((s) => [s.from, s.to, s.total])).toEqual([
      [1, 24, 820.89],
      [25, 36, 950.46],
      [37, 480, 982.61],
    ]);
    const s = offerSummary(campaign, null, house);
    expect(s.steps).toBe(true);
    expect(s.campaigns).toBe(true);
    expect(s.average).toBe(averageCost(r.plan, 60));
    expect(s.average).toBeCloseTo((24 * 820.89 + 12 * 950.46 + 24 * 982.61) / 60, 2);
  });

  test("the MTIC and the APRC come from what is really paid", () => {
    const paid = r.plan.reduce((s, m) => s + m.total, 0);
    expect(r.mtic.value).toBeCloseTo(paid + r.upfrontTotal, 2);
    const without = resolveOffer({ ...campaign, installmentDiscounts: [], monthlyCredits: [] }, null);
    expect(without.mtic.value! - r.mtic.value!).toBeCloseTo(3109.68 + 36 * 40.67, 2);
    expect(r.taeg.value!).toBeLessThan(without.taeg.value!);
  });

  test("the other figures of the page count the campaigns too", () => {
    // Without the conditions: the first month at the higher rate, with the same discount and payback.
    const conditions = [{ kind: "card" as const, detail: "", required: false, rateIncrease: 0.25 }];
    expect(withoutConditions({ ...campaign, conditions }, r)?.perMonth).toBeCloseTo(annuity(239_200, 3.75, 480) + 64.49 - 129.57 - 40.67, 2);
    // The variable rate with the same Euribor: on what is owed when it starts, as the bank's 918,12.
    expect(installmentWithEuribor(campaign, r, 2.787)).toBe(918.12);
    // The fixed years: what leaves the accounts in them, and the debt they pay off (the campaign doesn't change it).
    expect(firstYears(campaign, r)).toEqual({ years: 3, fixed: true, paid: 24 * 820.89 + 12 * 950.46, principal: Math.round((239_200 - r.plan[35].balance!) * 100) / 100 });
  });

  test("the bank's MTIC and discount are kept, the app's only beside them", () => {
    const told = resolveOffer({ ...campaign, mtic: 1, installmentDiscounts: [{ fromMonth: 1, toMonth: 24, amount: 130, rateDiscount: 0.65, label: "" }] }, null);
    expect(told.mtic.value).toBe(1);
    expect(told.discounts[0].amount).toEqual({ value: 130, calculated: false, expected: 129.57 });
    expect(told.plan[0].discount).toBe(130);
  });
});

describe("periods without campaigns", () => {
  test("fixed: one period, the same as the old installment field", () => {
    const fixed = { ...base, rateType: "fixed" as const, tan: 3.2 };
    const r = resolveOffer(fixed, null);
    expect(r.periods).toHaveLength(1);
    expect(r.perMonth).toBe(r.installment.value);
    const asPeriods = resolveOffer({ ...fixed, installmentPeriods: [{ fromMonth: 1, toMonth: 420, rate: 3.2, amount: null }] }, null);
    expect(asPeriods.installment).toEqual(r.installment);
    expect(asPeriods.mtic).toEqual(r.mtic);
    expect(asPeriods.taeg).toEqual(r.taeg);
  });

  test("variable: one period at Euribor + spread", () => {
    const r = resolveOffer({ ...base, spread: 0.85, installmentPeriods: [{ fromMonth: 1, toMonth: 420, rate: null, amount: null }] }, 2.45);
    expect(r.periods[0]).toMatchObject({ kind: "variable", rate: { value: 3.3, calculated: true }, installment: { value: 723.22, calculated: true } });
    expect(planSteps(r.plan)).toHaveLength(1);
  });

  test("a migrated mixed rate gives what the two installment fields gave", () => {
    const old: OfferFigures = { ...base, rateType: "mixed", fixedYears: 5, fixedRate: 3, spread: 1, installment: 700, installmentAfter: 760, insuranceMonthly: 25 };
    const migrated = { ...old, installmentPeriods: legacyPeriods(old) };
    expect(migrated.installmentPeriods).toEqual([
      { fromMonth: 1, toMonth: 60, rate: null, amount: 700 },
      { fromMonth: 61, toMonth: 420, rate: null, amount: 760 },
    ]);
    const before = offerSummary(old, 2.5, house);
    const after = offerSummary(migrated, 2.5, house);
    expect(after.perMonth).toBe(725);
    expect(after.resolved.mtic).toEqual(before.resolved.mtic);
    expect(after.resolved.taeg).toEqual(before.resolved.taeg);
    expect(after.resolved.installmentAfter).toEqual(before.resolved.installmentAfter);
    expect(after.after).toEqual(before.after);
    // 60 months at 725, 360 at 785, with the stamp duty on the loan.
    expect(after.resolved.mtic.value).toBe(60 * 725 + 360 * 785 + 1080);
  });
});

describe("coverageGap", () => {
  test("periods that cover the term", () => {
    expect(coverageGap([{ fromMonth: 1, toMonth: 36 }, { fromMonth: 37, toMonth: 480 }], 480)).toBeNull();
  });

  test.each([
    ["a gap", [{ fromMonth: 1, toMonth: 30 }, { fromMonth: 37, toMonth: 480 }], 1],
    ["an overlap", [{ fromMonth: 1, toMonth: 40 }, { fromMonth: 37, toMonth: 480 }], 1],
    ["not from month 1", [{ fromMonth: 2, toMonth: 480 }], 0],
    ["short of the term", [{ fromMonth: 1, toMonth: 400 }], 1],
    ["past the term", [{ fromMonth: 1, toMonth: 481 }], 0],
    ["backwards", [{ fromMonth: 1, toMonth: 0 }], 0],
    ["none", [], 0],
  ])("%s", (_, periods, at) => {
    expect(coverageGap(periods, 480)).toBe(at);
  });
});

describe("monthlyPlan", () => {
  test("a discount never takes more than the installment", () => {
    const { months } = monthlyPlan({
      amount: 1200,
      termMonths: 12,
      periods: [{ from: 1, to: 12, rate: 0, amount: null }],
      discounts: [{ from: 1, to: 1, amount: 500 }],
      credits: [],
      extras: 0,
    });
    expect(months[0]).toMatchObject({ installment: 100, discount: 100, total: 0 });
    expect(months[11].balance).toBeCloseTo(0, 9);
  });

  test("without a first installment, no plan", () => {
    expect(monthlyPlan({ amount: 1000, termMonths: 12, periods: [{ from: 1, to: 12, rate: null, amount: null }], discounts: [], credits: [], extras: 0 }).months).toEqual([]);
  });
});
