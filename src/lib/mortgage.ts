// Mortgage offers: what each one costs and in which order they are shown. The bank's figures
// are taken as given (docs/credito-habitacao.md, section 6).
import type { Messages } from "@/i18n/config";
import type { OfferStatus, RateIndex, RateType } from "./domain";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What leaves the accounts every month: installment, insurance and other required costs. */
export function monthlyCost(o: { installment: number; insuranceMonthly: number | null; otherMonthly: number | null }): number {
  return round2(o.installment + (o.insuranceMonthly ?? 0) + (o.otherMonthly ?? 0));
}

/** Where each status goes in the list: offers to review first, rejected and archived last. */
const STATUS_ORDER: Record<OfferStatus, number> = { review: 0, chosen: 1, active: 1, rejected: 2, archived: 3 };

/** Offers to review first, then the cheapest per month; ties by bank name. */
export function sortOffers<
  T extends { status: OfferStatus; bank: string; installment: number; insuranceMonthly: number | null; otherMonthly: number | null },
>(offers: readonly T[]): T[] {
  return [...offers].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || monthlyCost(a) - monthlyCost(b) || a.bank.localeCompare(b.bank),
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
