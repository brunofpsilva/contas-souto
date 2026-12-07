import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { computeForecast } from "@/lib/forecast";
import { forecastRows } from "@/lib/forecast-view";
import { loanNotice, loanPaymentName, loanPlan, planFor } from "@/lib/mortgage-forecast";
import { loanStampDuty } from "@/lib/mortgage-math";
import { perMonth, resolveOffer, type House, type OfferFigures } from "@/lib/mortgage";
import { simulate } from "@/lib/simulate";
import { computeTrend, type TrendTransaction } from "@/lib/trend";
import { RULES } from "@/lib/trend-rules";

// Made-up simulations and house.
const offer = (fields: Partial<OfferFigures> = {}): OfferFigures => ({
  amount: 200_000,
  termMonths: 480,
  rateType: "fixed",
  indexValue: null,
  spread: null,
  fixedRate: 3,
  fixedYears: null,
  tan: 3,
  taeg: null,
  installment: 700,
  installmentAfter: null,
  insuranceMonthly: 40,
  otherMonthly: 3,
  mtic: null,
  upfrontCosts: [{ name: "Avaliação", amount: 300 }],
  perks: [],
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: null,
  ...fields,
});
const house: House = { housePrice: 250_000, depositPaid: 25_000, youngBuyerShare: 1 };
const DEED = "2027-01-15"; // January cycle
const plan = (o: OfferFigures, h = house, deed = DEED, from = "2026-10" as const, months = 36) => loanPlan(o, resolveOffer(o, null), h, deed, from, months);

describe("loanPlan", () => {
  test("at the deed: the rest of the price and the simulation's costs, without what is zero", () => {
    const p = plan(offer());
    expect(p.deedMonth).toBe("2027-01");
    // IMT Jovem on the whole house: no purchase taxes, so no payment for them.
    expect(p.atDeed).toEqual([
      { id: -1, expenseId: -1, key: "rest", amount: 25_000, month: "2027-01", status: "planned", atDeed: true },
      { id: -3, expenseId: -3, key: "costs", amount: 300 + loanStampDuty(200_000, 480), month: "2027-01", status: "planned", atDeed: true },
    ]);
  });

  test("the purchase taxes, without IMT Jovem", () => {
    const p = plan(offer(), { ...house, youngBuyerShare: 0 });
    expect(p.atDeed.map((x) => x.key)).toEqual(["rest", "taxes", "costs"]);
    expect(p.atDeed[1].amount).toBeGreaterThan(0);
  });

  test("a loan as large as the price leaves no rest; without the house price, only the costs", () => {
    expect(plan(offer({ amount: 225_000 })).atDeed.map((x) => x.key)).toEqual(["costs"]);
    expect(plan(offer(), { housePrice: null, depositPaid: null, youngBuyerShare: 1 }).atDeed.map((x) => x.key)).toEqual(["costs"]);
  });

  test("every month from the one after the deed: installment, insurance and other costs", () => {
    const p = plan(offer());
    expect(p.monthly[0]).toEqual({ month: "2027-02", amount: 743 });
    expect(p.monthly.every((x) => x.amount === 743)).toBe(true);
    // Up to the end of the 36 months that start in October 2026.
    expect(p.monthly.at(-1)!.month).toBe("2029-09");
    expect(p.monthly).toHaveLength(32);
  });

  test("on a mixed rate, each stretch with its own per month", () => {
    const o = offer({ rateType: "mixed", fixedYears: 1, fixedRate: 2.6, tan: 2.6, indexValue: 2, spread: 1, installment: null });
    const r = resolveOffer(o, null);
    const p = plan(o);
    const first = perMonth(r.installment.value, o)!;
    const after = perMonth(r.installmentAfter.value, o)!;
    expect(after).toBeGreaterThan(first);
    // Twelve installments at the fixed rate (February 2027 to January 2028), then the variable ones.
    expect(p.monthly.slice(0, 12).every((x) => x.amount === first)).toBe(true);
    expect(p.monthly[12]).toEqual({ month: "2028-02", amount: after });
  });

  test("each month with its campaign: a discount for a year, money paid back for two", () => {
    const o = offer({
      installmentDiscounts: [{ fromMonth: 1, toMonth: 12, amount: 100, rateDiscount: null, label: "Campanha" }],
      monthlyCredits: [{ fromMonth: 1, toMonth: 24, amount: 40, label: "Seguro de vida" }],
    });
    const p = plan(o);
    expect(p.monthly[0]).toEqual({ month: "2027-02", amount: 603 });
    expect(p.monthly[12]).toEqual({ month: "2028-02", amount: 703 });
    expect(p.monthly[24]).toEqual({ month: "2029-02", amount: 743 });
  });

  test("a stretch the app can't work out keeps the first one's", () => {
    // Mixed without the spread: no rate after the fixed years.
    const o = offer({ rateType: "mixed", fixedYears: 1, fixedRate: 2.6, tan: 2.6, installment: 650 });
    expect(plan(o).monthly[12]).toEqual({ month: "2028-02", amount: 693 });
  });

  test("ends with the term", () => {
    const p = plan(offer({ termMonths: 6 }));
    expect(p.monthly.map((x) => x.month)).toEqual(["2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07"]);
  });

  test("once the deed has passed: nothing at the deed, the installments from the current month", () => {
    const p = plan(offer(), house, "2026-03-10");
    expect(p.atDeed).toEqual([]);
    expect(p.monthly[0]).toEqual({ month: "2026-10", amount: 743 });
  });

  test("without the installment, nothing per month", () => {
    expect(plan(offer({ installment: null, tan: null, fixedRate: null })).monthly).toEqual([]);
  });

  test("planFor needs the deed date", () => {
    const saved = { ...offer(), rateIndex: null, referenceEuribor: null, receivedOn: "2026-11-20", createdAt: new Date() };
    expect(planFor(saved, {}, { ...house, deedDate: null }, "2026-10")).toBeNull();
    expect(planFor(saved, {}, { ...house, deedDate: DEED }, "2026-10")!.monthly[0]).toEqual({ month: "2027-02", amount: 743 });
  });
});

describe("the forecast with the mortgage", () => {
  const today = new Date("2026-10-21T12:00:00Z"); // October cycle
  const p = plan(offer());

  test("the payments at the deed count at the deed; the per month after it, in every scenario", () => {
    const f = computeForecast({
      today,
      available: 40_000,
      expenses: p.atDeed,
      deedDate: DEED,
      constructionEndDate: "2027-04-15",
      loan: p.monthly,
    });
    const deed = p.atDeed.reduce((s, x) => s + x.amount, 0);
    expect(f.deed!.unpaid).toBe(Math.round(deed * 100) / 100);
    expect(f.months.map((m) => [m.month, m.loan, m.expectedSpending])).toEqual([
      ["2026-10", 0, 0],
      ["2026-11", 0, 0],
      ["2026-12", 0, 0],
      ["2027-01", 0, 0],
      ["2027-02", 743, 743],
      ["2027-03", 743, 743],
      ["2027-04", 743, 743],
    ]);
    const end = 40_000 - deed - 3 * 743;
    expect(f.months.at(-1)!.balance).toBeCloseTo(end, 2);
    expect(f.months.at(-1)!.balanceOptimistic).toBeCloseTo(end, 2);
    expect(f.months.at(-1)!.balancePessimistic).toBeCloseTo(end, 2);
    // The per month is spending, not a house expense.
    expect(f.summary.unpaid).toBe(f.deed!.unpaid);
  });

  test("the month by month says it includes the mortgage; without day-to-day flows, it is the month's spending", () => {
    const f = computeForecast({ today, available: 40_000, expenses: [], deedDate: DEED, constructionEndDate: "2027-03-15", loan: p.monthly });
    const feb = forecastRows(f, pt).find((r) => r.key === "2027-02")!;
    expect(feb.spending).toBe(743);
    expect(feb.notes).toContainEqual({ text: "Inclui a prestação do crédito", amount: 743 });
    expect(forecastRows(f, pt).find((r) => r.key === "2026-12")!.notes).toEqual([]);
  });

  test("the simulation takes the same per month in every path", () => {
    const WINDOW = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];
    const tx = (month: string, amount: number, extra: Partial<TrendTransaction> = {}): TrendTransaction => ({
      month,
      amount,
      categoryId: "groceries",
      categoryName: "Supermercados",
      categoryGroup: "food_and_drinks",
      note: "",
      isTransfer: false,
      ...extra,
    });
    const salary = (month: string) => tx(month, 2000, { categoryId: RULES.salaryCategory, categoryName: "Salários", categoryGroup: "income" });
    const trend = computeTrend({
      transactions: WINDOW.flatMap((m) => [salary(m), tx(m, -1000)]),
      today,
      rules: { ...RULES, fixedSalaries: [], windowMonths: 6 },
    });
    const f = computeForecast({ today, available: 40_000, expenses: p.atDeed, deedDate: DEED, constructionEndDate: "2027-04-15", flows: trend.flows, loan: p.monthly });
    const sim = simulate(f, trend)!;
    // Identical cycles: every path is the forecast, the mortgage included.
    sim.months.forEach((m, i) => {
      expect(m.p10).toBeCloseTo(f.months[i].balance!, 2);
      expect(m.p90).toBeCloseTo(f.months[i].balance!, 2);
    });
    const without = computeForecast({ today, available: 40_000, expenses: p.atDeed, deedDate: DEED, constructionEndDate: "2027-04-15", flows: trend.flows });
    expect(without.months.at(-1)!.balance! - f.months.at(-1)!.balance!).toBeCloseTo(3 * 743, 2);
  });
});

describe("loanNotice", () => {
  test("without a chosen simulation, until the deed", () => {
    expect(loanNotice(false, DEED, "2026-10")).toBe("noLoan");
    expect(loanNotice(false, null, "2026-10")).toBe("noLoan");
    expect(loanNotice(false, "2026-03-10", "2026-10")).toBeNull();
  });

  test("with one chosen, only the deed date can be missing", () => {
    expect(loanNotice(true, DEED, "2026-10")).toBeNull();
    expect(loanNotice(true, null, "2026-10")).toBe("noDeedDate");
  });

  test("the payments' names", () => {
    expect(["rest", "taxes", "costs"].map((k) => loanPaymentName(pt, k as "rest"))).toEqual(["Resto do preço", "Impostos na compra", "Custos na escritura"]);
  });
});
