// Mortgage offers: the figures the bank didn't give, calculated from the ones it did; what each
// offer costs and in which order they are shown (docs/credito-habitacao.md, section 6).
// The bank's figures always win; the app's own result only fills the gaps or warns.
import type { Messages } from "@/i18n/config";
import type { OfferStatus, RateIndex, RateType } from "./domain";
import { euriborOn, type EuriborHistory } from "./euribor";
import { annuity, aprc, balanceAfter, loanStampDuty } from "./mortgage-math";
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
  installment: number | null;
  installmentAfter: number | null;
  insuranceMonthly: number | null;
  otherMonthly: number | null;
  mtic: number | null;
  upfrontCosts: { name: string; amount: number }[];
}

/**
 * One figure of an offer: the bank's, or the app's when the bank gave none (`calculated`). When
 * the bank's differs from the app's beyond the tolerance, `expected` has the app's.
 */
export interface Figure {
  value: number | null;
  calculated: boolean;
  expected?: number;
}

export interface ResolvedOffer {
  indexValue: Figure;
  spread: Figure;
  fixedRate: Figure;
  /** On a mixed rate, the TAN of the fixed years. */
  tan: Figure;
  /** Mixed rate: Euribor + spread, after the fixed years. */
  tanAfter: number | null;
  installment: Figure;
  installmentAfter: Figure;
  taeg: Figure;
  mtic: Figure;
  /** Stamp duty on the loan, added to the costs at the deed; null when a cost already has it. */
  loanStampDuty: number | null;
  /** Costs at the deed, the stamp duty on the loan included. */
  upfrontTotal: number;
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

  const n = o.termMonths;
  const rate = tan.value;
  const installment = pick(o.installment, rate != null ? annuity(o.amount, rate, n) : null, (a) => Math.max(1, a * 0.005));

  // Mixed: months at the fixed rate, then the rest of the debt at Euribor + spread.
  const fixedMonths = o.rateType === "mixed" && o.fixedYears ? Math.min(o.fixedYears * 12, n) : n;
  let installmentAfter = NONE;
  if (o.rateType === "mixed") {
    const app = rate != null && tanAfter != null && fixedMonths < n ? annuity(balanceAfter(o.amount, rate, n, fixedMonths), tanAfter, n - fixedMonths) : null;
    installmentAfter = pick(o.installmentAfter, app);
  }

  const stamp = hasStampDuty(o.upfrontCosts) ? null : loanStampDuty(o.amount, n);
  const upfrontTotal = round2(o.upfrontCosts.reduce((s, c) => s + c.amount, 0) + (stamp ?? 0));

  let appTaeg: number | null = null;
  let appMtic: number | null = null;
  if (installment.value != null) {
    const extras = (o.insuranceMonthly ?? 0) + (o.otherMonthly ?? 0);
    const later = installmentAfter.value ?? installment.value;
    const payments = Array.from({ length: n }, (_, m) => (m < fixedMonths ? installment.value! : later) + extras);
    appTaeg = aprc(o.amount - upfrontTotal, payments);
    appMtic = round2(payments.reduce((s, p) => s + p, 0) + upfrontTotal);
  }

  return {
    indexValue,
    spread,
    fixedRate,
    tan,
    tanAfter,
    installment,
    installmentAfter,
    taeg: pick(o.taeg, appTaeg, () => 0.2),
    mtic: pick(o.mtic, appMtic, (a) => a * 0.02),
    loanStampDuty: stamp,
    upfrontTotal,
  };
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

/** What leaves the accounts every month: installment, insurance and other required costs. */
export function perMonth(installment: number | null, o: { insuranceMonthly: number | null; otherMonthly: number | null }): number | null {
  return installment == null ? null : round2(installment + (o.insuranceMonthly ?? 0) + (o.otherMonthly ?? 0));
}

/** Where each status goes in the list: offers to review first, rejected and archived last. */
const STATUS_ORDER: Record<OfferStatus, number> = { review: 0, chosen: 1, active: 1, rejected: 2, archived: 3 };

/** Offers to review first, then the cheapest per month (without a monthly figure, last); ties by bank name. */
export function sortOffers<T extends { status: OfferStatus; bank: string; perMonth: number | null }>(offers: readonly T[]): T[] {
  return [...offers].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.perMonth ?? Infinity) - (b.perMonth ?? Infinity) ||
      a.bank.localeCompare(b.bank),
  );
}

/** "Variável 12M", "Mista 5 anos", "Fixa". */
export function rateSummary(t: Messages, o: { rateType: RateType; rateIndex: RateIndex | null; fixedYears: number | null }): string {
  const m = t.mortgage;
  if (o.rateType === "fixed") return m.rateTypes.fixed;
  if (o.rateType === "mixed") return o.fixedYears ? m.mixedYears(o.fixedYears) : m.rateTypes.mixed;
  return o.rateIndex ? `${m.rateTypes.variable} ${m.indexShort[o.rateIndex]}` : m.rateTypes.variable;
}

/** Whether the offer can no longer be accepted: its validity date is before `today` (YYYY-MM-DD). */
export function isExpired(o: { validUntil: string | null }, today: string): boolean {
  return o.validUntil != null && o.validUntil < today;
}
