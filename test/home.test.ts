import { describe, expect, test } from "vitest";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { computeForecast, type ForecastExpense } from "@/lib/forecast";
import { afterMilestones, milestoneCards } from "@/lib/home";

const today = new Date("2026-10-20T12:00:00Z"); // October cycle (the next one starts on the 26th)
const e = (amount: number, month: string): ForecastExpense => ({ amount, month, status: "planned" });
const atDeed = (amount: number): ForecastExpense => ({ amount, month: "2026-12", status: "planned", atDeed: true });
const atConstruction = (amount: number): ForecastExpense => ({ amount, month: "2027-03", status: "planned", atConstructionEnd: true });
const dates = { deedDate: "2026-12-15", constructionEndDate: "2027-03-20" };

describe("milestoneCards", () => {
  const TODAY = "2026-10-20";

  test("each unpaid expense goes to its milestone or the first one in its month or later", () => {
    const expenses = [
      e(1000, "2026-09"), // overdue: counts from now, so before the deed
      e(2000, "2026-12"), // same month as the deed: counts before it
      atDeed(12000),
      e(500, "2027-01"),
      atConstruction(15000),
      e(300, "2027-05"), // after the last milestone: in no card
      { amount: 999, month: "2026-11", status: "paid" as const },
    ];
    const f = computeForecast({ today, available: 40000, expenses, ...dates });
    expect(milestoneCards(f, expenses, TODAY)).toEqual([
      {
        kind: "deed",
        date: "2026-12-15",
        daysLeft: 56,
        since: null,
        toPay: 15000,
        toPayCount: 3,
        items: [expenses[0], expenses[1], expenses[2]],
        balanceAfter: 25000,
        worstAfter: 25000,
        tone: "neutral",
      },
      {
        kind: "construction",
        date: "2027-03-20",
        daysLeft: 151,
        since: "deed",
        toPay: 15500,
        toPayCount: 2,
        items: [expenses[3], expenses[4]],
        balanceAfter: 9500,
        worstAfter: 9500,
        tone: "neutral",
      },
    ]);
  });

  test("the balance after is red below zero and amber below the reserve", () => {
    const short = computeForecast({ today, available: 10000, reserve: 1000, expenses: [atDeed(12000)], deedDate: dates.deedDate });
    expect(milestoneCards(short, [atDeed(12000)], TODAY)[0]).toMatchObject({ balanceAfter: -2000, tone: "negative" });
    const low = computeForecast({ today, available: 10000, reserve: 5000, expenses: [atDeed(6000)], deedDate: dates.deedDate });
    expect(milestoneCards(low, [atDeed(6000)], TODAY)[0]).toMatchObject({ balanceAfter: 4000, tone: "warning" });
  });

  test("without balances there is no balance after; without dates there are no cards", () => {
    const f = computeForecast({ today, available: null, expenses: [atDeed(100)], deedDate: dates.deedDate });
    expect(milestoneCards(f, [atDeed(100)], TODAY)[0]).toMatchObject({ toPay: 100, balanceAfter: null, tone: "neutral" });
    expect(milestoneCards(computeForecast({ today, available: 100, expenses: [e(50, "2026-11")] }), [e(50, "2026-11")], TODAY)).toEqual([]);
  });

  test("the expenses after the last milestone make a last step, so the timeline adds up to all that is unpaid", () => {
    const expenses = [e(1000, "2026-11"), atDeed(12000), atConstruction(15000), e(300, "2027-05"), e(200, "2027-04"), e(50, "2027-03")];
    const f = computeForecast({ today, available: 40000, reserve: 20000, expenses, ...dates });
    // The March one goes with the end of construction (same month); April and May are after it.
    expect(afterMilestones(f, expenses)).toEqual({
      since: "construction",
      month: "2027-05",
      toPay: 500,
      toPayCount: 2,
      items: [expenses[3], expenses[4]],
      balance: 11450,
      tone: "warning",
    });
    const inCards = milestoneCards(f, expenses, TODAY).reduce((s, c) => s + c.toPay, 0);
    expect(inCards + afterMilestones(f, expenses)!.toPay).toBe(f.summary.unpaid);
  });

  test("no last step without milestones or with nothing after them", () => {
    expect(afterMilestones(computeForecast({ today, available: 100, expenses: [e(50, "2027-05")] }), [e(50, "2027-05")])).toBeNull();
    const f = computeForecast({ today, available: 100, expenses: [atDeed(50)], deedDate: dates.deedDate });
    expect(afterMilestones(f, [atDeed(50)])).toBeNull();
  });

  test("the worst case after a milestone is its pessimistic balance", () => {
    const r = (base: number, optimistic: number, pessimistic: number) => ({ base, optimistic, pessimistic });
    const flows = ["2026-10", "2026-11", "2026-12"].map((month) => ({ month, income: r(3000, 3200, 2800), outgoings: r(2000, 1800, 2500) }));
    const f = computeForecast({ today, available: 10000, expenses: [atDeed(5000)], deedDate: dates.deedDate, flows });
    expect(milestoneCards(f, [atDeed(5000)], TODAY)[0]).toMatchObject({ balanceAfter: 8000, worstAfter: 5900 });
  });

  test("days left", () => {
    expect([0, 1, 5, -1, -3].map(pt.home.daysLeft)).toEqual(["Hoje", "Amanhã", "Faltam 5 dias", "Ontem", "Há 3 dias"]);
    expect([0, 1, 5, -3].map(en.home.daysLeft)).toEqual(["Today", "Tomorrow", "In 5 days", "3 days ago"]);
  });
});

describe("Home summary", () => {
  // The status ("Enough for everything") and the balance under it (summary.finalBalance) come from
  // the same forecast, with salaries: one can't say "enough" while the other is below the reserve.
  const flows = (income: number, outgoings: number) =>
    ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"].map((month) => ({
      month,
      income: { base: income, optimistic: income, pessimistic: income },
      outgoings: { base: outgoings, optimistic: outgoings, pessimistic: outgoings },
    }));
  const cases = [
    // Salaries cover what today's balance doesn't: before, "enough" sat next to a red −5 000.
    { available: 10000, reserve: 0, expenses: [e(15000, "2027-03")], flows: flows(3000, 1000) },
    { available: 10000, reserve: 2000, expenses: [atDeed(9000)], flows: flows(500, 0) },
    { available: 10000, reserve: 0, expenses: [atDeed(12000)], flows: [] },
    { available: 10000, reserve: 5000, expenses: [atDeed(6000), atConstruction(1000)], flows: flows(1000, 1500) },
    { available: 3000, reserve: 0, expenses: [e(4000, "2026-11")], flows: flows(2000, 0) },
  ];

  test.each(cases)("status and final balance agree (%#)", ({ flows, ...input }) => {
    const s = computeForecast({ today, ...input, ...dates, flows }).summary;
    const final = s.finalBalance!;
    if (s.status === "ok" || s.status === "nothing-to-pay") expect(final).toBeGreaterThanOrEqual(input.reserve);
    if (final < 0) expect(s.status).toBe("short");
    else if (final < input.reserve) expect(s.status).not.toMatch(/ok|nothing-to-pay/);
  });

  test("the case that used to contradict: enough for everything, and the balance at the end is positive", () => {
    const s = computeForecast({ today, ...cases[0], ...dates }).summary;
    expect(s.status).toBe("ok");
    expect(s.available! - s.unpaid).toBe(-5000);
    expect(s.finalBalance).toBe(10000 + 6 * 2000 - 15000);
  });
});
