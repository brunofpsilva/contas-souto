// Mortgage offers: the figures the bank didn't give, calculated from the ones it did; what each
// offer costs and in which order they are shown (docs/credito-habitacao.md, section 6).
// The bank's figures always win; the app's own result only fills the gaps or warns.
import type { Messages } from "@/i18n/config";
import type { Clawback, InstallmentDiscount, InstallmentPeriod, MonthlyCredit, OfferCondition, OfferPerk, RateIndex, RateType } from "./domain";
import { euriborOn, type EuriborHistory } from "./euribor";
import { purchaseTaxes } from "./house-taxes";
import { amortize, annuity, aprc, COMMISSION_STAMP_DUTY, loanStampDuty, type RatePhase } from "./mortgage-math";
import { averageCost, monthlyPlan, rateDiscountAmount, type PlanMonth } from "./mortgage-plan";
import { shortDate } from "./format";
import { dayOf } from "./months";

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** An offer's figures as saved: null where the bank (or whoever typed it) gave nothing. */
export interface OfferFigures {
  amount: number;
  termMonths: number;
  rateType: RateType;
  indexValue: number | null;
  spread: number | null;
  fixedRate: number | null;
  fixedYears: number | null;
  tan: number | null;
  taeg: number | null;
  /**
   * The installment of the first period and, on a mixed rate, of the first variable one: only read
   * when there are no `installmentPeriods` (a simulation from before them, or a tool's old fields).
   */
  installment: number | null;
  installmentAfter: number | null;
  /** The installment month by month; empty or missing: from the two fields above and `fixedYears`. */
  installmentPeriods?: readonly InstallmentPeriod[];
  installmentDiscounts?: readonly InstallmentDiscount[];
  monthlyCredits?: readonly MonthlyCredit[];
  clawback?: Clawback | null;
  insuranceMonthly: number | null;
  otherMonthly: number | null;
  mtic: number | null;
  upfrontCosts: { name: string; amount: number }[];
  /** What the bank offers; an amount at the deed lowers what is paid there. */
  perks: OfferPerk[];
  /** Commission on paying early, in percent: in the fixed-rate years and in the variable ones. */
  earlyRepaymentFixed: number | null;
  earlyRepaymentVariable: number | null;
}

/**
 * The most a bank can charge for paying part of a home loan early, in percent of what is paid
 * (Decreto-Lei 74-A/2017, article 23): 2 % while the rate is fixed. While it is variable, nothing:
 * the Orçamento do Estado for 2027, passed on 24 Nov 2026, ends the commission from 2027 (the 0,5 %
 * of 2026 was its maximum before). The stamp duty on the commission is added on top.
 */
export const EARLY_REPAYMENT_MAX = { fixed: 2, variable: 0 } as const;

/**
 * One figure of an offer: the bank's, or the app's when the bank gave none (`calculated`). When
 * the bank's differs from the app's beyond the tolerance, `expected` has the app's.
 */
export interface Figure {
  value: number | null;
  calculated: boolean;
  expected?: number;
}

/** A period of the installment with its rate and installment: the bank's, or the app's (`calculated`). */
export interface ResolvedPeriod {
  from: number;
  to: number;
  kind: "fixed" | "variable";
  rate: Figure;
  installment: Figure;
  label: string | null;
}

/** A campaign with what it takes off a month: the bank's amount, or the app's from the points. */
export interface ResolvedDiscount {
  from: number;
  to: number;
  amount: Figure;
  rateDiscount: number | null;
  label: string;
}

export interface ResolvedOffer {
  indexValue: Figure;
  spread: Figure;
  fixedRate: Figure;
  /** On a mixed rate, the TAN of the fixed years. */
  tan: Figure;
  /** Mixed rate: Euribor + spread, after the fixed years. */
  tanAfter: number | null;
  /** The first period's installment and, on a mixed rate, the first variable period's. */
  installment: Figure;
  installmentAfter: Figure;
  periods: ResolvedPeriod[];
  discounts: ResolvedDiscount[];
  /** The loan month by month: empty when the first installment can't be known. */
  plan: PlanMonth[];
  /** What the first month costs: installment − discounts + insurance + other − what is paid back. */
  perMonth: number | null;
  /** What the first FIRST_YEARS years cost a month, on average. */
  average: number | null;
  taeg: Figure;
  mtic: Figure;
  /** Stamp duty on the loan, added to the costs at the deed; null when a cost already has it. */
  loanStampDuty: number | null;
  /** Costs at the deed, the stamp duty on the loan included. */
  upfrontTotal: number;
  /**
   * Commission on paying early in the fixed years (fixed and mixed rates) and in the variable ones
   * (variable and mixed): the bank's, or the law's most. A bank's above the law's has it in `expected`.
   */
  earlyRepaymentFixed: Figure;
  earlyRepaymentVariable: Figure;
}

const NONE: Figure = { value: null, calculated: false };

/** The bank's value if there is one (checked against the app's), otherwise the app's. */
function pick(bank: number | null, app: number | null, tolerance: (app: number) => number = () => Infinity): Figure {
  if (bank != null) {
    return app != null && Math.abs(bank - app) > tolerance(app) + 1e-9 ? { value: bank, calculated: false, expected: app } : { value: bank, calculated: false };
  }
  return { value: app, calculated: app != null };
}

/** Whether one of the costs is already the stamp duty ("Imposto do selo", "Stamp duty"). */
export function hasStampDuty(costs: readonly { name: string }[]): boolean {
  return costs.some((c) =>
    /imposto d[eo] selo|stamp duty/.test(
      c.name
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase(),
    ),
  );
}

/**
 * Fills in what the bank didn't give:
 * - the Euribor: TAN − spread when both are there, otherwise the ECB's for the simulation's date
 *   (`euribor`, from offerEuribor);
 * - spread ↔ TAN through the Euribor (variable); fixed rate ↔ TAN (fixed and mixed);
 * - the installment from the amount, the term and the TAN; on a mixed rate, the one after the
 *   fixed years from what is still owed, at the Euribor + spread;
 * - the stamp duty on the loan, the APRC and the MTIC from all of the above.
 * Tolerances for the warnings: 0,01 points on the TAN, 1 € or 0,5 % on the installment, 0,2 points
 * on the APRC and 2 % on the MTIC (insurance that falls with the debt, rounding).
 */
export function resolveOffer(o: OfferFigures, euribor: number | null): ResolvedOffer {
  let indexValue = NONE;
  let spread = NONE;
  let fixedRate = NONE;
  let tan: Figure;
  let tanAfter: number | null = null;

  if (o.rateType === "variable") {
    indexValue = pick(o.indexValue, o.tan != null && o.spread != null ? round3(o.tan - o.spread) : euribor);
    const index = indexValue.value;
    spread = pick(o.spread, o.tan != null && index != null ? round3(o.tan - index) : null);
    tan = pick(o.tan, index != null && spread.value != null ? round3(index + spread.value) : null, () => 0.01);
  } else {
    fixedRate = pick(o.fixedRate, o.tan);
    tan = pick(o.tan, o.fixedRate, () => 0.01);
    if (o.rateType === "mixed") {
      indexValue = pick(o.indexValue, euribor);
      spread = pick(o.spread, null);
      if (indexValue.value != null && spread.value != null) tanAfter = round3(indexValue.value + spread.value);
    }
  }

  // Each period at its own rate (or, without one, the TAN of the fixed years, then Euribor + spread),
  // with the installment the bank states for it or the app's, on what is still owed then.
  const n = o.termMonths;
  const fixedMonths = fixedMonthsOf(o);
  const given = periodsOf(o);
  const periods: ResolvedPeriod[] = given.map((p) => {
    const kind: ResolvedPeriod["kind"] = o.rateType === "variable" || (o.rateType === "mixed" && p.fromMonth > fixedMonths) ? "variable" : "fixed";
    return { from: p.fromMonth, to: p.toMonth, kind, rate: pick(p.rate, kind === "variable" && o.rateType === "mixed" ? tanAfter : tan.value), installment: NONE, label: p.label || null };
  });
  const discounts: ResolvedDiscount[] = (o.installmentDiscounts ?? []).map((d) => ({
    from: d.fromMonth,
    to: d.toMonth,
    amount: pick(d.amount, d.rateDiscount != null ? rateDiscountAmount(o.amount, d.rateDiscount) : null, () => 0.01),
    rateDiscount: d.rateDiscount,
    label: d.label,
  }));
  const { app, months: plan } = monthlyPlan({
    amount: o.amount,
    termMonths: n,
    periods: periods.map((p, k) => ({ from: p.from, to: p.to, rate: p.rate.value, amount: given[k].amount })),
    discounts: discounts.flatMap((d) => (d.amount.value != null ? [{ from: d.from, to: d.to, amount: d.amount.value }] : [])),
    credits: (o.monthlyCredits ?? []).map((c) => ({ from: c.fromMonth, to: c.toMonth, amount: c.amount })),
    extras: (o.insuranceMonthly ?? 0) + (o.otherMonthly ?? 0),
  });
  // The bank's installment is checked to the cent against the app's.
  periods.forEach((p, k) => (p.installment = pick(given[k].amount, app[k] ?? null, () => 0.01)));
  const installment = periods[0]?.installment ?? NONE;
  const installmentAfter = (o.rateType === "mixed" && periods.find((p) => p.kind === "variable")?.installment) || NONE;

  const stamp = hasStampDuty(o.upfrontCosts) ? null : loanStampDuty(o.amount, n);
  const upfrontTotal = round2(o.upfrontCosts.reduce((s, c) => s + c.amount, 0) + (stamp ?? 0));

  // What is really paid each month: campaigns and money paid back included.
  const payments = plan.map((m) => m.total);
  const appTaeg = payments.length ? aprc(o.amount - upfrontTotal, payments) : null;
  const appMtic = payments.length ? round2(payments.reduce((s, p) => s + p, 0) + upfrontTotal) : null;

  return {
    indexValue,
    spread,
    fixedRate,
    tan,
    tanAfter,
    installment,
    installmentAfter,
    periods,
    discounts,
    plan,
    perMonth: plan[0]?.total ?? null,
    average: averageCost(plan, FIRST_YEARS * 12),
    taeg: pick(o.taeg, appTaeg, () => 0.2),
    mtic: pick(o.mtic, appMtic, (a) => a * 0.02),
    loanStampDuty: stamp,
    upfrontTotal,
    earlyRepaymentFixed: o.rateType === "variable" ? NONE : upToLaw(o.earlyRepaymentFixed, EARLY_REPAYMENT_MAX.fixed),
    earlyRepaymentVariable: o.rateType === "fixed" ? NONE : upToLaw(o.earlyRepaymentVariable, EARLY_REPAYMENT_MAX.variable),
  };
}

/** A commission the law caps: the bank's, warned when above the law's most; without it, the most. */
function upToLaw(bank: number | null, most: number): Figure {
  if (bank == null) return { value: most, calculated: true };
  return bank > most + 1e-9 ? { value: bank, calculated: false, expected: most } : { value: bank, calculated: false };
}

/**
 * The ECB's Euribor for a saved simulation: the one saved with it or, for those saved before the
 * app kept it (or while the ECB didn't answer), the one of its date in `history`. Null on a fixed rate.
 */
export function offerEuribor(
  o: { rateType: RateType; rateIndex: RateIndex | null; referenceEuribor: number | null; receivedOn: string | null; createdAt: Date },
  history: EuriborHistory,
): number | null {
  if (o.rateType === "fixed") return null;
  return o.referenceEuribor ?? euriborOn(history, o.rateIndex, o.receivedOn ?? dayOf(o.createdAt))?.value ?? null;
}

/**
 * Months at the fixed rate: on a mixed rate, the fixed years (without them, the first period, when
 * there are more); the whole term otherwise.
 */
function fixedMonthsOf(o: Pick<OfferFigures, "rateType" | "fixedYears" | "termMonths" | "installmentPeriods">): number {
  if (o.rateType !== "mixed") return o.termMonths;
  if (o.fixedYears) return Math.min(o.fixedYears * 12, o.termMonths);
  const periods = o.installmentPeriods ?? [];
  return periods.length > 1 ? periods[0].toMonth : o.termMonths;
}

/**
 * The periods of the installment as they were before there were periods: the fixed years (or the
 * whole term) with `installment` and, on a mixed rate, the rest with `installmentAfter`; the rates
 * left to the app. Also how a tool's old fields become periods (src/lib/connector.ts) and what the
 * migration that brought the periods did (drizzle/0016).
 */
export function legacyPeriods(o: Pick<OfferFigures, "rateType" | "fixedYears" | "termMonths" | "installment" | "installmentAfter">): InstallmentPeriod[] {
  const n = o.termMonths;
  const fixed = fixedMonthsOf({ ...o, installmentPeriods: [] });
  const periods: InstallmentPeriod[] = [{ fromMonth: 1, toMonth: fixed, rate: null, amount: o.installment }];
  if (o.rateType === "mixed" && fixed < n) periods.push({ fromMonth: fixed + 1, toMonth: n, rate: null, amount: o.installmentAfter });
  return periods;
}

/** The offer's periods: its own or, without them, those of its two installment fields. */
export function periodsOf(o: OfferFigures): readonly InstallmentPeriod[] {
  return o.installmentPeriods?.length ? o.installmentPeriods : legacyPeriods(o);
}

/** A stretch of the loan with the same rate: months `from` to `to` (1-based), at `rate` (the TAN). */
export interface Phase {
  from: number;
  to: number;
  kind: "fixed" | "variable";
  rate: number | null;
  installment: Figure;
}

/** The periods of the installment, each with its rate (as the app has it) and its installment. */
export function offerPhases(_o: OfferFigures, r: ResolvedOffer): Phase[] {
  return r.periods.map((p) => ({ from: p.from, to: p.to, kind: p.kind, rate: p.rate.value, installment: p.installment }));
}

/**
 * The installment of the variable stretch with another Euribor (today's, or one point more): on
 * the whole amount (variable), or on what is still owed when the variable rate starts (mixed).
 * Null on a fixed rate or without the spread.
 */
export function installmentWithEuribor(o: OfferFigures, r: ResolvedOffer, euribor: number): number | null {
  const spread = r.spread.value;
  if (o.rateType === "fixed" || spread == null) return null;
  const n = o.termMonths;
  if (o.rateType === "variable") return annuity(o.amount, euribor + spread, n);
  const start = r.periods.find((p) => p.kind === "variable")?.from;
  const owed = start != null ? r.plan[start - 2]?.balance : null;
  return owed == null || start == null ? null : annuity(owed, euribor + spread, n - start + 1);
}

/** The house purchase, as saved in the settings. */
export interface House {
  housePrice: number | null;
  depositPaid: number | null;
  youngBuyerShare: number;
}

/** What the bank's perks are worth at the deed: money received there, or not paid. */
export function perksAtDeed(perks: readonly OfferPerk[]): number {
  return round2(perks.reduce((s, p) => s + (p.atDeed ?? 0), 0));
}

/**
 * What is paid at the deed with this offer: the rest of the price (price − deposit − loan, never
 * below zero), the purchase taxes and the offer's own costs (the stamp duty on the loan included),
 * less what the bank's perks are worth there (`perks`), never below zero in all. Without the house
 * price, only the offer's costs and perks.
 */
export function atDeed(
  o: Pick<OfferFigures, "amount" | "perks">,
  r: Pick<ResolvedOffer, "upfrontTotal">,
  house: House,
): { rest: number | null; taxes: number | null; perks: number; total: number } {
  const perks = perksAtDeed(o.perks);
  if (house.housePrice == null || house.housePrice <= 0) return { rest: null, taxes: null, perks, total: Math.max(0, round2(r.upfrontTotal - perks)) };
  const rest = Math.max(0, round2(house.housePrice - (house.depositPaid ?? 0) - o.amount));
  const t = purchaseTaxes(house.housePrice, house.youngBuyerShare);
  const taxes = round2(t.imt + t.stampDuty);
  return { rest, taxes, perks, total: Math.max(0, round2(rest + taxes + r.upfrontTotal - perks)) };
}

/** Years shown in "the first years" of a loan that isn't mixed (the US Loan Estimate uses 5). */
export const FIRST_YEARS = 5;

/**
 * The first years of the loan (the fixed ones on a mixed rate): what leaves the accounts in them
 * (installments, insurance, other monthly costs) and how much of the debt they pay off. Null
 * without the TAN or the installment.
 */
export function firstYears(o: OfferFigures, r: ResolvedOffer): { years: number; fixed: boolean; paid: number; principal: number } | null {
  const fixed = o.rateType === "mixed" && fixedMonthsOf(o) < o.termMonths;
  const months = fixed ? fixedMonthsOf(o) : Math.min(FIRST_YEARS * 12, o.termMonths);
  const owed = r.plan[months - 1]?.balance;
  if (owed == null) return null;
  return {
    years: Math.round((months / 12) * 10) / 10,
    fixed,
    paid: round2(r.plan.slice(0, months).reduce((s, m) => s + m.total, 0)),
    principal: round2(o.amount - owed),
  };
}

/** The amount of the prepayment examples on a simulation's page. */
export const PREPAYMENT_EXAMPLE = 20_000;

/** Paying `amount` early at one moment of the loan, and what it is worth either way the bank allows. */
export interface PrepaymentExample {
  /** Installments paid before it. */
  after: number;
  /** The rate at that moment. */
  kind: "fixed" | "variable";
  /** The commission, in percent (the bank's or the law's), and what it costs with its stamp duty. */
  rate: Figure;
  fee: number;
  /** Keeping the end: how much less each installment is, and the interest saved less the commission. */
  lowerInstallment: { less: number; saved: number };
  /** Keeping the installment: how many months sooner it ends, and the interest saved less the commission. */
  shorterTerm: { months: number; saved: number };
}

/**
 * Paying `amount` early: on a mixed rate, once in the fixed years (after a year, or half of them
 * when they are fewer than two) and once as the variable rate starts; on the other rates, after a
 * year. The rates are the simulation's to the end (its Euribor; insurance is left out), so the
 * figures are a guide, with "≈". Empty without the rates, or when the loan is too short for it.
 */
export function prepaymentExamples(o: OfferFigures, r: ResolvedOffer, amount = PREPAYMENT_EXAMPLE): PrepaymentExample[] {
  const phases = offerPhases(o, r);
  if (phases.some((p) => p.rate == null)) return [];
  const rates: RatePhase[] = phases.map((p) => ({ months: p.to - p.from + 1, rate: p.rate! }));
  const base = amortize(o.amount, rates);
  if (!base) return [];

  const variable = o.rateType === "mixed" ? phases.find((p) => p.kind === "variable") : undefined;
  const moments: { after: number; kind: "fixed" | "variable" }[] = variable
    ? [
        { after: Math.min(12, Math.floor((variable.from - 1) / 2)), kind: "fixed" },
        { after: variable.from - 1, kind: "variable" },
      ]
    : [{ after: Math.min(12, o.termMonths - 1), kind: phases[0].kind }];

  return moments.flatMap(({ after, kind }): PrepaymentExample[] => {
    if (after < 1) return [];
    // What is still owed then: the example can't pay more than that.
    const now = amortize(o.amount, rates, { after, amount: 0, change: "installment" });
    const lower = amortize(o.amount, rates, { after, amount, change: "installment" });
    const shorter = amortize(o.amount, rates, { after, amount, change: "term" });
    if (!now?.installmentAfter || !lower || lower.installmentAfter == null || !shorter) return [];
    const rate = kind === "fixed" ? r.earlyRepaymentFixed : r.earlyRepaymentVariable;
    const fee = round2(((amount * (rate.value ?? 0)) / 100) * (1 + COMMISSION_STAMP_DUTY));
    return [
      {
        after,
        kind,
        rate,
        fee,
        lowerInstallment: { less: round2(now.installmentAfter - lower.installmentAfter), saved: round2(base.interest - lower.interest - fee) },
        shorterTerm: { months: base.months - shorter.months, saved: round2(base.interest - shorter.interest - fee) },
      },
    ];
  });
}

/**
 * The conditions that only lower the rate, and what the first stretch would cost per month
 * without them: the rate up by the points the bank gave for each (summed). Null when none has them.
 */
export function withoutConditions(
  o: OfferFigures & { conditions: readonly OfferCondition[] },
  r: ResolvedOffer,
): { points: number; perMonth: number | null } | null {
  const points = round3(o.conditions.reduce((s, c) => s + (!c.required && c.rateIncrease ? c.rateIncrease : 0), 0));
  if (!(points > 0)) return null;
  // The first month, as "Por mês": the first period's installment at the higher rate, with the same campaigns and money paid back.
  const rate = r.periods[0]?.rate.value;
  const first = r.plan[0];
  const monthly = rate == null ? null : perMonth(annuity(o.amount, rate + points, o.termMonths), o);
  return { points, perMonth: monthly == null || !first ? monthly : round2(monthly - first.discount - first.credit) };
}

/** What leaves the accounts every month: installment, insurance and other required costs. */
export function perMonth(installment: number | null, o: { insuranceMonthly: number | null; otherMonthly: number | null }): number | null {
  return installment == null ? null : round2(installment + (o.insuranceMonthly ?? 0) + (o.otherMonthly ?? 0));
}

/**
 * What the list and the comparison show of an offer: its figures, the first month and the first
 * years' average, from which year and how much per month after the fixed years (mixed), whether
 * what it costs changes before that (`steps`: campaigns, money paid back, more periods), and what
 * is paid at the deed.
 */
export function offerSummary(o: OfferFigures, euribor: number | null, house: House) {
  const resolved = resolveOffer(o, euribor);
  const after = o.rateType === "mixed" ? resolved.periods.find((p) => p.kind === "variable") : undefined;
  const totals = new Set(resolved.plan.map((m) => m.total));
  return {
    resolved,
    perMonth: resolved.perMonth,
    average: resolved.average,
    steps: totals.size > (after ? 2 : 1),
    campaigns: (o.installmentDiscounts?.length ?? 0) + (o.monthlyCredits?.length ?? 0) > 0,
    after: after && { year: (after.from - 1) / 12 + 1, perMonth: after.installment.value == null ? null : (resolved.plan[after.from - 1]?.total ?? null), calculated: after.installment.calculated },
    deed: atDeed(o, resolved, house),
  };
}

/** "Variável 12M", "Mista 5 anos", "Fixa". */
export function rateSummary(t: Messages, o: { rateType: RateType; rateIndex: RateIndex | null; fixedYears: number | null }): string {
  const m = t.mortgage;
  if (o.rateType === "fixed") return m.rateTypes.fixed;
  if (o.rateType === "mixed") return o.fixedYears ? m.mixedYears(o.fixedYears) : m.rateTypes.mixed;
  return o.rateIndex ? `${m.rateTypes.variable} ${m.indexShort[o.rateIndex]}` : m.rateTypes.variable;
}

/** The rate in one line: "Variável 12M", "Mista 5 anos · Euribor 6M", "Fixa". */
export function rateLine(t: Messages, o: { rateType: RateType; rateIndex: RateIndex | null; fixedYears: number | null }): string {
  const summary = rateSummary(t, o);
  return o.rateType === "mixed" && o.rateIndex ? `${summary} · Euribor ${t.mortgage.indexShort[o.rateIndex]}` : summary;
}

/**
 * Where a simulation came from and when: "Intermediário X · Simulação de 12 nov", or only the date
 * when the origin wasn't said. Without a date, the day it was saved, as the form shows it.
 */
export function offerOrigin(t: Messages, o: { origin: string; receivedOn: string | null; createdAt: Date }): string {
  // The date never splits over two lines ("20 nov").
  const date = shortDate(t, o.receivedOn ?? dayOf(o.createdAt)).replace(/ /g, " ");
  return [o.origin, t.mortgage.simulatedOn(date)].filter(Boolean).join(" · ");
}

/** The IMT Jovem share as a key of the texts: none, half or all of the house. */
export function youngShareKey(share: number): "none" | "half" | "all" {
  return share >= 1 ? "all" : share > 0 ? "half" : "none";
}

/** Whether the offer can no longer be accepted: its validity date is before `today` (YYYY-MM-DD). */
export function isExpired(o: { validUntil: string | null }, today: string): boolean {
  return o.validUntil != null && o.validUntil < today;
}
