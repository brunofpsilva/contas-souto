// From what rise of the Euribor the best simulation stops being the best. The average of the first
// years takes today's Euribor as if it never moved, so a short mixed rate can win over a fixed
// one only because of that. Information only: the order and the best don't change.
import type { Messages } from "@/i18n/config";
import type { OfferStatus } from "./domain";
import { formatNumber } from "./format";
import { FIRST_YEARS, offerOrigin, resolveOffer, type OfferFigures, type ResolvedOffer } from "./mortgage";
import { isComparable, rankOffers } from "./offer-ranking";
import { nameKey } from "./validation";

/** The largest rise looked at, in points. */
export const BREAK_EVEN_MAX = 5;
const PRECISION = 0.05;

type Row = OfferFigures & { id: number; bank: string; status: OfferStatus; validUntil: string | null; average: number | null; resolved: ResolvedOffer };

export interface EuriborBreakEven {
  winnerId: number;
  /** The one that is the best past `delta`. */
  otherId: number;
  /** The rise of the Euribor, in points, past which `otherId` has the lower average. */
  delta: number;
}

/** Whether the rate of the period follows the Euribor and is known. */
const moves = (p: ResolvedOffer["periods"][number]) => p.kind === "variable" && p.rate.value != null;

/**
 * The first years' average with the Euribor `delta` points higher: every period that follows it
 * at its rate + delta, with the app's installment there (the bank's was worked out at today's).
 */
function averageAt(o: Row, delta: number): number | null {
  const installmentPeriods = o.resolved.periods.map((p) => ({
    fromMonth: p.from,
    toMonth: p.to,
    rate: moves(p) ? p.rate.value! + delta : p.rate.value,
    amount: moves(p) ? null : p.installment.value,
    label: p.label,
  }));
  return resolveOffer({ ...o, installmentPeriods }, null).average;
}

/**
 * The smallest rise of the Euribor, between 0 and BREAK_EVEN_MAX points (to PRECISION), with the
 * same rise on every simulation that follows it, from which another comparable simulation has a
 * lower average of the first FIRST_YEARS years than the best. Null without a single best, when the
 * best doesn't follow the Euribor in those years, or when it stays the best up to BREAK_EVEN_MAX.
 */
export function euriborBreakEven(offers: readonly Row[], today: string): EuriborBreakEven | null {
  const best = rankOffers(offers, (o) => o.average, today).filter((r) => r.best);
  if (best.length !== 1) return null;
  const winner = best[0].offer;
  const exposed = (o: Row) => o.resolved.periods.some((p) => moves(p) && p.from <= FIRST_YEARS * 12);
  if (!exposed(winner)) return null;

  const rivals = offers.filter((o) => o !== winner && isComparable(o, today) && o.average != null);
  // From the average shown, by how much it changes: the bank's installments stay where they are at today's Euribor.
  const base = new Map([winner, ...rivals].filter(exposed).map((o) => [o, averageAt(o, 0)]));
  const at = (o: Row, delta: number) => {
    const b = base.get(o);
    return b == null ? o.average! : o.average! + averageAt(o, delta)! - b;
  };
  // Raw averages: "Melhor" compares them to the euro, so just past delta the two may show the same.
  const ahead = (delta: number) => {
    const w = at(winner, delta);
    let top: { o: Row; v: number } | null = null;
    for (const o of rivals) {
      const v = at(o, delta);
      if (v < w && (top == null || v < top.v)) top = { o, v };
    }
    return top?.o ?? null;
  };

  if (!ahead(BREAK_EVEN_MAX)) return null;
  let lo = 0;
  let hi = BREAK_EVEN_MAX;
  while (hi - lo > PRECISION) {
    const mid = (lo + hi) / 2;
    if (ahead(mid)) hi = mid;
    else lo = mid;
  }
  return { winnerId: winner.id, otherId: ahead(hi)!.id, delta: hi };
}

type Named = Parameters<typeof offerOrigin>[1] & { id: number; bank: string };

/**
 * "Deixa de ser a melhor se a Euribor subir mais de 0,6 pontos: passa à frente Banco C": the rise
 * up to the next 0,1 points (so it stays true; never "0 pontos"), and the other's origin when it is
 * of the same bank.
 */
export function breakEvenText(t: Messages, r: EuriborBreakEven, offers: readonly Named[]): string {
  const points = Math.ceil(r.delta * 10 - 1e-9) / 10;
  const winner = offers.find((o) => o.id === r.winnerId);
  const other = offers.find((o) => o.id === r.otherId);
  if (!winner || !other) return "";
  const name = nameKey(winner.bank) === nameKey(other.bank) ? `${other.bank} · ${offerOrigin(t, other)}` : other.bank;
  return t.mortgage.bestUntil(points, formatNumber(t, points), name);
}
