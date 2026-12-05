// Costs of buying the house, apart from the loan's: IMT, stamp duty (verba 1.1, 0,8 %) and the deed
// with its registrations, for a home for own and permanent residence on the mainland
// (docs/credito-habitacao.md, section 6).
// The brackets are the 2026 ones (State Budget for 2026, the AT's "tabelas práticas"). They change
// every year: update them, and IMT_YEAR, with each budget.

const round2 = (n: number) => Math.round(n * 100) / 100;

export const IMT_YEAR = 2026;

/** Up to `upTo`: the rate on the whole value minus `deduct` (the "parcela a abater"). */
const BRACKETS = [
  { upTo: 106_346, rate: 0, deduct: 0 },
  { upTo: 145_470, rate: 0.02, deduct: 2_126.92 },
  { upTo: 198_347, rate: 0.05, deduct: 6_491.02 },
  { upTo: 330_539, rate: 0.07, deduct: 10_457.96 },
  { upTo: 660_982, rate: 0.08, deduct: 13_763.35 },
  // From here on, a single rate on the whole value.
  { upTo: 1_150_853, rate: 0.06, deduct: 0 },
];
const TOP_RATE = 0.075;
const STAMP_RATE = 0.008;

/**
 * IMT Jovem (Decreto-Lei 48-A/2024), for buyers up to 35 on their first home: nothing up to the
 * limit of the 4th bracket; between that and the limit of the 5th, 8 % of IMT and 0,8 % of stamp
 * duty on the part above it; beyond the 5th, no exemption.
 */
const YOUNG_EXEMPT_UP_TO = 330_539;
const YOUNG_PARTIAL_UP_TO = 660_982;
const YOUNG_RATE = 0.08;

function imt(value: number): number {
  const bracket = BRACKETS.find((b) => value <= b.upTo);
  if (!bracket) return value * TOP_RATE;
  return Math.max(0, value * bracket.rate - bracket.deduct);
}

function imtYoung(value: number): number {
  if (value <= YOUNG_EXEMPT_UP_TO) return 0;
  if (value <= YOUNG_PARTIAL_UP_TO) return (value - YOUNG_EXEMPT_UP_TO) * YOUNG_RATE;
  return imt(value);
}

function stampYoung(value: number): number {
  if (value <= YOUNG_EXEMPT_UP_TO) return 0;
  if (value <= YOUNG_PARTIAL_UP_TO) return (value - YOUNG_EXEMPT_UP_TO) * STAMP_RATE;
  return value * STAMP_RATE;
}

/**
 * IMT and stamp duty on the price. `youngShare` is the part of the house bought by someone with
 * IMT Jovem (0, ½ or 1): a couple is assessed half each, so if only one qualifies, half the house
 * has the exemption.
 */
export function purchaseTaxes(price: number, youngShare = 0): { imt: number; stampDuty: number } {
  const share = Math.min(1, Math.max(0, youngShare));
  return {
    imt: round2((1 - share) * imt(price) + share * imtYoung(price)),
    stampDuty: round2((1 - share) * price * STAMP_RATE + share * stampYoung(price)),
  };
}

/** Casa Pronta (IRN): the purchase and the mortgage in one procedure, the two registrations included. */
export const CASA_PRONTA_WITH_LOAN = 700;

/**
 * Decreto-Lei 48-D/2024: buyers with IMT Jovem don't pay the registration of the purchase nor of the
 * mortgage (225 € each, taken off the Casa Pronta price) when the house is worth up to the limit
 * of the 4th IMT bracket; when only one of a couple qualifies, half.
 */
const YOUNG_REGISTRATION_DISCOUNT = 450;

/** What the Casa Pronta procedure costs, with a loan: the deed and the two registrations. */
export function deedCosts(price: number, youngShare = 0): { total: number; youngDiscount: number } {
  const share = Math.min(1, Math.max(0, youngShare));
  const youngDiscount = price <= YOUNG_EXEMPT_UP_TO ? round2(share * YOUNG_REGISTRATION_DISCOUNT) : 0;
  return { total: CASA_PRONTA_WITH_LOAN - youngDiscount, youngDiscount };
}
