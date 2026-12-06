// The simulations side by side (docs/credito-habitacao.md, section 4.1): their order, from the
// lowest per month, the best one and how far the others are from it, and the one warning a
// simulation can have in the list.
import type { Messages } from "@/i18n/config";
import type { OfferStatus } from "./domain";
import { formatEuros, shortDate } from "./format";
import { isExpired } from "./mortgage";
import { daysBetween } from "./months";
import { nameKey } from "./validation";

/** What placing an offer in the list needs. */
interface Placed {
  status: OfferStatus;
  bank: string;
  validUntil: string | null;
}

/** Still in play: to review, active or chosen (rejected and archived are out). */
export function inPlay(o: { status: OfferStatus }): boolean {
  return o.status === "review" || o.status === "active" || o.status === "chosen";
}

/** Whether the offer competes for the best: confirmed in the app (active or chosen) and still valid on `today`. */
export function isComparable(o: Placed, today: string): boolean {
  return (o.status === "active" || o.status === "chosen") && !isExpired(o, today);
}

/** The offer's place in the list: to review, valid, expired, rejected, archived. */
function groupOf(o: Placed, today: string): number {
  if (o.status === "review") return 0;
  if (o.status === "active" || o.status === "chosen") return isExpired(o, today) ? 2 : 1;
  return o.status === "rejected" ? 3 : 4;
}

/**
 * The offers in the list's order: those to review first, by bank (they don't enter the ranking);
 * then the valid ones, the expired, the rejected and the archived, each from the lowest `value`
 * (without one, last). Ties by bank.
 */
export function sortOffers<T extends Placed>(offers: readonly T[], value: (o: T) => number | null, today: string): T[] {
  const v = (o: T) => (o.status === "review" ? 0 : (value(o) ?? Infinity));
  // Infinity − Infinity is NaN, which counts as a tie.
  return [...offers].sort((a, b) => groupOf(a, today) - groupOf(b, today) || v(a) - v(b) || a.bank.localeCompare(b.bank));
}

/**
 * Which values are the best of their row: the lowest among the `eligible`, compared as they are
 * shown (rounded to `decimals`). None when fewer than two have a value or they all tie.
 */
export function markBest(values: readonly (number | null)[], eligible: readonly boolean[], decimals = 0): boolean[] {
  const f = 10 ** decimals;
  const shown = values.map((v, i) => (eligible[i] && v != null && Number.isFinite(v) ? Math.round(v * f) / f : null));
  const present = shown.filter((v): v is number => v != null);
  const min = Math.min(...present);
  if (present.length < 2 || present.every((v) => v === min)) return values.map(() => false);
  return shown.map((v) => v === min);
}

export interface Ranked<T> {
  offer: T;
  /** The best (◆ Melhor): the lowest per month; ties are all the best. */
  best: boolean;
  /** How much more than the best, in whole euros as shown; only on the other comparable offers. */
  more: number | null;
}

/** The offers in the list's order, with the best by `value` and how far each comparable offer is from it. */
export function rankOffers<T extends Placed>(offers: readonly T[], value: (o: T) => number | null, today: string): Ranked<T>[] {
  const sorted = sortOffers(offers, value, today);
  const values = sorted.map(value);
  const comparable = sorted.map((o) => isComparable(o, today));
  const best = markBest(values, comparable);
  const top = values.find((_, i) => best[i]);
  return sorted.map((offer, i) => {
    const v = values[i];
    return { offer, best: best[i], more: top != null && comparable[i] && !best[i] && v != null ? Math.round(v) - Math.round(top) : null };
  });
}

/** The simulations of one bank, in the list's order. */
export interface BankGroup<T> {
  bank: string;
  offers: T[];
}

/**
 * The simulations by bank: each bank where its first simulation is in the list's order (so a bank
 * with one to review comes first, then the one with the best), its simulations in that order.
 * Banks are told apart without minding case or accents; the group takes the first one's name.
 */
export function groupByBank<T>(items: readonly T[], bankOf: (item: T) => string): BankGroup<T>[] {
  const groups = new Map<string, BankGroup<T>>();
  for (const item of items) {
    const bank = bankOf(item);
    const key = nameKey(bank);
    const group = groups.get(key);
    if (group) group.offers.push(item);
    else groups.set(key, { bank, offers: [item] });
  }
  return [...groups.values()];
}

/**
 * The two simulations side by side on a phone (`ids` has at least two): those in the address
 * (`?a=&b=`) when they are in `ids` and not the same one; for a side without one, the first of
 * `preferred` (the comparable ones, from the lowest per month), then of `ids`, that the other side
 * doesn't have.
 */
export function pickPair(ids: readonly number[], preferred: readonly number[], a?: string | string[], b?: string | string[]): [number, number] {
  const known = (p: string | string[] | undefined) => {
    const id = typeof p === "string" && /^\d+$/.test(p) ? Number(p) : null;
    return id != null && ids.includes(id) ? id : null;
  };
  const order = [...preferred.filter((id) => ids.includes(id)), ...ids];
  const first = known(a) ?? order.find((id) => id !== known(b))!;
  const asked = known(b);
  const second = asked != null && asked !== first ? asked : order.find((id) => id !== first)!;
  return [first, second];
}

/** Days before the end of its validity from which an offer gets a warning. */
export const EXPIRING_DAYS = 7;

export type OfferWarning =
  | { kind: "expired"; date: string }
  | { kind: "expiresSoon"; date: string; days: number }
  | { kind: "amount"; amount: number }
  | { kind: "term"; months: number };

/** The most common value; null when two or more are equally common. */
function mostCommon(values: readonly number[]): number | null {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const most = Math.max(...counts.values());
  const top = [...counts].filter(([, n]) => n === most);
  return top.length === 1 ? top[0][0] : null;
}

/**
 * The one warning of each offer still in play, by id (no entry, no warning), the most urgent first:
 * expired; expires in EXPIRING_DAYS days or less; an amount, then a term, other than most of the
 * valid offers have. When no amount (or term) is the most common, every offer gets it: the
 * comparison isn't like for like.
 */
export function offerWarnings<T extends Placed & { id: number; amount: number; termMonths: number }>(
  offers: readonly T[],
  today: string,
): Map<number, OfferWarning> {
  const live = offers.filter(inPlay);
  // Expired offers don't count for the majority: what is asked of the banks may have changed since.
  const valid = live.filter((o) => !isExpired(o, today));
  const cents = (v: number) => Math.round(v * 100);
  const amount = mostCommon(valid.map((o) => cents(o.amount)));
  const term = mostCommon(valid.map((o) => o.termMonths));
  const several = valid.length > 1;

  const warnings = new Map<number, OfferWarning>();
  for (const o of live) {
    const days = o.validUntil == null ? null : daysBetween(today, o.validUntil);
    let w: OfferWarning | null = null;
    if (o.validUntil != null && days != null && days < 0) w = { kind: "expired", date: o.validUntil };
    else if (o.validUntil != null && days != null && days <= EXPIRING_DAYS) w = { kind: "expiresSoon", date: o.validUntil, days };
    else if (several && cents(o.amount) !== amount) w = { kind: "amount", amount: o.amount };
    else if (several && o.termMonths !== term) w = { kind: "term", months: o.termMonths };
    if (w) warnings.set(o.id, w);
  }
  return warnings;
}

/** The warning as the list and the table write it: "Caduca a 12 dez, daqui a 6 dias". */
export function warningText(t: Messages, w: OfferWarning): string {
  const m = t.mortgage;
  switch (w.kind) {
    case "expired":
      return m.expired(shortDate(t, w.date));
    case "expiresSoon":
      return m.expiresSoon(w.days, shortDate(t, w.date));
    case "amount":
      return m.amountDiffers(formatEuros(t, w.amount, { whole: true }));
    case "term":
      return m.termDiffers(m.form.inYears(w.months));
  }
}
