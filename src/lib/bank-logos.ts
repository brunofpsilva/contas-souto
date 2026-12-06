// Which bank a simulation's free-text name is, for its logo (src/components/bank-logo.tsx).
// The icons are the banks' own (their sites' or apps' icons), 96×96 and opaque, in
// src/assets/banks. To add a bank: its icon there, a key here with the names it goes by, and the
// import in the component.

/** The banks with a logo, each with the names it goes by (as `normalize` leaves them), most specific first. */
const BANKS = [
  // Before Millennium: ActivoBank belongs to its group.
  ["activobank", ["activobank", "activo bank"]],
  ["abanca", ["abanca"]],
  ["bancoctt", ["banco ctt", "ctt"]],
  ["bankinter", ["bankinter"]],
  ["bpi", ["bpi"]],
  ["cgd", ["caixa geral de depositos", "caixa geral", "cgd", "caixadirecta"]],
  ["creditoagricola", ["credito agricola", "caixa agricola"]],
  ["millennium", ["millennium", "millenium", "bcp", "banco comercial portugues"]],
  ["montepio", ["montepio"]],
  ["novobanco", ["novo banco", "novobanco"]],
  ["santander", ["santander"]],
  ["uci", ["uci", "union de creditos inmobiliarios", "uniao de creditos imobiliarios"]],
] as const;

export type BankKey = (typeof BANKS)[number][0];

/** Lower case, without accents, words separated by single spaces: "Banco BPI, S.A." → "banco bpi s a". */
function normalize(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The bank with a logo that this name is, by whole words ("Caixa Geral de Depósitos, S.A." → cgd); null for any other. */
export function bankKey(name: string): BankKey | null {
  const words = ` ${normalize(name)} `;
  for (const [key, names] of BANKS) {
    if (names.some((n) => words.includes(` ${n} `))) return key;
  }
  return null;
}

/** Words that say nothing about which bank it is. */
const FILLER = new Set(["banco", "bank", "de", "do", "da", "dos", "das", "e", "sa", "the", "of"]);

/**
 * In place of a logo: the first letters of the first two words that name the bank ("Banco
 * Atlântico" → "A", "Caixa de Crédito do Oeste" → "CC"); the first letter of the name if none do.
 */
export function bankInitials(name: string): string {
  const words = normalize(name).split(" ").filter(Boolean);
  const telling = words.filter((w) => w.length > 1 && !FILLER.has(w));
  const letters = (telling.length ? telling : words).slice(0, 2).map((w) => w[0]);
  return letters.join("").toUpperCase();
}
