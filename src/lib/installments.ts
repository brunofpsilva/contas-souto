// Splitting a total into installments. Works in cents so the parts always add up to the total.

/** `total` in `n` equal parts; the cents left over go to the last one (1000 / 3 → 333.33, 333.33, 333.34). */
export function splitAmount(total: number, n: number): number[] {
  if (!Number.isInteger(n) || n < 1) return [];
  const cents = Math.round(total * 100);
  const part = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? cents - part * (n - 1) : part) / 100);
}

/**
 * New amounts for `total`: the paid installments keep theirs (null in the result) and the others
 * split the rest equally; with `all`, every one splits it. Null when that can't add up to `total`
 * without changing a paid amount: the paid ones add up to more, or to less with none unpaid
 * (money still to pay never goes into a paid installment).
 */
export function respread(amounts: readonly number[], paid: readonly boolean[], total: number, all = false): (number | null)[] | null {
  const open = all ? paid.map(() => true) : paid.map((p) => !p);
  const fixed = amounts.reduce((s, a, i) => s + (open[i] ? 0 : Math.round(a * 100)), 0);
  const rest = Math.round(total * 100) - fixed;
  if (rest < 0 || (rest > 0 && !open.some(Boolean))) return null;
  const parts = splitAmount(rest / 100, open.filter(Boolean).length);
  return amounts.map((_, i) => (open[i] ? parts.shift()! : null));
}

/**
 * Which installments stay (their positions) when there should be `n`: unpaid ones leave first,
 * from the end; paid ones never. Null if more than `n` are paid.
 */
export function keepRows(paid: readonly boolean[], n: number): number[] | null {
  const keep = paid.map((_, i) => i);
  // Going backwards, only later positions have been removed, so keep[i] is still i.
  for (let i = paid.length - 1; i >= 0 && keep.length > n; i--) if (!paid[i]) keep.splice(i, 1);
  return keep.length > n ? null : keep;
}
