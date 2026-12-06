// What the chosen simulation puts into the forecast (docs/credito-habitacao.md, section 7):
// the payments at the deed, made by the app ("Do crédito"), and what leaves the accounts every
// month after it. Pure functions, tested; the forecast itself is in forecast.ts.
import type { Messages } from "@/i18n/config";
import type { EuriborHistory } from "./euribor";
import { MAX_MONTHS, type ForecastExpense } from "./forecast";
import { monthOfDate } from "./milestones";
import { atDeed, offerEuribor, offerPhases, perMonth, resolveOffer, type House, type OfferFigures, type ResolvedOffer } from "./mortgage";
import { addMonths, type Month } from "./months";

/** The payments the app makes at the deed. */
export const LOAN_PAYMENTS = ["rest", "taxes", "costs"] as const;
export type LoanPaymentKey = (typeof LOAN_PAYMENTS)[number];

/**
 * A payment at the deed made by the app. Its id is negative, so it never meets a real payment's
 * (as a list key or in the expense counts), and it has no expense page: it is edited in the
 * simulation and in the house purchase.
 */
export interface LoanPayment extends ForecastExpense {
  id: number;
  expenseId: number;
  key: LoanPaymentKey;
}

export interface LoanPlan {
  /** The deed's cycle. */
  deedMonth: Month;
  /** Rest of the price, purchase taxes and the simulation's costs (those above zero); none once the deed has passed. */
  atDeed: LoanPayment[];
  /** What leaves the accounts in each cycle, from the one after the deed to the end of the term or of `months`. */
  monthly: { month: Month; amount: number }[];
}

/**
 * What the simulation puts into a forecast that starts in `from` and runs for at most `months`
 * cycles, with the deed on `deedDate`. The money is lent at the deed and the first installment is
 * paid the cycle after it (decision 1). On a mixed rate, each month takes its stretch's per month;
 * a stretch the app can't work out keeps the first one's. The perks' value at the deed lowers the
 * payments there.
 */
export function loanPlan(o: OfferFigures, r: ResolvedOffer, house: House, deedDate: string, from: Month, months: number): LoanPlan {
  const deedMonth = monthOfDate(deedDate);
  const end = addMonths(from, months);

  const deed = atDeed(o, r, house);
  // What the bank's perks are worth at the deed comes off the costs, then the taxes, then the rest
  // of the price: the payments add up to the simulation's "at the deed", none below zero.
  let perks = deed.perks;
  const less = (amount: number | null) => {
    if (amount == null) return null;
    const used = Math.min(Math.max(amount, 0), perks);
    perks -= used;
    return Math.round((amount - used) * 100) / 100;
  };
  const costs = less(r.upfrontTotal);
  const taxes = less(deed.taxes);
  const amounts: Record<LoanPaymentKey, number | null> = { rest: less(deed.rest), taxes, costs };
  const payments =
    deedMonth < from
      ? []
      : LOAN_PAYMENTS.flatMap((key, i): LoanPayment[] => {
          const amount = amounts[key];
          if (amount == null || amount <= 0) return [];
          const id = -(i + 1);
          return [{ id, expenseId: id, key, amount, month: deedMonth, status: "planned", atDeed: true }];
        });

  const phases = offerPhases(o, r);
  const first = perMonth(r.installment.value, o);
  const monthly: LoanPlan["monthly"] = [];
  for (let k = 1; k <= o.termMonths; k++) {
    const month = addMonths(deedMonth, k);
    if (month >= end) break;
    if (month < from) continue;
    const phase = phases.find((p) => p.from <= k && k <= p.to);
    const amount = (phase && perMonth(phase.installment.value, o)) ?? first;
    if (amount != null && amount > 0) monthly.push({ month, amount });
  }
  return { deedMonth, atDeed: payments, monthly };
}

/**
 * The plan of a saved simulation for the forecast that starts in `from` (the current cycle), with
 * the deed date and the house purchase of the settings. Null without a deed date: there is no
 * month to put it in.
 */
export function planFor(
  o: OfferFigures & Parameters<typeof offerEuribor>[0],
  history: EuriborHistory,
  settings: House & { deedDate: string | null },
  from: Month,
): LoanPlan | null {
  if (!settings.deedDate) return null;
  return loanPlan(o, resolveOffer(o, offerEuribor(o, history)), settings, settings.deedDate, from, MAX_MONTHS);
}

/** The name of a payment at the deed in the lists, as the simulation's page calls it. */
export function loanPaymentName(t: Messages, key: LoanPaymentKey): string {
  const m = t.mortgage;
  return key === "rest" ? m.restOfPrice : key === "taxes" ? m.purchaseTaxes : m.form.upfrontCosts;
}

/**
 * What the forecast is missing about the mortgage, if anything: no simulation chosen (until the
 * deed; after it, the forecast has nothing left to miss) or, with one chosen, the deed date.
 */
export function loanNotice(chosen: boolean, deedDate: string | null, from: Month): "noLoan" | "noDeedDate" | null {
  if (!chosen) return deedDate && monthOfDate(deedDate) < from ? null : "noLoan";
  return deedDate ? null : "noDeedDate";
}
