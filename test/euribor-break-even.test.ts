import { describe, expect, test } from "vitest";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { breakEvenText, euriborBreakEven } from "@/lib/euribor-break-even";
import { offerOrigin, resolveOffer, type OfferFigures } from "@/lib/mortgage";

const TODAY = "2026-12-06";
const EURIBOR = 2.2;

// Made-up banks and figures.
const figures = (fields: Partial<OfferFigures>): OfferFigures => ({
  amount: 180000,
  termMonths: 420,
  rateType: "fixed",
  indexValue: null,
  spread: null,
  fixedRate: null,
  fixedYears: null,
  tan: null,
  taeg: null,
  installment: null,
  installmentAfter: null,
  insuranceMonthly: null,
  otherMonthly: null,
  mtic: null,
  upfrontCosts: [],
  perks: [],
  earlyRepaymentFixed: null,
  earlyRepaymentVariable: null,
  ...fields,
});
const row = (id: number, bank: string, f: OfferFigures) => {
  const resolved = resolveOffer(f, f.rateType === "fixed" ? null : EURIBOR);
  return { ...f, id, bank, status: "active" as const, validUntil: null, resolved, average: resolved.average };
};
const fixed = (rate: number) => figures({ rateType: "fixed", fixedRate: rate });
const mixed = (years: number, rate: number, spread: number, more: Partial<OfferFigures> = {}) =>
  figures({ rateType: "mixed", fixedYears: years, fixedRate: rate, spread, ...more });
/** The first years' average with the Euribor `delta` points higher, straight from resolveOffer. */
const avg = (f: OfferFigures, delta: number) => resolveOffer(f, f.rateType === "fixed" ? null : EURIBOR + delta).average!;

describe("euriborBreakEven", () => {
  test("a fixed against a cheaper 2-year mixed: past delta, the averages cross", () => {
    const a = fixed(3);
    const b = mixed(2, 2, 1);
    const r = euriborBreakEven([row(1, "Banco A", a), row(2, "Banco B", b)], TODAY);
    expect(r).toMatchObject({ winnerId: 2, otherId: 1 });
    expect(r!.delta).toBeGreaterThan(0);
    expect(avg(b, r!.delta)).toBeGreaterThan(avg(a, 0));
    expect(avg(b, r!.delta - 0.05)).toBeLessThanOrEqual(avg(a, 0));
  });

  test("the same with the Euribor and the installments the bank saved", () => {
    const plain = euriborBreakEven([row(1, "Banco A", fixed(3)), row(2, "Banco B", mixed(2, 2, 1))], TODAY)!;
    const r0 = resolveOffer(mixed(2, 2, 1), EURIBOR);
    const saved = mixed(2, 2, 1, { indexValue: EURIBOR, installment: r0.installment.value, installmentAfter: r0.installmentAfter.value });
    const r = euriborBreakEven([row(1, "Banco A", fixed(3)), row(2, "Banco B", saved)], TODAY)!;
    expect(Math.abs(r.delta - plain.delta)).toBeLessThanOrEqual(0.05);
  });

  test("from the average shown: a bank's installment above the app's leaves less room", () => {
    const plain = euriborBreakEven([row(1, "Banco A", fixed(3)), row(2, "Banco B", mixed(2, 2, 1))], TODAY)!;
    const r0 = resolveOffer(mixed(2, 2, 1), EURIBOR);
    // 10 € more a month in the 36 variable months of the first 60: 6 € more on the average.
    const dearer = mixed(2, 2, 1, { indexValue: EURIBOR, installment: r0.installment.value, installmentAfter: r0.installmentAfter.value! + 10 });
    const rows = [row(1, "Banco A", fixed(3)), row(2, "Banco B", dearer)];
    expect(rows[1].average! - rows[0].average!).toBeLessThan(0);
    const r = euriborBreakEven(rows, TODAY)!;
    expect(r.delta).toBeLessThan(plain.delta);
    // The shown average, plus how much the app's own rises: crosses the fixed one's.
    const rise = (d: number) => avg(mixed(2, 2, 1), d) - avg(mixed(2, 2, 1), 0);
    expect(rows[1].average! + rise(r.delta)).toBeGreaterThan(rows[0].average!);
    expect(rows[1].average! + rise(r.delta - 0.05)).toBeLessThanOrEqual(rows[0].average!);
  });

  test("a variable best", () => {
    const b = figures({ rateType: "variable", spread: 0.5 });
    expect(euriborBreakEven([row(1, "Banco A", fixed(3)), row(2, "Banco B", b)], TODAY)).toMatchObject({ winnerId: 2, otherId: 1 });
  });

  test("a tie for the best: null", () => {
    expect(euriborBreakEven([row(1, "Banco A", mixed(2, 2, 1)), row(2, "Banco B", mixed(2, 2, 1))], TODAY)).toBeNull();
  });

  test("a fixed best: null", () => {
    expect(euriborBreakEven([row(1, "Banco A", fixed(2)), row(2, "Banco B", mixed(2, 3, 1))], TODAY)).toBeNull();
  });

  test("still the best at +5 points: null", () => {
    expect(euriborBreakEven([row(1, "Banco A", fixed(4.5)), row(2, "Banco B", mixed(4, 1, 0.5))], TODAY)).toBeNull();
  });

  test("two mixed: the same rise on both", () => {
    const a = mixed(2, 1.5, 1);
    const b = mixed(3, 2.5, 0.5);
    const r = euriborBreakEven([row(1, "Banco A", a), row(2, "Banco B", b)], TODAY);
    expect(r).toMatchObject({ winnerId: 1, otherId: 2 });
    expect(avg(a, r!.delta)).toBeGreaterThan(avg(b, r!.delta));
    expect(avg(a, r!.delta - 0.05)).toBeLessThanOrEqual(avg(b, r!.delta - 0.05));
  });

  test("not comparable ones don't count", () => {
    const rows = [row(1, "Banco A", fixed(3)), row(2, "Banco B", mixed(2, 2, 1)), { ...row(3, "Banco C", fixed(2.9)), status: "review" as const }];
    expect(euriborBreakEven(rows, TODAY)?.otherId).toBe(1);
  });
});

describe("breakEvenText", () => {
  const named = (id: number, bank: string, origin = "") => ({ id, bank, origin, receivedOn: "2026-11-26", createdAt: new Date("2026-11-26") });
  const offers = [named(1, "Banco A", "Bank"), named(2, "Banco A", "Credit broker"), named(3, "Banco C")];

  test("the rise up to the next 0,1 points, the other by its bank", () => {
    expect(breakEvenText(pt, { winnerId: 1, otherId: 3, delta: 0.5078 }, offers)).toBe(
      "Deixa de ser a melhor se a Euribor subir mais de 0,6 pontos: passa à frente Banco C",
    );
    expect(breakEvenText(en, { winnerId: 1, otherId: 3, delta: 0.98 }, offers)).toBe("No longer the best if the Euribor rises more than 1 point: Banco C moves ahead");
  });

  test("never 0 points; of the same bank, with its origin", () => {
    expect(breakEvenText(pt, { winnerId: 1, otherId: 2, delta: 0.039 }, offers)).toBe(
      `Deixa de ser a melhor se a Euribor subir mais de 0,1 pontos: passa à frente Banco A · ${offerOrigin(pt, offers[1])}`,
    );
  });
});
