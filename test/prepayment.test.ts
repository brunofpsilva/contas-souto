import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { EARLY_REPAYMENT_MAX, prepaymentExamples, resolveOffer, withoutConditions, type OfferFigures } from "@/lib/mortgage";
import { amortize, annuity, balanceAfter } from "@/lib/mortgage-math";

// Made-up simulations.
const figures = (fields: Partial<OfferFigures>): OfferFigures => ({
  amount: 200_000,
  termMonths: 480,
  rateType: "variable",
  indexValue: 2.5,
  spread: 0.5,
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

describe("amortize", () => {
  test("without paying early: the interest of every installment, over the whole term", () => {
    const r = amortize(200_000, [{ months: 480, rate: 3 }])!;
    expect(r.months).toBe(480);
    // Installments (not rounded) minus what was borrowed.
    const pmt = (200_000 * 0.0025) / (1 - 1.0025 ** -480);
    expect(r.interest).toBeCloseTo(pmt * 480 - 200_000, 4);
    expect(r.installmentAfter).toBeNull();
  });

  test("a mixed rate works the installment out again when the fixed years end", () => {
    const r = amortize(200_000, [
      { months: 36, rate: 2.6 },
      { months: 444, rate: 3.2 },
    ])!;
    const owed = balanceAfter(200_000, 2.6, 480, 36);
    const first = (200_000 * (2.6 / 1200)) / (1 - (1 + 2.6 / 1200) ** -480);
    const after = (owed * (3.2 / 1200)) / (1 - (1 + 3.2 / 1200) ** -444);
    expect(r.interest).toBeCloseTo(first * 36 + after * 444 - 200_000, 3);
  });

  test("paying early and keeping the end: a lower installment from the next one", () => {
    const r = amortize(200_000, [{ months: 480, rate: 3 }], { after: 12, amount: 20_000, change: "installment" })!;
    const owed = balanceAfter(200_000, 3, 480, 12) - 20_000;
    expect(r.installmentAfter).toBeCloseTo((owed * 0.0025) / (1 - 1.0025 ** -468), 6);
    expect(r.months).toBe(480);
  });

  test("paying early and keeping the installment: it ends sooner, with less interest", () => {
    const base = amortize(200_000, [{ months: 480, rate: 3 }])!;
    const shorter = amortize(200_000, [{ months: 480, rate: 3 }], { after: 12, amount: 20_000, change: "term" })!;
    const lower = amortize(200_000, [{ months: 480, rate: 3 }], { after: 12, amount: 20_000, change: "installment" })!;
    expect(shorter.months).toBeLessThan(480);
    expect(shorter.installmentAfter).toBeCloseTo(annuity(200_000, 3, 480), 1);
    // Keeping the installment pays the debt faster, so it saves more interest.
    expect(base.interest - shorter.interest).toBeGreaterThan(base.interest - lower.interest);
    expect(base.interest - lower.interest).toBeGreaterThan(0);
  });

  test("paying all that is owed ends the loan there", () => {
    const r = amortize(10_000, [{ months: 120, rate: 3 }], { after: 12, amount: 1e9, change: "term" })!;
    expect(r).toMatchObject({ months: 12, installmentAfter: 0 });
  });

  test("nothing to work out without months or an amount", () => {
    expect(amortize(0, [{ months: 12, rate: 3 }])).toBeNull();
    expect(amortize(1000, [])).toBeNull();
  });
});

describe("the commissions on paying early", () => {
  test("the law's most when the bank doesn't say: 2 % fixed, nothing variable", () => {
    const mixed = resolveOffer(figures({ rateType: "mixed", fixedYears: 3, fixedRate: 2.6, tan: 2.6 }), 2.5);
    expect(mixed.earlyRepaymentFixed).toEqual({ value: EARLY_REPAYMENT_MAX.fixed, calculated: true });
    expect(mixed.earlyRepaymentVariable).toEqual({ value: 0, calculated: true });
    // Only the stretches there are.
    expect(resolveOffer(figures({}), 2.5).earlyRepaymentFixed.value).toBeNull();
    expect(resolveOffer(figures({ rateType: "fixed", fixedRate: 3 }), null).earlyRepaymentVariable.value).toBeNull();
  });

  test("the bank's wins, with the law's most when it is above it", () => {
    const r = resolveOffer(figures({ rateType: "mixed", fixedYears: 3, fixedRate: 2.6, earlyRepaymentFixed: 1, earlyRepaymentVariable: 0.5 }), 2.5);
    expect(r.earlyRepaymentFixed).toEqual({ value: 1, calculated: false });
    expect(r.earlyRepaymentVariable).toEqual({ value: 0.5, calculated: false, expected: 0 });
  });
});

describe("prepaymentExamples", () => {
  test("a mixed rate: after a year at the fixed rate, and as the variable one starts", () => {
    const o = figures({ rateType: "mixed", fixedYears: 3, fixedRate: 2.6, tan: 2.6, spread: 0.5 });
    const [fixed, variable] = prepaymentExamples(o, resolveOffer(o, 2.5));
    expect(fixed).toMatchObject({ after: 12, kind: "fixed", fee: 416 }); // 2 % of 20 000 € + 4 % stamp duty
    expect(variable).toMatchObject({ after: 36, kind: "variable", fee: 0 });
    // The saving is the interest less the commission; keeping the installment saves more.
    expect(fixed.shorterTerm.saved).toBeGreaterThan(fixed.lowerInstallment.saved);
    expect(fixed.shorterTerm.months).toBeGreaterThan(0);
    expect(fixed.lowerInstallment.less).toBeGreaterThan(0);
    // Without the commission, the same payment a little later saves almost as much.
    expect(variable.lowerInstallment.saved).toBeGreaterThan(0);
  });

  test("the lower installment is what the bank would charge on what is still owed", () => {
    const o = figures({ rateType: "fixed", fixedRate: 3, tan: 3, earlyRepaymentFixed: 0.5 });
    const [x] = prepaymentExamples(o, resolveOffer(o, null));
    const owed = balanceAfter(200_000, 3, 480, 12);
    const pmt = (c: number) => (c * 0.0025) / (1 - 1.0025 ** -468);
    expect(x).toMatchObject({ after: 12, kind: "fixed", fee: 104 }); // 0,5 % + stamp duty
    expect(x.lowerInstallment.less).toBeCloseTo(pmt(owed) - pmt(owed - 20_000), 2);
  });

  test("a variable rate: one moment, after a year; short fixed years: half of them", () => {
    const v = figures({});
    expect(prepaymentExamples(v, resolveOffer(v, 2.5)).map((x) => [x.after, x.kind])).toEqual([[12, "variable"]]);
    const short = figures({ rateType: "mixed", fixedYears: 1, fixedRate: 2.6, spread: 0.5 });
    expect(prepaymentExamples(short, resolveOffer(short, 2.5)).map((x) => x.after)).toEqual([6, 12]);
  });

  test("none without the rates", () => {
    const noSpread = figures({ rateType: "mixed", fixedYears: 3, fixedRate: 2.6, spread: null });
    expect(prepaymentExamples(noSpread, resolveOffer(noSpread, 2.5))).toEqual([]);
  });
});

describe("withoutConditions", () => {
  const o = figures({ installment: null, insuranceMonthly: 30 });
  const conditions = [
    { kind: "salary" as const, detail: "", required: true, rateIncrease: null },
    { kind: "lifeInsurance" as const, detail: "", required: false, rateIncrease: 0.25 },
    { kind: "card" as const, detail: "", required: false, rateIncrease: 0.1 },
    { kind: "directDebits" as const, detail: "", required: false, rateIncrease: null },
  ];

  test("the points of those that lower the rate, and the first stretch's per month without them", () => {
    const r = resolveOffer(o, 2.5);
    expect(withoutConditions({ ...o, conditions }, r)).toEqual({ points: 0.35, perMonth: Math.round((annuity(200_000, 3.35, 480) + 30) * 100) / 100 });
  });

  test("null when none gives points", () => {
    expect(withoutConditions({ ...o, conditions: conditions.slice(0, 1) }, resolveOffer(o, 2.5))).toBeNull();
  });

  test("the texts", () => {
    expect(pt.mortgage.duration(38)).toBe("3 anos e 2 meses");
    expect(pt.mortgage.duration(12)).toBe("1 ano");
    expect(pt.mortgage.duration(1)).toBe("1 mês");
  });
});
