// Monte Carlo forecast (pure functions, tested): instead of "enough / not enough", the chance of
// reaching each milestone with the reserve intact, and the P10–P90 band of the balance chart.
//
// - 2000 paths. The window's real cycles are drawn (with replacement) in blocks of 3 consecutive
//   ones, because bad months tend to come together (works, rising prices, an expensive summer);
//   the window wraps around. Only cycles with transactions are drawn. A drawn cycle's day-to-day
//   (other income − spending − rent) replaces the usual amount. Fixed salaries,
//   annual income and hand-written amounts stay as in the forecast. Without fixed salaries, the
//   salaries of the drawn cycle count too.
// - Current cycle: only the spending still to come is drawn, from what was spent over the same
//   last days of a window cycle; the rest is as in the forecast.
// - Planned expenses, milestones and the chosen mortgage count exactly as in forecast.ts.
// - A path keeps the reserve up to a milestone if the balance is never below it until right after
//   that milestone (at the end of each month and right before and after each milestone).
// - Fixed seed: the same data gives the same numbers on every visit.

import type { Forecast } from "./forecast";
import type { Milestone } from "./milestones";
import type { Trend } from "./trend";

export interface Percentiles {
  p10: number;
  p50: number;
  p90: number;
}

export interface SimulatedMonth extends Percentiles {
  month: string;
}

export interface SimulatedMilestone extends Percentiles {
  kind: Milestone;
  /** Share of paths (0–1) that keep the reserve from today until right after this milestone. */
  probability: number;
}

export interface Simulation {
  runs: number;
  /** Balance at the end of each forecast month. */
  months: SimulatedMonth[];
  /** Balance right after each milestone's payments, in date order. */
  milestones: SimulatedMilestone[];
}

export const RUNS = 2000;
/** Consecutive cycles drawn together. */
export const BLOCK = 3;
const SEED = 20261201;

/** Mulberry32: a small seeded generator of numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

function percentiles(values: number[]): Percentiles {
  const o = [...values].sort((a, b) => a - b);
  const at = (q: number) => round(o[Math.round(q * (o.length - 1))]);
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9) };
}

export type SimulationTrend = Pick<Trend, "components" | "currentCycle" | "spendingByCycle" | "flows" | "window">;

/**
 * Each month's day-to-day split in two: the part that stays as in the forecast and, for each
 * window cycle, the net of the parts that are drawn.
 */
export function dayToDay(trend: SimulationTrend, months: readonly string[]): { fixed: number; drawn: number[] }[] {
  const flowOf = new Map(trend.flows.map((f) => [f.month, f]));
  const overrideOf = new Map<string, number | null>(trend.spendingByCycle.map((g) => [g.month, g.override]));
  const size = trend.currentCycle.byCycle.length;
  return months.map((month) => {
    const f = flowOf.get(month);
    if (!f) return { fixed: 0, drawn: [] };
    const current = month === trend.currentCycle.month;
    const override = overrideOf.get(month) ?? null;
    let fixed = f.income.base - f.outgoings.base;
    const drawn = new Array<number>(size).fill(0);
    for (const c of trend.components) {
      const sign = c.direction === "in" ? 1 : -1;
      let base: number;
      let values: number[];
      if (c.id === "spending" && override == null) {
        base = current ? trend.currentCycle.spendingLeft : c.value.base;
        values = current ? trend.currentCycle.byCycle.map((x) => x.amount) : c.values.map((v) => v.amount);
      } else if ((c.id === "rent" && override == null) || c.id === "otherIncome" || (c.id === "salaries" && c.rule.kind !== "fixed")) {
        if (current) continue;
        base = c.value.base;
        values = c.values.map((v) => v.amount);
      } else continue;
      fixed -= sign * base;
      values.forEach((v, j) => (drawn[j] += sign * v));
    }
    return { fixed, drawn };
  });
}

export function simulate(f: Forecast, trend: SimulationTrend, { runs = RUNS, seed = SEED, block = BLOCK } = {}): Simulation | null {
  const available = f.summary.available;
  // Indexes of the window cycles with transactions: an empty cycle would count as no spending at all.
  const cycles = trend.currentCycle.byCycle.flatMap((c, i) => (trend.window.withData.includes(c.month) ? [i] : []));
  if (available == null || !f.hasFlows || !f.months.length || !cycles.length) return null;

  const flows = dayToDay(
    trend,
    f.months.map((m) => m.month),
  );
  const paidAt = new Map(f.milestones.map((m) => [m.kind, m.unpaid]));
  const byMonth = f.months.map(() => [] as number[]);
  const byMilestone = new Map(f.milestones.filter((m) => m.after).map((m) => [m.kind, { values: [] as number[], kept: 0 }]));
  const random = seededRandom(seed);

  for (let r = 0; r < runs; r++) {
    let balance = available;
    let kept = true;
    let start = 0;
    f.months.forEach((m, i) => {
      if (i % block === 0) start = Math.floor(random() * cycles.length);
      const j = cycles[(start + (i % block)) % cycles.length];
      balance += flows[i].fixed + (flows[i].drawn[j] ?? 0) - m.loan - m.expenses;
      // Before the month's milestones, then after each one, in date order.
      let running = balance + m.atMilestones;
      if (running < f.reserve) kept = false;
      for (const kind of m.milestones) {
        running -= paidAt.get(kind) ?? 0;
        if (running < f.reserve) kept = false;
        const s = byMilestone.get(kind);
        if (s) {
          s.values.push(running);
          if (kept) s.kept++;
        }
      }
      if (balance < f.reserve) kept = false;
      byMonth[i].push(balance);
    });
  }

  return {
    runs,
    months: f.months.map((m, i) => ({ month: m.month, ...percentiles(byMonth[i]) })),
    milestones: [...byMilestone].map(([kind, s]) => ({ kind, probability: s.kept / runs, ...percentiles(s.values) })),
  };
}
