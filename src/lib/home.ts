// What the Home screen shows under the total: one card per upcoming milestone (pure function,
// tested). Balances come from the forecast; no new sums.
import { daysBetween } from "./cycle";
import { countExpenses, milestoneOf, type Forecast, type ForecastExpense } from "./forecast";
import type { Milestone } from "./milestones";

export interface MilestoneCard<T extends ForecastExpense = ForecastExpense> {
  kind: Milestone;
  date: string;
  /**
   * Days from today to the milestone (0 = today). Negative when the date has passed but is
   * still in the current cycle, so the forecast still counts it.
   */
  daysLeft: number;
  /** The previous milestone, when there is one: "to pay" counts from there. */
  since: Milestone | null;
  /** Unpaid expenses from today (or the previous milestone) up to and including this one. */
  toPay: number;
  toPayCount: number;
  /** The unpaid expenses behind toPay, in the order given. */
  items: T[];
  /** Projected balance right after this milestone's payments. null without balances. */
  balanceAfter: number | null;
  /** The same balance in the pessimistic scenario. null without balances. */
  worstAfter: number | null;
  /** "negative" below zero, "warning" below the reserve. */
  tone: "negative" | "warning" | "neutral";
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * One card per upcoming milestone, in date order. Each unpaid expense goes to the milestone it
 * is paid at or, otherwise, to the first milestone in its month or later (an overdue one counts
 * from the current month), the same order the forecast uses. Expenses after the last milestone
 * are in no card.
 */
export function milestoneCards<T extends ForecastExpense>(f: Forecast, expenses: readonly T[], today: string): MilestoneCard<T>[] {
  const cards = f.milestones;
  const totals = cards.map(() => ({ amount: 0, list: [] as T[] }));
  for (const e of expenses) {
    if (e.status === "paid") continue;
    const own = milestoneOf(e);
    const ownIndex = own ? cards.findIndex((m) => m.kind === own) : -1;
    const month = e.month < f.currentMonth ? f.currentMonth : e.month;
    const i = ownIndex >= 0 ? ownIndex : cards.findIndex((m) => m.month >= month);
    if (i < 0) continue;
    totals[i].amount += e.amount;
    totals[i].list.push(e);
  }
  return cards.map((m, i) => {
    const balanceAfter = m.after?.base ?? null;
    const tone = toneOf(balanceAfter, f.reserve);
    return {
      kind: m.kind,
      date: m.date,
      daysLeft: daysBetween(today, m.date),
      since: i > 0 ? cards[i - 1].kind : null,
      toPay: round(totals[i].amount),
      toPayCount: countExpenses(totals[i].list),
      items: totals[i].list,
      balanceAfter,
      worstAfter: m.after?.pessimistic ?? null,
      tone,
    };
  });
}

/** The last step of the timeline: unpaid expenses after the last milestone, up to the end of the forecast. */
export interface AfterMilestones<T extends ForecastExpense = ForecastExpense> {
  /** The milestone they come after. */
  since: Milestone;
  /** Last month of the forecast (the month of the last expense). */
  month: string;
  toPay: number;
  toPayCount: number;
  items: T[];
  /** Projected balance at the end of that month (with day-to-day flows). null without balances. */
  balance: number | null;
  tone: MilestoneCard["tone"];
}

/**
 * The unpaid expenses that milestoneCards leaves out: those after the last milestone (by their
 * month, or paid at a milestone that has passed). null without milestones or when there are none.
 * Expenses beyond the forecast limit stay out, as in the forecast.
 */
export function afterMilestones<T extends ForecastExpense>(f: Forecast, expenses: readonly T[]): AfterMilestones<T> | null {
  const last = f.milestones.at(-1);
  const end = f.months.at(-1);
  if (!last || !end) return null;
  const list = expenses.filter((e) => {
    if (e.status === "paid") return false;
    const own = milestoneOf(e);
    if (own && f.milestones.some((m) => m.kind === own)) return false;
    return e.month > last.month && e.month <= end.month;
  });
  if (list.length === 0) return null;
  return {
    since: last.kind,
    month: end.month,
    toPay: round(list.reduce((s, e) => s + e.amount, 0)),
    toPayCount: countExpenses(list),
    items: list,
    balance: end.balance,
    tone: toneOf(end.balance, f.reserve),
  };
}

/** "negative" below zero, "warning" below the reserve. */
function toneOf(balance: number | null, reserve: number): MilestoneCard["tone"] {
  return balance == null ? "neutral" : balance < 0 ? "negative" : reserve > 0 && balance < reserve ? "warning" : "neutral";
}
