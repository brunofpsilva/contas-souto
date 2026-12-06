import { describe, expect, test } from "vitest";
import type { OfferStatus } from "@/lib/domain";
import { daysBetween } from "@/lib/months";
import { markBest, offerWarnings, pickPair, rankOffers, sortOffers } from "@/lib/offer-ranking";

const TODAY = "2026-12-06";

// Made-up banks and figures.
let nextId = 1;
const row = (bank: string, perMonth: number | null, status: OfferStatus = "active", validUntil: string | null = null) => ({
  id: nextId++,
  bank,
  status,
  perMonth,
  validUntil,
  amount: 180_000,
  termMonths: 480,
});
const byMonth = (o: { perMonth: number | null }) => o.perMonth;

describe("sortOffers", () => {
  test("to review first, then valid, expired, rejected and archived, each from the lowest", () => {
    const list = sortOffers(
      [
        row("C", 900, "rejected"),
        row("B", 850),
        row("F", null),
        row("A", 840),
        row("G", 500, "active", "2026-12-01"),
        row("D", 700, "review"),
        row("H", 100, "review"),
        row("E", 600, "archived"),
        row("I", 845, "chosen"),
      ],
      byMonth,
      TODAY,
    );
    // To review by bank, not by value; without a value, last of its group.
    expect(list.map((o) => o.bank)).toEqual(["D", "H", "A", "I", "B", "F", "G", "C", "E"]);
  });

  test("valid on its last day", () => {
    const list = sortOffers([row("A", 900), row("B", 800, "active", TODAY)], byMonth, TODAY);
    expect(list.map((o) => o.bank)).toEqual(["B", "A"]);
  });
});

describe("markBest", () => {
  test("the lowest of the eligible ones", () => {
    expect(markBest([900, 850, 800], [true, true, false])).toEqual([false, true, false]);
  });

  test("ties, as shown, are all the best", () => {
    expect(markBest([850.4, 849.6, 900], [true, true, true])).toEqual([true, true, false]);
    expect(markBest([3.8, 3.8001, 3.9], [true, true, true], 2)).toEqual([true, true, false]);
    expect(markBest([3.801, 3.802], [true, true], 3)).toEqual([true, false]);
  });

  test("none with fewer than two values or when all tie", () => {
    expect(markBest([800], [true])).toEqual([false]);
    expect(markBest([800, null], [true, true])).toEqual([false, false]);
    expect(markBest([800, 700], [true, false])).toEqual([false, false]);
    expect(markBest([800, 800.2], [true, true])).toEqual([false, false]);
    expect(markBest([], [])).toEqual([]);
  });
});

describe("rankOffers", () => {
  test("the best and how much more the others are, in whole euros", () => {
    const ranked = rankOffers([row("B", 850.6), row("A", 802.4), row("C", null), row("D", 700, "review")], byMonth, TODAY);
    expect(ranked.map((r) => [r.offer.bank, r.best, r.more])).toEqual([
      ["D", false, null],
      ["A", true, null],
      ["B", false, 49],
      ["C", false, null],
    ]);
  });

  test("expired, rejected and archived offers don't compete", () => {
    const ranked = rankOffers(
      [row("A", 850), row("B", 900), row("C", 600, "active", "2026-12-05"), row("D", 500, "rejected"), row("E", 400, "archived")],
      byMonth,
      TODAY,
    );
    expect(ranked.map((r) => [r.offer.bank, r.best, r.more])).toEqual([
      ["A", true, null],
      ["B", false, 50],
      ["C", false, null],
      ["D", false, null],
      ["E", false, null],
    ]);
  });

  test("a single valid offer is not the best of anything", () => {
    const ranked = rankOffers([row("A", 850), row("B", 600, "active", "2026-11-30")], byMonth, TODAY);
    expect(ranked.map((r) => [r.best, r.more])).toEqual([
      [false, null],
      [false, null],
    ]);
  });

  test("the chosen one competes with the active ones", () => {
    const ranked = rankOffers([row("A", 850, "chosen"), row("B", 800)], byMonth, TODAY);
    expect(ranked.map((r) => [r.offer.bank, r.best, r.more])).toEqual([
      ["B", true, null],
      ["A", false, 50],
    ]);
  });
});

describe("pickPair", () => {
  // The list's order: 3 to review, then 1, 4, 2; the comparable ones from the lowest per month: 4, 1.
  const ids = [3, 1, 4, 2];
  const preferred = [4, 1];

  test("without an address, the two comparable ones with the lowest per month", () => {
    expect(pickPair(ids, preferred)).toEqual([4, 1]);
  });

  test("fewer than two comparable ones: the list's first ones fill in", () => {
    expect(pickPair(ids, [1])).toEqual([1, 3]);
    expect(pickPair([3, 2], [])).toEqual([3, 2]);
  });

  test("the address picks them; a side without one takes the first the other side doesn't have", () => {
    expect(pickPair(ids, preferred, "2", "3")).toEqual([2, 3]);
    expect(pickPair(ids, preferred, "1")).toEqual([1, 4]);
    expect(pickPair(ids, preferred, undefined, "4")).toEqual([1, 4]);
  });

  test("an unknown, repeated or malformed id is as if it weren't there", () => {
    expect(pickPair(ids, preferred, "99", "1")).toEqual([4, 1]);
    expect(pickPair(ids, preferred, "2", "2")).toEqual([2, 4]);
    expect(pickPair(ids, preferred, "1e0", ["1", "2"])).toEqual([4, 1]);
    expect(pickPair(ids, preferred, "-1", "4.0")).toEqual([4, 1]);
  });
});

describe("offerWarnings", () => {
  const offer = (fields: Partial<ReturnType<typeof row>> = {}) => ({ ...row("Banco", 800), ...fields });

  test("days between two dates", () => {
    expect(daysBetween("2026-12-06", "2026-12-13")).toBe(7);
    expect(daysBetween("2026-12-06", "2026-12-05")).toBe(-1);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    // Across the change to summer time.
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
  });

  test("expired, and 7 days or less to expire", () => {
    const a = offer({ validUntil: "2026-12-05" });
    const b = offer({ validUntil: TODAY });
    const c = offer({ validUntil: "2026-12-13" });
    const d = offer({ validUntil: "2026-12-14" });
    const w = offerWarnings([a, b, c, d], TODAY);
    expect(w.get(a.id)).toEqual({ kind: "expired", date: "2026-12-05" });
    expect(w.get(b.id)).toEqual({ kind: "expiresSoon", date: TODAY, days: 0 });
    expect(w.get(c.id)).toEqual({ kind: "expiresSoon", date: "2026-12-13", days: 7 });
    expect(w.has(d.id)).toBe(false);
  });

  test("an amount or a term other than most offers'", () => {
    const a = offer();
    const b = offer();
    const c = offer({ amount: 185_000 });
    const d = offer({ termMonths: 420 });
    const w = offerWarnings([a, b, c, d], TODAY);
    expect(w.has(a.id)).toBe(false);
    expect(w.has(b.id)).toBe(false);
    expect(w.get(c.id)).toEqual({ kind: "amount", amount: 185_000 });
    expect(w.get(d.id)).toEqual({ kind: "term", months: 420 });
  });

  test("without a most common amount, every offer is warned", () => {
    const a = offer({ amount: 180_000 });
    const b = offer({ amount: 185_000 });
    const w = offerWarnings([a, b], TODAY);
    expect(w.get(a.id)?.kind).toBe("amount");
    expect(w.get(b.id)?.kind).toBe("amount");
  });

  test("one warning per offer, the most urgent", () => {
    const a = offer();
    const b = offer();
    const c = offer({ amount: 185_000, termMonths: 420, validUntil: "2026-12-08" });
    const d = offer({ amount: 185_000, termMonths: 420 });
    const w = offerWarnings([a, b, c, d], TODAY);
    expect(w.get(c.id)?.kind).toBe("expiresSoon");
    expect(w.get(d.id)?.kind).toBe("amount");
  });

  test("a single offer, or all alike, has nothing to compare with", () => {
    expect(offerWarnings([offer({ amount: 185_000 })], TODAY).size).toBe(0);
    expect(offerWarnings([offer(), offer(), offer()], TODAY).size).toBe(0);
  });

  test("to review counts; expired, rejected and archived don't make the majority", () => {
    const a = offer({ status: "review" });
    const b = offer({ amount: 185_000 });
    const c = offer({ amount: 185_000, validUntil: "2026-11-01" });
    const d = offer({ amount: 185_000, status: "rejected" });
    const e = offer({ amount: 185_000, status: "archived" });
    const w = offerWarnings([a, b, c, d, e], TODAY);
    // Two valid offers, two amounts: both warned. The expired one only for being expired.
    expect(w.get(a.id)?.kind).toBe("amount");
    expect(w.get(b.id)?.kind).toBe("amount");
    expect(w.get(c.id)?.kind).toBe("expired");
    expect(w.has(d.id)).toBe(false);
    expect(w.has(e.id)).toBe(false);
  });

  test("amounts are compared to the cent", () => {
    const w = offerWarnings([offer({ amount: 180_000 }), offer({ amount: 180_000.001 })], TODAY);
    expect(w.size).toBe(0);
  });
});
