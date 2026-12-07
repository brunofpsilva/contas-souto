// Validation of the mortgage forms: an offer and the house purchase. Messages in the language of `t`.
import type { Messages } from "@/i18n/config";
import {
  BANK_MAX,
  CONDITION_KINDS,
  CONDITION_MAX,
  COST_NAME_MAX,
  NOTE_MAX,
  OFFER_ROWS_MAX,
  ORIGIN_MAX,
  PERIOD_LABEL_MAX,
  PERK_MAX,
  RATE_DISCOUNT_MAX,
  RATE_INCREASE_MAX,
  RATE_INDEXES,
  RATE_TYPES,
  TERM_MAX,
  type Clawback,
  type InstallmentDiscount,
  type InstallmentPeriod,
  type MonthlyCredit,
  type OfferCondition,
  type OfferPerk,
  type RateIndex,
  type RateType,
} from "./domain";
import { parseMilestoneDate } from "./milestones";
import { legacyPeriods, resolveOffer, type OfferFigures } from "./mortgage";
import { coverageGap } from "./mortgage-plan";
import { parseAmount, parsePercent } from "./validation";

/** An offer as typed in the form (also sent back on errors, so nothing typed is lost). */
export interface OfferValues {
  bank: string;
  /** Who gave the simulation: "Banco" or an intermediary. */
  origin: string;
  /** When the bank made the simulation (YYYY-MM-DD). */
  receivedOn: string;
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
  earlyRepaymentFixed: string;
  earlyRepaymentVariable: string;
  note: string;
  /** When the offer was last changed (ISO), as the edit form loaded it; empty for a new one. */
  version: string;
  costs: { name: string; amount: string }[];
  conditions: ConditionValues[];
  perks: { text: string; atDeed: string }[];
  /** The installment's periods; none: made from `installment`, `installmentAfter` and the fixed years. */
  periods: PeriodValues[];
  discounts: DiscountValues[];
  credits: CreditValues[];
  /** The clawback: until which month, and the clause; both empty, none. */
  clawbackUntil: string;
  clawbackText: string;
}

export interface PeriodValues {
  from: string;
  to: string;
  rate: string;
  amount: string;
  label: string;
}

export interface DiscountValues {
  from: string;
  to: string;
  amount: string;
  rateDiscount: string;
  label: string;
}

export interface CreditValues {
  from: string;
  to: string;
  amount: string;
  label: string;
}

/** A condition as typed: `required` is "loan" (no loan without it) or "rate" (it lowers the rate). */
export interface ConditionValues {
  kind: string;
  detail: string;
  required: string;
  rateIncrease: string;
}

export const EMPTY_CONDITION: ConditionValues = { kind: "", detail: "", required: "rate", rateIncrease: "" };

export const EMPTY_OFFER: OfferValues = {
  bank: "",
  origin: "",
  receivedOn: "",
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
  earlyRepaymentFixed: "",
  earlyRepaymentVariable: "",
  note: "",
  version: "",
  costs: [],
  conditions: [],
  perks: [],
  periods: [],
  discounts: [],
  credits: [],
  clawbackUntil: "",
  clawbackText: "",
};

/** The columns of an offer that the form sets. */
export interface OfferData {
  bank: string;
  origin: string;
  receivedOn: string | null;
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
  earlyRepaymentFixed: number | null;
  earlyRepaymentVariable: number | null;
  upfrontCosts: { name: string; amount: number }[];
  conditions: OfferCondition[];
  perks: OfferPerk[];
  installmentPeriods: InstallmentPeriod[];
  installmentDiscounts: InstallmentDiscount[];
  monthlyCredits: MonthlyCredit[];
  clawback: Clawback | null;
  note: string;
}

/** Keys: the field names, and "cost.N" / "condition.N" / "perk.N" / "period.N" / "discount.N" / "credit.N" for the rows. */
export type OfferErrors = Partial<Record<string, string>>;

const TEXT_FIELDS = [
  "bank",
  "origin",
  "receivedOn",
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
  "earlyRepaymentFixed",
  "earlyRepaymentVariable",
  "note",
  "version",
  "clawbackUntil",
  "clawbackText",
] as const satisfies readonly (keyof OfferValues)[];

/** The rows with fields of their own, by the form's prefix: "period.0.from", "discount.1.rateDiscount"… */
const ROW_FIELDS = {
  period: ["from", "to", "rate", "amount", "label"],
  discount: ["from", "to", "amount", "rateDiscount", "label"],
  credit: ["from", "to", "amount", "label"],
} as const;

/**
 * Reads the form: the offer's fields and the rows "cost.N.name|amount", "condition.N.kind|detail|
 * required|rateIncrease", "perk.N.text|atDeed" and those of ROW_FIELDS, in the order of N. A bare
 * "condition.N" (a form from before conditions had a kind) is its detail.
 */
export function readOfferForm(entries: Iterable<[string, unknown]>): OfferValues {
  const v: OfferValues = { ...EMPTY_OFFER, termUnit: "", rateType: "", rateIndex: "", costs: [], conditions: [], perks: [] };
  const costs = new Map<number, { name: string; amount: string }>();
  const conditions = new Map<number, ConditionValues>();
  const perks = new Map<number, { text: string; atDeed: string }>();
  const rows = { period: new Map<number, Record<string, string>>(), discount: new Map<number, Record<string, string>>(), credit: new Map<number, Record<string, string>>() };
  for (const [key, raw] of entries) {
    const value = String(raw ?? "");
    const cost = /^cost\.(\d{1,3})\.(name|amount)$/.exec(key);
    const condition = /^condition\.(\d{1,3})(?:\.(kind|detail|required|rateIncrease))?$/.exec(key);
    const perk = /^perk\.(\d{1,3})\.(text|atDeed)$/.exec(key);
    const row = /^(period|discount|credit)\.(\d{1,3})\.(\w+)$/.exec(key);
    const kind = row?.[1] as keyof typeof ROW_FIELDS | undefined;
    if (row && kind && (ROW_FIELDS[kind] as readonly string[]).includes(row[3])) {
      const n = Number(row[2]);
      const fields = rows[kind].get(n) ?? Object.fromEntries(ROW_FIELDS[kind].map((k) => [k, ""]));
      fields[row[3]] = value;
      rows[kind].set(n, fields);
    } else if (cost) {
      const n = Number(cost[1]);
      const row = costs.get(n) ?? { name: "", amount: "" };
      row[cost[2] as "name" | "amount"] = value;
      costs.set(n, row);
    } else if (condition) {
      const n = Number(condition[1]);
      const row = conditions.get(n) ?? { ...EMPTY_CONDITION, required: "" };
      row[(condition[2] ?? "detail") as keyof ConditionValues] = value;
      conditions.set(n, row);
    } else if (perk) {
      const n = Number(perk[1]);
      const row = perks.get(n) ?? { text: "", atDeed: "" };
      row[perk[2] as "text" | "atDeed"] = value;
      perks.set(n, row);
    } else if ((TEXT_FIELDS as readonly string[]).includes(key)) {
      v[key as (typeof TEXT_FIELDS)[number]] = value;
    }
  }
  const inOrder = <T,>(rows: Map<number, T>) => [...rows.entries()].sort(([a], [b]) => a - b).map(([, r]) => r);
  v.costs = inOrder(costs);
  v.conditions = inOrder(conditions);
  v.perks = inOrder(perks);
  v.periods = inOrder(rows.period) as unknown as PeriodValues[];
  v.discounts = inOrder(rows.discount) as unknown as DiscountValues[];
  v.credits = inOrder(rows.credit) as unknown as CreditValues[];
  return v;
}

const isEmpty = (s: string) => !s.trim();

/** The origin field's suggestions: the bank itself first, then the intermediaries already used. */
export function originSuggestions(t: Messages, used: readonly string[]): string[] {
  const bank = t.mortgage.form.originBank;
  return [bank, ...used.filter((o) => o.toLocaleLowerCase(t.intl) !== bank.toLocaleLowerCase(t.intl))];
}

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

  const rateType = RATE_TYPES.find((r) => r === input.rateType) ?? "variable";
  const applies = RATE_FIELDS[rateType];

  const date = parseMilestoneDate(input.validUntil);
  if (!date.ok) errors.validUntil = v.dateInvalid;
  const made = parseMilestoneDate(input.receivedOn);
  if (!made.ok) errors.receivedOn = v.dateInvalid;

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

  /** A percentage between `min` and `max`, or null when empty. */
  const rate = (key: (typeof TEXT_FIELDS)[number], min = 0, max = 30): number | null => {
    const text = String(input[key]);
    if (isEmpty(text)) return null;
    const n = parsePercent(text);
    if (n == null || n < min || n > max) {
      errors[key] = v.rateInvalid(min, max);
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
  // A bank's installment is never zero (0,001 € rounds to it): zero would make it the cheapest.
  const installment = money("installment", { max: 1e9, positive: true });
  const installmentAfter = rateType === "mixed" ? money("installmentAfter", { max: 1e9, positive: true }) : null;
  const insuranceMonthly = money("insuranceMonthly", { max: 1e9 });
  const otherMonthly = money("otherMonthly", { max: 1e9 });
  const mtic = money("mtic", { max: 1e12 });
  // The commissions on paying early: the fixed years' on fixed and mixed rates, the variable ones' on variable and mixed.
  const earlyRepaymentFixed = applies.fixed ? rate("earlyRepaymentFixed", 0, 10) : null;
  const earlyRepaymentVariable = applies.index ? rate("earlyRepaymentVariable", 0, 10) : null;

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

  // Conditions: a row without a kind, a detail or points is empty; one with only a detail is "other".
  const conditions: OfferCondition[] = [];
  const emptyCondition = (c: ConditionValues) => isEmpty(c.kind) && isEmpty(c.detail) && isEmpty(c.rateIncrease);
  if (input.conditions.filter((c) => !emptyCondition(c)).length > OFFER_ROWS_MAX) errors.conditions = v.tooManyRows(OFFER_ROWS_MAX);
  input.conditions.forEach((c, i) => {
    if (emptyCondition(c)) return;
    const kind = CONDITION_KINDS.find((k) => k === c.kind) ?? "other";
    const detail = c.detail.trim().replace(/\s+/g, " ");
    const required = c.required === "loan";
    const increase = required || isEmpty(c.rateIncrease) ? null : parsePercent(c.rateIncrease);
    if (kind === "other" && !detail) errors[`condition.${i}`] = v.conditionDetailRequired;
    else if (detail.length > CONDITION_MAX) errors[`condition.${i}`] = v.conditionTooLong(CONDITION_MAX);
    else if (!required && !isEmpty(c.rateIncrease) && (increase == null || increase <= 0 || increase > RATE_INCREASE_MAX)) {
      errors[`condition.${i}`] = v.rateIncreaseInvalid(RATE_INCREASE_MAX);
    } else conditions.push({ kind, detail, required, rateIncrease: increase });
  });

  // Perks: a sentence and, if it is money at the deed, its amount.
  const perks: OfferPerk[] = [];
  const emptyPerk = (p: { text: string; atDeed: string }) => isEmpty(p.text) && isEmpty(p.atDeed);
  if (input.perks.filter((p) => !emptyPerk(p)).length > OFFER_ROWS_MAX) errors.perks = v.tooManyRows(OFFER_ROWS_MAX);
  input.perks.forEach((p, i) => {
    if (emptyPerk(p)) return;
    const text = p.text.trim().replace(/\s+/g, " ");
    const n = isEmpty(p.atDeed) ? null : parseAmount(p.atDeed);
    if (!text) errors[`perk.${i}`] = v.perkTextRequired;
    else if (text.length > PERK_MAX) errors[`perk.${i}`] = v.perkTooLong(PERK_MAX);
    else if (!isEmpty(p.atDeed) && n == null) errors[`perk.${i}`] = v.amountNotNumber;
    else if (n != null && n < 0) errors[`perk.${i}`] = v.amountNegative;
    else if (n != null && n >= 1e9) errors[`perk.${i}`] = v.amountTooLarge;
    else perks.push({ text, atDeed: n || null });
  });

  // The installment's periods, campaigns and money paid back: rows with months from 1 to the term.
  const span = (from: string, to: string): [number, number] | null => {
    const a = Number(from.trim());
    const b = Number(to.trim());
    return termMonths != null && from.trim() && to.trim() && Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= b && b <= termMonths ? [a, b] : null;
  };
  /** An amount in a row: null when empty, a message when it isn't above zero. */
  const rowMoney = (text: string): number | null | string => {
    if (isEmpty(text)) return null;
    const n = parseAmount(text);
    return n == null ? v.amountNotNumber : n <= 0 ? v.amountPositive : n >= 1e9 ? v.amountTooLarge : n;
  };
  const label = (text: string) => text.trim().replace(/\s+/g, " ");
  const rowsOf = <T extends object>(rows: T[], key: string) => {
    const filled = rows.map((r, i) => [r, i] as const).filter(([r]) => Object.values(r).some((x) => !isEmpty(String(x))));
    if (filled.length > OFFER_ROWS_MAX) errors[key] = v.tooManyRows(OFFER_ROWS_MAX);
    return termMonths == null ? [] : filled;
  };

  const installmentPeriods: InstallmentPeriod[] = [];
  for (const [p, i] of rowsOf(input.periods, "periods")) {
    const range = span(p.from, p.to);
    const rate = isEmpty(p.rate) ? null : parsePercent(p.rate);
    const amount = rowMoney(p.amount);
    const name = label(p.label);
    if (!range) errors[`period.${i}`] = v.monthsInvalid(termMonths!);
    else if (!isEmpty(p.rate) && (rate == null || rate < -5 || rate > 30)) errors[`period.${i}`] = v.rateInvalid(-5, 30);
    else if (typeof amount === "string") errors[`period.${i}`] = amount;
    else if (name.length > PERIOD_LABEL_MAX) errors[`period.${i}`] = v.labelTooLong(PERIOD_LABEL_MAX);
    else installmentPeriods.push({ fromMonth: range[0], toMonth: range[1], rate, amount, ...(name && { label: name }) });
  }
  const periodErrors = Object.keys(errors).some((k) => k.startsWith("period"));
  const ownPeriods = installmentPeriods.length > 0;
  if (termMonths != null && !periodErrors) {
    // Without rows, the two installment fields as one or two periods, as before there were periods.
    if (!ownPeriods) installmentPeriods.push(...legacyPeriods({ rateType, fixedYears, termMonths, installment, installmentAfter }));
    else if (coverageGap(installmentPeriods, termMonths) != null) errors.periods = v.periodsCoverage(termMonths);
    // A mixed rate in one period, without its fixed years (one saved before they were asked for): the
    // years are what is missing, and with them the form splits the periods.
    else if (rateType === "mixed" && installmentPeriods.length < 2 && !fixedYears) errors.fixedYears = v.fixedYearsRequired;
    else if (rateType === "mixed" ? installmentPeriods.length < 2 : installmentPeriods.length > 1) errors.periods = v.periodsCount;
    else if (rateType === "mixed" && fixedYears && !installmentPeriods.some((p) => p.toMonth === fixedYears! * 12)) errors.periods = v.periodsFixedYears(fixedYears);
    // A mixed rate without its fixed years: those of the first period, when they are whole years.
    else if (rateType === "mixed" && !fixedYears && installmentPeriods[0].toMonth % 12 === 0) fixedYears = installmentPeriods[0].toMonth / 12;
  }

  const installmentDiscounts: InstallmentDiscount[] = [];
  for (const [d, i] of rowsOf(input.discounts, "discounts")) {
    const range = span(d.from, d.to);
    const amount = rowMoney(d.amount);
    const points = isEmpty(d.rateDiscount) ? null : parsePercent(d.rateDiscount);
    const name = label(d.label);
    if (!range) errors[`discount.${i}`] = v.monthsInvalid(termMonths!);
    else if (isEmpty(d.amount) && isEmpty(d.rateDiscount)) errors[`discount.${i}`] = v.discountRequired;
    else if (typeof amount === "string") errors[`discount.${i}`] = amount;
    else if (!isEmpty(d.rateDiscount) && (points == null || points <= 0 || points > RATE_DISCOUNT_MAX)) errors[`discount.${i}`] = v.rateDiscountInvalid(RATE_DISCOUNT_MAX);
    else if (name.length > PERIOD_LABEL_MAX) errors[`discount.${i}`] = v.labelTooLong(PERIOD_LABEL_MAX);
    else installmentDiscounts.push({ fromMonth: range[0], toMonth: range[1], amount, rateDiscount: points, label: name });
  }

  const monthlyCredits: MonthlyCredit[] = [];
  for (const [c, i] of rowsOf(input.credits, "credits")) {
    const range = span(c.from, c.to);
    const amount = rowMoney(c.amount);
    const name = label(c.label);
    if (!range) errors[`credit.${i}`] = v.monthsInvalid(termMonths!);
    else if (amount == null) errors[`credit.${i}`] = v.amountNotNumber;
    else if (typeof amount === "string") errors[`credit.${i}`] = amount;
    else if (name.length > PERIOD_LABEL_MAX) errors[`credit.${i}`] = v.labelTooLong(PERIOD_LABEL_MAX);
    else monthlyCredits.push({ fromMonth: range[0], toMonth: range[1], amount, label: name });
  }

  let clawback: Clawback | null = null;
  if (!isEmpty(input.clawbackUntil) || !isEmpty(input.clawbackText)) {
    const until = span("1", input.clawbackUntil)?.[1];
    const description = label(input.clawbackText);
    if (until == null) errors.clawbackUntil = v.monthsInvalid(termMonths ?? TERM_MAX);
    else if (!description) errors.clawbackText = v.clawbackTextRequired;
    else if (description.length > PERIOD_LABEL_MAX) errors.clawbackText = v.labelTooLong(PERIOD_LABEL_MAX);
    else clawback = { untilMonth: until, description };
  }

  const note = input.note.trim();
  if (note.length > NOTE_MAX) errors.note = v.noteTooLong(NOTE_MAX);
  const origin = input.origin.trim().replace(/\s+/g, " ");
  if (origin.length > ORIGIN_MAX) errors.origin = v.originTooLong(ORIGIN_MAX);

  if (Object.keys(errors).length) return { ok: false, errors };
  const offer: OfferData = {
    bank,
    origin,
    receivedOn: made.ok ? made.date : null,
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
    earlyRepaymentFixed,
    earlyRepaymentVariable,
    upfrontCosts,
    conditions,
    perks,
    installmentPeriods,
    installmentDiscounts,
    monthlyCredits,
    clawback,
    note,
  };
  // Without the installment and without the rate, nothing else can be calculated.
  const resolved = resolveOffer(offer, referenceEuribor);
  if (resolved.installment.value == null) {
    return { ok: false, errors: { [ownPeriods ? "periods" : "installment"]: v.installmentOrRate } };
  }
  // The two old fields, kept in step for the version that was live before the periods.
  offer.installment = installmentPeriods[0].amount;
  offer.installmentAfter = rateType === "mixed" ? (installmentPeriods[resolved.periods.findIndex((p) => p.kind === "variable")]?.amount ?? null) : null;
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
  const whole = (text: string) => (/^\s*\d{1,3}\s*$/.test(text) ? Number(text) : null);
  // The periods typed, while they cover the term; otherwise those of the fixed years.
  const periods = input.periods.map((p) => ({ fromMonth: whole(p.from) ?? 0, toMonth: whole(p.to) ?? 0, rate: num(p.rate, parsePercent), amount: money(p.amount) }));
  const ranged = <T extends { from: string; to: string }>(rows: T[]) => rows.filter((r) => whole(r.from) != null && whole(r.to) != null);
  return {
    amount,
    termMonths,
    installmentPeriods: coverageGap(periods, termMonths) == null ? periods : [],
    installmentDiscounts: ranged(input.discounts).flatMap((d) => {
      const a = money(d.amount);
      const points = num(d.rateDiscount, parsePercent);
      return a || (points != null && points > 0) ? [{ fromMonth: whole(d.from)!, toMonth: whole(d.to)!, amount: a || null, rateDiscount: points, label: d.label }] : [];
    }),
    monthlyCredits: ranged(input.credits).flatMap((c) => {
      const a = money(c.amount);
      return a ? [{ fromMonth: whole(c.from)!, toMonth: whole(c.to)!, amount: a, label: c.label }] : [];
    }),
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
    perks: input.perks.flatMap((p) => {
      const n = money(p.atDeed);
      return !isEmpty(p.text) && n ? [{ text: p.text, atDeed: n }] : [];
    }),
    earlyRepaymentFixed: applies.fixed ? num(input.earlyRepaymentFixed, parsePercent) : null,
    earlyRepaymentVariable: applies.index ? num(input.earlyRepaymentVariable, parsePercent) : null,
  };
}

export interface HousePurchase {
  housePrice: number | null;
  depositPaid: number | null;
  /** Part of the house bought with IMT Jovem: 0, 0.5 or 1. */
  youngBuyerShare: number;
}

/** The choices for the part of the house with IMT Jovem. */
export const YOUNG_SHARES = [0, 0.5, 1] as const;

/** Price and deposit (euros), each can be left empty, and the part with IMT Jovem. */
export function validateHousePurchase(
  input: { housePrice: unknown; depositPaid: unknown; youngBuyerShare?: unknown },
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

  // A select: anything else (an old form, a hand-made request) counts as none.
  const youngBuyerShare = YOUNG_SHARES.find((s) => String(s) === String(input.youngBuyerShare ?? "")) ?? 0;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, purchase: { housePrice, depositPaid, youngBuyerShare } };
}
