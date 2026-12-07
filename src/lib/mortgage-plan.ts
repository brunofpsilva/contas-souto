// The loan month by month (docs/credito-habitacao.md, section 6): the installment of each period,
// what the campaigns take off it, what the bank pays back, insurance and other costs, and what is
// still owed. The one source of the per month, its steps, the MTIC, the APRC and the forecast.
// Rates in percent. Pure functions.

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A period as the plan takes it: its rate (null: unknown) and the bank's installment (null: none). */
export interface PlanPeriod {
  from: number;
  to: number;
  rate: number | null;
  amount: number | null;
}

/** An amount a month, in months `from` to `to`: a discount or money paid back. */
export interface PlanRange {
  from: number;
  to: number;
  amount: number;
}

export interface PlanMonth {
  /** 1-based. */
  month: number;
  /** The contractual installment: the period's, the bank's or the app's. */
  installment: number;
  /** What the campaigns take off it (never more than the installment). */
  discount: number;
  /** The installment less the discount: what the bank takes for it. */
  paid: number;
  /** What the bank pays back into the account. */
  credit: number;
  /** Insurance and other required monthly costs. */
  extras: number;
  /** What it costs: installment − discount + extras − credit. */
  total: number;
  /** Interest, debt paid and debt still owed after this month; null once a period's rate is unknown. */
  interest: number | null;
  principal: number | null;
  balance: number | null;
}

/** The installment that pays `owed` in `months` at the yearly rate `rate` (not rounded). */
function payment(owed: number, rate: number, months: number): number {
  const i = rate / 1200;
  if (months <= 0) return owed;
  return i === 0 ? owed / months : (owed * i) / (1 - (1 + i) ** -months);
}

const sumIn = (ranges: readonly PlanRange[], month: number) => ranges.reduce((s, r) => (r.from <= month && month <= r.to ? s + r.amount : s), 0);

/**
 * The plan of a loan of `amount` over `termMonths`, period by period. At the start of each period
 * the app's installment is the constant one that pays what is still owed, at the period's rate,
 * over the months left (`app`, to the cent; null without the rate). What is owed follows the app's
 * installments, never what is paid after the discounts (the bank takes those on). The installment
 * paid is the bank's, else the app's, else the previous period's. Empty when the first period has
 * neither.
 */
export function monthlyPlan(p: {
  amount: number;
  termMonths: number;
  periods: readonly PlanPeriod[];
  discounts: readonly PlanRange[];
  credits: readonly PlanRange[];
  extras: number;
}): { app: (number | null)[]; months: PlanMonth[] } {
  const app: (number | null)[] = [];
  const months: PlanMonth[] = [];
  let owed: number | null = p.amount;
  let used: number | null = null;
  for (const period of p.periods) {
    const exact: number | null = owed != null && period.rate != null ? payment(owed, period.rate, p.termMonths - period.from + 1) : null;
    app.push(exact == null ? null : round2(exact));
    used = period.amount ?? app.at(-1) ?? used;
    if (used == null) return { app, months: [] };
    const i = period.rate == null ? null : period.rate / 1200;
    for (let month = period.from; month <= period.to; month++) {
      const due: number | null = owed != null && i != null ? owed * i : null;
      const principal: number | null = due != null && exact != null ? exact - due : null;
      owed = owed != null && principal != null ? Math.max(0, owed - principal) : null;
      const discount = Math.min(used, round2(sumIn(p.discounts, month)));
      const credit = round2(sumIn(p.credits, month));
      months.push({
        month,
        installment: used,
        discount,
        paid: round2(used - discount),
        credit,
        extras: p.extras,
        total: round2(used - discount + p.extras - credit),
        interest: due,
        principal,
        balance: owed,
      });
    }
  }
  return { app, months };
}

/** A stretch of months that cost the same, part by part. */
export interface PlanStep {
  from: number;
  to: number;
  installment: number;
  discount: number;
  paid: number;
  credit: number;
  extras: number;
  total: number;
}

/** The plan in steps: each run of months whose installment, discount, credit and extras don't change. */
export function planSteps(months: readonly PlanMonth[]): PlanStep[] {
  const steps: PlanStep[] = [];
  for (const m of months) {
    const last = steps.at(-1);
    if (last && last.installment === m.installment && last.discount === m.discount && last.credit === m.credit && last.extras === m.extras) last.to = m.month;
    else steps.push({ from: m.month, to: m.month, installment: m.installment, discount: m.discount, paid: m.paid, credit: m.credit, extras: m.extras, total: m.total });
  }
  return steps;
}

/** What the first `n` months cost on average (all of them, on a shorter loan). Null without a plan. */
export function averageCost(months: readonly PlanMonth[], n: number): number | null {
  const first = months.slice(0, n);
  return first.length ? round2(first.reduce((s, m) => s + m.total, 0) / first.length) : null;
}

/** Points off the rate on the loan amount, a month, to the cent (how a bank works out "spread zero"). */
export function rateDiscountAmount(amount: number, points: number): number {
  return round2((amount * points) / 1200);
}

/**
 * Whether `ranges` cover months 1 to `termMonths` in order, without gaps or overlaps: the index of
 * the first range that doesn't follow the one before it (or that ends before it starts), the
 * length when the last ends before the term, or null when they cover it.
 */
export function coverageGap(ranges: readonly { fromMonth: number; toMonth: number }[], termMonths: number): number | null {
  let next = 1;
  for (const [k, r] of ranges.entries()) {
    if (r.fromMonth !== next || r.toMonth < r.fromMonth || r.toMonth > termMonths) return k;
    next = r.toMonth + 1;
  }
  return next === termMonths + 1 ? null : ranges.length;
}
