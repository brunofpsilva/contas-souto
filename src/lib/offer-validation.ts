// Validation of the mortgage forms: an offer and the house purchase. Messages in the language of `t`.
import type { Messages } from "@/i18n/config";
import {
  BANK_MAX,
  CONDITION_MAX,
  COST_NAME_MAX,
  NOTE_MAX,
  OFFER_PHASES,
  OFFER_ROWS_MAX,
  RATE_INDEXES,
  RATE_TYPES,
  TERM_MAX,
  type OfferPhase,
  type RateIndex,
  type RateType,
} from "./domain";
import { parseMilestoneDate } from "./milestones";
import { resolveOffer, type OfferFigures } from "./mortgage";
import { parseAmount, parsePercent } from "./validation";

/** An offer as typed in the form (also sent back on errors, so nothing typed is lost). */
export interface OfferValues {
  bank: string;
  phase: string;
  validUntil: string;
  amount: string;
  term: string;
  /** "years" or "months" */
  termUnit: string;
  rateType: string;
  rateIndex: string;
  indexValue: string;
  spread: string;
  fixedRate: string;
  fixedYears: string;
  tan: string;
  taeg: string;
  installment: string;
  installmentAfter: string;
  insuranceMonthly: string;
  otherMonthly: string;
  mtic: string;
  note: string;
  /** When the offer was last changed (ISO), as the edit form loaded it; empty for a new one. */
  version: string;
  costs: { name: string; amount: string }[];
  conditions: string[];
}

export const EMPTY_OFFER: OfferValues = {
  bank: "",
  phase: "simulation",
  validUntil: "",
  amount: "",
  term: "",
  termUnit: "years",
  rateType: "variable",
  rateIndex: "euribor_12m",
  indexValue: "",
  spread: "",
  fixedRate: "",
  fixedYears: "",
  tan: "",
  taeg: "",
  installment: "",
  installmentAfter: "",
  insuranceMonthly: "",
  otherMonthly: "",
  mtic: "",
  note: "",
  version: "",
  costs: [],
  conditions: [],
};

/** The columns of an offer that the form sets. */
export interface OfferData {
  bank: string;
  phase: OfferPhase;
  validUntil: string | null;
  amount: number;
  termMonths: number;
  rateType: RateType;
  rateIndex: RateIndex | null;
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
  conditions: string[];
  note: string;
}

/** Keys: the field names, and "cost.N" / "condition.N" for the rows. */
export type OfferErrors = Partial<Record<string, string>>;

const TEXT_FIELDS = [
  "bank",
  "phase",
  "validUntil",
  "amount",
  "term",
  "termUnit",
  "rateType",
  "rateIndex",
  "indexValue",
  "spread",
  "fixedRate",
  "fixedYears",
  "tan",
  "taeg",
  "installment",
  "installmentAfter",
  "insuranceMonthly",
  "otherMonthly",
  "mtic",
  "note",
  "version",
] as const satisfies readonly (keyof OfferValues)[];

/** Reads the form: the offer's fields, the rows "cost.N.name|amount" and "condition.N", in the order of N. */
export function readOfferForm(entries: Iterable<[string, unknown]>): OfferValues {
  const v: OfferValues = { ...EMPTY_OFFER, termUnit: "", rateType: "", rateIndex: "", phase: "", costs: [], conditions: [] };
  const costs = new Map<number, { name: string; amount: string }>();
  const conditions = new Map<number, string>();
  for (const [key, raw] of entries) {
    const value = String(raw ?? "");
    const cost = /^cost\.(\d{1,3})\.(name|amount)$/.exec(key);
    const condition = /^condition\.(\d{1,3})$/.exec(key);
    if (cost) {
      const n = Number(cost[1]);
      const row = costs.get(n) ?? { name: "", amount: "" };
      row[cost[2] as "name" | "amount"] = value;
      costs.set(n, row);
    } else if (condition) {
      conditions.set(Number(condition[1]), value);
    } else if ((TEXT_FIELDS as readonly string[]).includes(key)) {
      v[key as (typeof TEXT_FIELDS)[number]] = value;
    }
  }
  v.costs = [...costs.entries()].sort(([a], [b]) => a - b).map(([, r]) => r);
  v.conditions = [...conditions.entries()].sort(([a], [b]) => a - b).map(([, c]) => c);
  return v;
}

const isEmpty = (s: string) => !s.trim();

/** The rate fields that apply to each type; the others are cleared on save. */
export const RATE_FIELDS: Record<RateType, { index: boolean; spread: boolean; fixed: boolean; years: boolean }> = {
  variable: { index: true, spread: true, fixed: false, years: false },
  fixed: { index: false, spread: false, fixed: true, years: false },
  mixed: { index: true, spread: true, fixed: true, years: true },
};

/**
 * Only the bank, the amount, the term and enough to know the installment (the installment itself,
 * or the rate) are required: a simulation in a screenshot rarely shows everything, and what is
 * left empty is calculated (`resolveOffer`). Fields that don't apply to the rate type are cleared.
 */
export function validateOffer(
  input: OfferValues,
  t: Messages,
  referenceEuribor: number | null = null,
): { ok: true; offer: OfferData } | { ok: false; errors: OfferErrors } {
  const v = t.validation;
  const errors: OfferErrors = {};

  const bank = input.bank.trim().replace(/\s+/g, " ");
  if (!bank) errors.bank = v.bankRequired;
  else if (bank.length > BANK_MAX) errors.bank = v.bankTooLong(BANK_MAX);

  const phase = OFFER_PHASES.find((p) => p === input.phase) ?? "simulation";
  const rateType = RATE_TYPES.find((r) => r === input.rateType) ?? "variable";
  const applies = RATE_FIELDS[rateType];

  const date = parseMilestoneDate(input.validUntil);
  if (!date.ok) errors.validUntil = v.dateInvalid;

  /** A euro amount; `required` fields can't be empty, `positive` ones can't be zero. */
  const money = (key: (typeof TEXT_FIELDS)[number], { required = false, positive = false, max = 1e10 } = {}): number | null => {
    const text = String(input[key]);
    if (isEmpty(text)) {
      if (required) errors[key] = v.amountNotNumber;
      return null;
    }
    const n = parseAmount(text);
    if (n == null) errors[key] = v.amountNotNumber;
    else if (n < 0 || (positive && n === 0)) errors[key] = positive ? v.amountPositive : v.amountNegative;
    else if (n >= max) errors[key] = v.amountTooLarge;
    else return n;
    return null;
  };

  /** A percentage between `min` and 30, or null when empty. */
  const rate = (key: (typeof TEXT_FIELDS)[number], min = 0): number | null => {
    const text = String(input[key]);
    if (isEmpty(text)) return null;
    const n = parsePercent(text);
    if (n == null || n < min || n > 30) {
      errors[key] = v.rateInvalid(min);
      return null;
    }
    return n;
  };

  const amount = money("amount", { required: true, positive: true });

  // The term is typed in years or in months; it is stored in months.
  let termMonths: number | null = null;
  const term = Number(input.term.trim());
  const months = input.termUnit === "months" ? term : term * 12;
  if (!input.term.trim() || !Number.isInteger(term) || months < 1 || months > TERM_MAX) errors.term = v.termInvalid(TERM_MAX / 12);
  else termMonths = months;

  let fixedYears: number | null = null;
  if (applies.years && !isEmpty(input.fixedYears)) {
    const n = Number(input.fixedYears.trim());
    if (!Number.isInteger(n) || n < 1 || (termMonths != null && n * 12 >= termMonths)) errors.fixedYears = v.fixedYearsInvalid;
    else fixedYears = n;
  }

  const rateIndex = applies.index ? (RATE_INDEXES.find((r) => r === input.rateIndex) ?? null) : null;
  const indexValue = applies.index ? rate("indexValue", -5) : null;
  const spread = applies.spread ? rate("spread") : null;
  const fixedRate = applies.fixed ? rate("fixedRate") : null;
  const tan = rate("tan", -5);
  const taeg = rate("taeg", -5);
  const installment = money("installment", { max: 1e9 });
  const installmentAfter = rateType === "mixed" ? money("installmentAfter", { max: 1e9 }) : null;
  const insuranceMonthly = money("insuranceMonthly", { max: 1e9 });
  const otherMonthly = money("otherMonthly", { max: 1e9 });
  const mtic = money("mtic", { max: 1e12 });

  // Rows: an empty row is ignored; a row with only a name or only an amount is an error.
  const upfrontCosts: { name: string; amount: number }[] = [];
  const costRows = input.costs.filter((c) => !isEmpty(c.name) || !isEmpty(c.amount));
  if (costRows.length > OFFER_ROWS_MAX) errors.costs = v.tooManyRows(OFFER_ROWS_MAX);
  input.costs.forEach((c, i) => {
    if (isEmpty(c.name) && isEmpty(c.amount)) return;
    const name = c.name.trim().replace(/\s+/g, " ");
    const n = parseAmount(c.amount);
    if (!name) errors[`cost.${i}`] = v.costNameRequired;
    else if (name.length > COST_NAME_MAX) errors[`cost.${i}`] = v.costNameTooLong(COST_NAME_MAX);
    else if (n == null) errors[`cost.${i}`] = v.amountNotNumber;
    else if (n < 0) errors[`cost.${i}`] = v.amountNegative;
    else if (n >= 1e10) errors[`cost.${i}`] = v.amountTooLarge;
    else upfrontCosts.push({ name, amount: n });
  });

  const conditions: string[] = [];
  const conditionRows = input.conditions.filter((c) => !isEmpty(c));
  if (conditionRows.length > OFFER_ROWS_MAX) errors.conditions = v.tooManyRows(OFFER_ROWS_MAX);
  input.conditions.forEach((c, i) => {
    const text = c.trim().replace(/\s+/g, " ");
    if (!text) return;
    if (text.length > CONDITION_MAX) errors[`condition.${i}`] = v.conditionTooLong(CONDITION_MAX);
    else conditions.push(text);
  });

  const note = input.note.trim();
  if (note.length > NOTE_MAX) errors.note = v.noteTooLong(NOTE_MAX);

  if (Object.keys(errors).length) return { ok: false, errors };
  const offer: OfferData = {
    bank,
    phase,
    validUntil: date.ok ? date.date : null,
    amount: amount!,
    termMonths: termMonths!,
    rateType,
    rateIndex,
    indexValue,
    spread,
    fixedRate,
    fixedYears,
    tan,
    taeg,
    installment,
    installmentAfter,
    insuranceMonthly,
    otherMonthly,
    mtic,
    upfrontCosts,
    conditions,
    note,
  };
  // Without the installment and without the rate, nothing else can be calculated.
  if (resolveOffer(offer, referenceEuribor).installment.value == null) {
    return { ok: false, errors: { installment: v.installmentOrRate } };
  }
  return { ok: true, offer };
}

/**
 * The form's figures as typed so far, for the calculations shown while typing: what doesn't read
 * as a number counts as empty. Null until the amount and the term are there.
 */
export function offerFigures(input: OfferValues): OfferFigures | null {
  const num = (text: string, parse: (s: string) => number | null) => (isEmpty(text) ? null : parse(text));
  const amount = num(input.amount, parseAmount);
  const term = Number(input.term.trim());
  const termMonths = input.termUnit === "months" ? term : term * 12;
  if (amount == null || amount <= 0 || !input.term.trim() || !Number.isInteger(term) || termMonths < 1 || termMonths > TERM_MAX) return null;

  const rateType = RATE_TYPES.find((r) => r === input.rateType) ?? "variable";
  const applies = RATE_FIELDS[rateType];
  const fixedYears = Number(input.fixedYears.trim());
  const money = (text: string) => {
    const n = num(text, parseAmount);
    return n != null && n >= 0 ? n : null;
  };
  return {
    amount,
    termMonths,
    rateType,
    indexValue: applies.index ? num(input.indexValue, parsePercent) : null,
    spread: applies.spread ? num(input.spread, parsePercent) : null,
    fixedRate: applies.fixed ? num(input.fixedRate, parsePercent) : null,
    fixedYears: applies.years && Number.isInteger(fixedYears) && fixedYears >= 1 ? fixedYears : null,
    tan: num(input.tan, parsePercent),
    taeg: num(input.taeg, parsePercent),
    installment: money(input.installment),
    installmentAfter: rateType === "mixed" ? money(input.installmentAfter) : null,
    insuranceMonthly: money(input.insuranceMonthly),
    otherMonthly: money(input.otherMonthly),
    mtic: money(input.mtic),
    upfrontCosts: input.costs.flatMap((c) => {
      const n = money(c.amount);
      return !isEmpty(c.name) && n != null ? [{ name: c.name, amount: n }] : [];
    }),
  };
}

export interface HousePurchase {
  housePrice: number | null;
  depositPaid: number | null;
  referenceEuribor: number | null;
  /** Part of the house bought with IMT Jovem: 0, 0.5 or 1. */
  youngBuyerShare: number;
}

/** The choices for the part of the house with IMT Jovem. */
export const YOUNG_SHARES = [0, 0.5, 1] as const;

/** Price and deposit (euros) and the reference Euribor (%); each can be left empty. */
export function validateHousePurchase(
  input: { housePrice: unknown; depositPaid: unknown; referenceEuribor: unknown; youngBuyerShare?: unknown },
  t: Messages,
): { ok: true; purchase: HousePurchase } | { ok: false; errors: Partial<Record<keyof HousePurchase, string>> } {
  const v = t.validation;
  const errors: Partial<Record<keyof HousePurchase, string>> = {};
  const empty = (x: unknown) => x == null || (typeof x === "string" && !x.trim());

  const money = (key: "housePrice" | "depositPaid"): number | null => {
    if (empty(input[key])) return null;
    const n = parseAmount(input[key]);
    if (n == null) errors[key] = v.amountNotNumber;
    else if (n < 0) errors[key] = v.amountNegative;
    else if (n >= 1e10) errors[key] = v.amountTooLarge;
    else return n;
    return null;
  };
  const housePrice = money("housePrice");
  const depositPaid = money("depositPaid");
  if (housePrice != null && depositPaid != null && depositPaid > housePrice) errors.depositPaid = v.depositOverPrice;

  let referenceEuribor: number | null = null;
  if (!empty(input.referenceEuribor)) {
    const n = parsePercent(input.referenceEuribor);
    if (n == null || n < -5 || n > 30) errors.referenceEuribor = v.rateInvalid(-5);
    else referenceEuribor = n;
  }

  // A select: anything else (an old form, a hand-made request) counts as none.
  const youngBuyerShare = YOUNG_SHARES.find((s) => String(s) === String(input.youngBuyerShare ?? "")) ?? 0;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, purchase: { housePrice, depositPaid, referenceEuribor, youngBuyerShare } };
}
