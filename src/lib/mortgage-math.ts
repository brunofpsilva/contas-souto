// The maths of a mortgage: installment, what is still owed, stamp duty on the loan and the APRC
// (docs/credito-habitacao.md, section 6). Rates in percent (3.3 means 3,3 %). Pure functions.

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Monthly installment of a loan repaid in equal installments (the French method, used by the
 * Portuguese banks): C · i / (1 − (1 + i)^−n), with i = TAN / 12 and n the term in months.
 */
export function annuity(principal: number, ratePct: number, months: number): number {
  const i = ratePct / 1200;
  if (i === 0) return round2(principal / months);
  return round2((principal * i) / (1 - (1 + i) ** -months));
}

/** What is still owed after `paid` installments of the loan above (not rounded). */
export function balanceAfter(principal: number, ratePct: number, months: number, paid: number): number {
  const i = ratePct / 1200;
  if (i === 0) return principal * (1 - paid / months);
  const installment = (principal * i) / (1 - (1 + i) ** -months);
  const growth = (1 + i) ** paid;
  return principal * growth - (installment * (growth - 1)) / i;
}

/**
 * Stamp duty on the loan (verba 17.1 of the Tabela Geral do Imposto do Selo): 0,6 % from 5 years,
 * 0,5 % from 1 year, 0,04 % a month below that. Paid once, at the deed.
 */
export function loanStampDuty(amount: number, months: number): number {
  const rate = months >= 60 ? 0.006 : months >= 12 ? 0.005 : 0.0004 * months;
  return round2(amount * rate);
}

/**
 * APRC (TAEG) in percent, with one decimal, as the banks show it: the yearly rate that makes the
 * monthly payments (installment, insurance, other costs) worth what is received at the start (the
 * amount minus the costs at the deed). Null when it has no answer.
 */
export function aprc(received: number, payments: readonly number[]): number | null {
  if (!(received > 0) || payments.length === 0) return null;
  // Present value of the payments at a monthly rate r, minus what was received: falls as r rises.
  const gap = (r: number) => {
    let pv = 0;
    let factor = 1;
    for (const p of payments) {
      factor /= 1 + r;
      pv += p * factor;
    }
    return pv - received;
  };
  let low = -0.05;
  let high = 0.05;
  if (gap(low) < 0 || gap(high) > 0) return null;
  for (let k = 0; k < 80; k++) {
    const mid = (low + high) / 2;
    if (gap(mid) > 0) low = mid;
    else high = mid;
  }
  const yearly = ((1 + (low + high) / 2) ** 12 - 1) * 100;
  return Math.round(yearly * 10) / 10;
}
