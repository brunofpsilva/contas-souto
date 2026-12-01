import { describe, expect, test } from "vitest";
import { computeForecast, type ForecastExpense } from "@/lib/forecast";
import { dayToDay, seededRandom, simulate } from "@/lib/simulate";
import { computeTrend, type TrendTransaction } from "@/lib/trend";
import { RULES } from "@/lib/trend-rules";

const today = new Date("2026-10-21T12:00:00Z"); // October cycle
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
const salary = (month: string, amount: number) =>
  tx(month, amount, { categoryId: RULES.salaryCategory, categoryName: "Salários", categoryGroup: "income" });

/** A trend with a 2000 salary and the given spending in each window cycle. */
function trendOf(spending: number[], fixedSalaries: { name: string; amount: number }[] = []) {
  const transactions = WINDOW.flatMap((m, i) => [salary(m, i === 0 && fixedSalaries.length ? 500 : 2000), tx(m, -spending[i])]);
  return computeTrend({ transactions, today, rules: { ...RULES, fixedSalaries, windowMonths: 6 } });
}
const atDeed = (amount: number): ForecastExpense => ({ amount, month: "2027-01", status: "planned", atDeed: true });
const forecastOf = (trend: ReturnType<typeof trendOf>, expenses: ForecastExpense[], reserve = 0, available = 5000) =>
  computeForecast({ today, available, reserve, expenses, deedDate: "2027-01-15", flows: trend.flows });

describe("seededRandom", () => {
  test("the same seed gives the same numbers, in [0, 1)", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(xs[0]);
  });
});

describe("dayToDay", () => {
  test("fixed salaries stay out of the draw; the rest comes from each real cycle", () => {
    const trend = trendOf([500, 700, 900, 1100, 1300, 1500], [{ name: "A", amount: 2000 }]);
    const [, next] = dayToDay(trend, ["2026-10", "2026-11"]);
    // The usual spending (median 1000) is replaced by each cycle's; the 500 salary of April is not drawn.
    expect(next.fixed).toBe(2000);
    expect(next.drawn).toEqual([-500, -700, -900, -1100, -1300, -1500]);
  });

  test("a hand-written amount is not drawn", () => {
    const trend = computeTrend({
      transactions: WINDOW.flatMap((m, i) => [salary(m, 2000), tx(m, -(500 + 200 * i))]),
      today,
      rules: { ...RULES, fixedSalaries: [], windowMonths: 6 },
      spendingOverrides: new Map([["2026-11", 1234]]),
    });
    const [, nov, dec] = dayToDay(trend, ["2026-10", "2026-11", "2026-12"]);
    // November: 2000 salary − 1234 in every path; December draws the spending.
    expect(new Set(nov.drawn.map((d) => d + nov.fixed))).toEqual(new Set([766]));
    expect(new Set(dec.drawn.map((d) => d + dec.fixed)).size).toBe(6);
  });
});

describe("simulate", () => {
  test("with identical cycles every path is the forecast", () => {
    const trend = trendOf([1000, 1000, 1000, 1000, 1000, 1000]);
    const f = forecastOf(trend, [atDeed(6000)], 1000);
    const sim = simulate(f, trend)!;
    expect(sim.runs).toBe(2000);
    sim.months.forEach((m, i) => {
      expect(m.p10).toBeCloseTo(f.months[i].balance!, 2);
      expect(m.p90).toBeCloseTo(f.months[i].balance!, 2);
    });
    expect(sim.milestones).toEqual([{ kind: "deed", probability: 1, p10: f.deed!.after!.base, p50: f.deed!.after!.base, p90: f.deed!.after!.base }]);
  });

  test("varying cycles give a chance between 0 and 1, the same with the same seed", () => {
    const trend = trendOf([200, 400, 800, 1200, 1600, 1800]);
    const f = forecastOf(trend, [atDeed(8000)], 1000);
    const sim = simulate(f, trend)!;
    const [deed] = sim.milestones;
    expect(deed.probability).toBeGreaterThan(0.05);
    expect(deed.probability).toBeLessThan(0.95);
    expect(deed.p10).toBeLessThan(deed.p50);
    expect(deed.p50).toBeLessThan(deed.p90);
    expect(Math.abs(deed.p50 - f.deed!.after!.base)).toBeLessThan(500);
    expect(simulate(f, trend)).toEqual(sim);
    expect(simulate(f, trend, { seed: 99 })).not.toEqual(sim);
  });

  test("dropping below the reserve before the milestone counts, even if the balance recovers", () => {
    const trend = trendOf([1000, 1000, 1000, 1000, 1000, 1000]); // +1000 a month
    // October +2000 (salary, nothing left to spend), November +1000: 5000 + 3000 − 7500 = 500 < 1000;
    // by the deed it is back above.
    const f = forecastOf(trend, [{ amount: 7500, month: "2026-11", status: "planned" }, atDeed(100)], 1000);
    expect(f.months[1].balance).toBe(500);
    expect(f.deed!.after!.base).toBeGreaterThan(1000);
    expect(simulate(f, trend)!.milestones[0].probability).toBe(0);
  });

  test("blocks of consecutive cycles widen the band when bad months come together", () => {
    // 12 cycles: six expensive ones in a row, then six cheap ones.
    const months = Array.from({ length: 12 }, (_, i) => `${i < 3 ? "2025" : "2026"}-${String(((i + 9) % 12) + 1).padStart(2, "0")}`);
    const transactions = months.flatMap((m, i) => [salary(m, 2000), tx(m, -(i < 6 ? 1600 : 400))]);
    const trend = computeTrend({ transactions, today, rules: { ...RULES, fixedSalaries: [], windowMonths: 12 } });
    // Up to the deed in September 2027: 11 drawn cycles.
    const f = computeForecast({ today, available: 20000, expenses: [{ ...atDeed(1000), month: "2027-09" }], deedDate: "2027-09-15", flows: trend.flows });
    const width = (block: number) => {
      const deed = simulate(f, trend, { block })!.milestones[0];
      return deed.p90 - deed.p10;
    };
    expect(width(3)).toBeGreaterThan(width(1)); // 7200 against 6000
  });

  test("only cycles with transactions are drawn", () => {
    // Three of the six window cycles have no transactions: drawing them would mean no spending at all.
    const transactions = WINDOW.slice(3).flatMap((m) => [salary(m, 2000), tx(m, -1000)]);
    const trend = computeTrend({ transactions, today, rules: { ...RULES, fixedSalaries: [], windowMonths: 6 } });
    expect(trend.window.withData).toEqual(WINDOW.slice(3));
    const deed = simulate(forecastOf(trend, [atDeed(1000)]), trend)!.milestones[0];
    expect(deed.p10).toBe(deed.p90);
  });

  test("nothing to simulate without balances or without transactions", () => {
    const trend = trendOf([1000, 1000, 1000, 1000, 1000, 1000]);
    expect(simulate(computeForecast({ today, available: null, expenses: [], flows: trend.flows }), trend)).toBeNull();
    const none = computeTrend({ transactions: [], today });
    expect(simulate(computeForecast({ today, available: 1000, expenses: [], flows: none.flows }), none)).toBeNull();
  });
});
