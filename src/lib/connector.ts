// The Claude connector's pure parts (docs/credito-habitacao.md, section 8): what the tools receive,
// how a simulation read by Claude becomes the form's values, how a change is put together with
// what is saved, and what goes back to Claude.
import { z } from "zod";
import type { MortgageOffer } from "@/db/schema";
import {
  BANK_MAX,
  CONDITION_KINDS,
  CONDITION_MAX,
  COST_NAME_MAX,
  DOCUMENT_TEXT_MAX,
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
} from "./domain";
import { dayOf } from "./months";
import { legacyPeriods, type Figure, type ResolvedOffer } from "./mortgage";
import { EMPTY_OFFER, type OfferData, type OfferValues } from "./offer-validation";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Longest source sentence kept for a field: enough for a table line, not a page. */
export const SOURCE_MAX = 300;
/** More sources than the tool has fields is never a real answer. */
const SOURCE_KEYS_MAX = 40;

/**
 * Text read from a document: without control characters (NUL can't even be saved) or invisible
 * ones (bidi overrides, zero-width), which could make a value read differently on screen.
 * Line breaks and tabs stay.
 */
export function plainText(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\p{Cf}]/gu, "");
}

const euros = (what: string) => z.number().nonnegative().max(1e10).nullish().describe(`${what} In euros.`);
const percent = (what: string, max = 30) => z.number().min(-5).max(max).nullish().describe(`${what} In percent: 2.6 means 2.6 %.`);
const month = (what: string) => z.number().int().min(1).max(TERM_MAX).describe(`${what} Months count from 1, the first installment.`);
const label = (what: string) => z.string().trim().max(PERIOD_LABEL_MAX).describe(what);

/**
 * A list or an object that some clients send as JSON text (a chat that kept an older copy of the
 * tool, without the field's shape): read the text, then check it as if it had come as JSON.
 * The schema the tool publishes is still the list's or the object's.
 */
const jsonText = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, schema);

/** What `add_mortgage_simulation` receives. Null and missing are the same: not in the document. */
export const offerInputSchema = z.object({
  bank: z.string().trim().min(1).max(BANK_MAX).describe("The bank's name, as the document writes it."),
  origin: z
    .string()
    .trim()
    .max(ORIGIN_MAX)
    .nullish()
    .describe(
      "Who made the simulation: \"Banco\" when the bank itself did, or the credit intermediary's name (as the document or the user says). Left out when nobody says.",
    ),
  receivedOn: z.string().regex(DATE).nullish().describe("The simulation's date (YYYY-MM-DD). The app saves the ECB's Euribor of the month before it."),
  validUntil: z.string().regex(DATE).nullish().describe("Until when the offer is valid (YYYY-MM-DD), if the document says."),
  amount: z.number().positive().max(1e10).describe("Loan amount (\"Montante\"), in euros."),
  termMonths: z.number().int().min(1).max(TERM_MAX).describe("Term (\"Prazo\") in months: 40 years is 480."),
  rateType: z
    .enum(RATE_TYPES)
    .describe("\"variable\" (taxa variável), \"fixed\" (taxa fixa) or \"mixed\" (taxa mista: fixed for some years, then Euribor + spread)."),
  rateIndex: z.enum(RATE_INDEXES).nullish().describe("Variable and mixed: the Euribor the rate follows (3, 6 or 12 months)."),
  indexValue: percent("Variable and mixed: the Euribor value the bank used."),
  spread: percent("Variable and mixed: the spread."),
  fixedRate: percent("Fixed and mixed: the fixed rate (on a mixed rate, the rate of the fixed years)."),
  fixedYears: z.number().int().min(1).max(60).nullish().describe("Mixed: how many years at the fixed rate."),
  tan: percent("TAN (on a mixed rate, the one of the fixed years)."),
  taeg: percent("TAEG."),
  installment: euros(
    "The old way to give the installment, still taken: the monthly installment (\"Prestação\") without insurance; on a mixed rate, the one of the fixed years. " +
      "Send installmentPeriods instead; sent without them, it becomes the first period.",
  ),
  installmentAfter: euros("The old way, still taken: on a mixed rate, the installment after the fixed years. Send installmentPeriods instead."),
  installmentPeriods: jsonText(
    z
      .array(
        z.object({
          fromMonth: month("First month of the period."),
          toMonth: month("Last month of the period, included."),
          rate: percent("The TAN of the period, if the document gives it (on a mixed rate: the fixed rate, then Euribor + spread). Left out, the app works it out."),
          amount: euros("The contractual installment of the period, without insurance and before any campaign, as the document gives it. Left out, the app works it out."),
          label: label("What the document calls the period (\"Período de taxa fixa\"), if anything.").nullish(),
        }),
      )
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe(
    "The installment as the bank's schedule gives it, period by period, in order, from month 1 to termMonths without gaps or overlaps. " +
      "A fixed or variable rate has one period; a mixed rate at least two (the fixed years, then the variable rate). " +
      "A new period only when the installment itself changes because the rate changes. A campaign that lowers what is paid for a while is NOT a period: " +
      "\"spread zero for 2 years\" is installmentDiscounts with rateDiscount = the spread, not a period at a lower rate.",
  ),
  installmentDiscounts: jsonText(
    z
      .array(
        z.object({
          fromMonth: month("First month of the campaign."),
          toMonth: month("Last month of the campaign, included."),
          amount: euros("What the campaign takes off each installment, if the document gives it."),
          rateDiscount: z
            .number()
            .positive()
            .max(RATE_DISCOUNT_MAX)
            .nullish()
            .describe("Points off the rate the bank takes on (0.65 for \"spread zero\" with a 0,65 % spread). Left without amount, the app takes loan amount × points / 100 / 12 a month."),
          label: label("The campaign's name, as the document says it.").min(1),
        }),
      )
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe(
    "Campaigns that lower what is paid each month without changing what is still owed (the bank takes the interest on): spread zero, a lower installment for some months. " +
      "Each needs amount or rateDiscount.",
  ),
  monthlyCredits: jsonText(
    z
      .array(
        z.object({
          fromMonth: month("First month."),
          toMonth: month("Last month, included."),
          amount: z.number().positive().max(1e9).describe("What the bank pays back each month, in euros."),
          label: label("What it is, as the document says it (\"Seguro de vida pago pelo banco\").").min(1),
        }),
      )
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe("Money the bank pays back into the account every month, such as the life insurance's premium for the first years. Keep insuranceMonthly as the premium paid."),
  clawback: jsonText(
    z
      .object({
        untilMonth: month("Last month in which paying off or moving the loan makes the bank take the campaigns back."),
        description: label("The clause, in one sentence.").min(1),
      })
      .nullish(),
  ).describe("When the bank takes the campaigns back if the loan is paid off in full or moved to another bank before a date."),
  insuranceMonthly: euros("Required insurance per month (life and home), as the document gives it."),
  otherMonthly: euros("Other required monthly costs (account fee, bundled products)."),
  mtic: euros("MTIC: everything the borrower pays over the loan."),
  earlyRepaymentFixed: percent(
    "Fixed and mixed: the commission on paying part of the loan early while the rate is fixed (\"comissão de reembolso antecipado\"), without its stamp duty. " +
      "Left out, the app uses the law's most, 2 %.",
    10,
  ),
  earlyRepaymentVariable: percent(
    "Variable and mixed: the same commission while the rate is variable. Left out, the app uses 0 % (the 2027 State Budget ends it).",
    10,
  ),
  upfrontCosts: jsonText(
    z
      .array(z.object({ name: z.string().trim().min(1).max(COST_NAME_MAX), amount: z.number().nonnegative().max(1e10) }))
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe(
    "Costs paid at the deed, one row per cost as the document lists them: deed or DPA fees, registrations, certificates, valuation, commissions. " +
      "Leave out the IMT and the stamp duty on the purchase (the app works them out from the house price, with IMT Jovem) and the stamp duty on the loan (the app adds it). " +
      "Leave out the registrations that buyers with IMT Jovem don't pay (Decreto-Lei 48-D/2024) and say so in the note.",
  ),
  conditions: jsonText(
    z
      .array(
        z.object({
          kind: z
            .enum(CONDITION_KINDS)
            .describe(
              "\"salary\" (salary paid into the bank), \"lifeInsurance\" / \"homeInsurance\" (taken with the bank), \"card\" (credit card), " +
                "\"account\" (current account or service bundle), \"directDebits\", or \"other\" (say what in `detail`).",
            ),
          detail: z.string().trim().max(CONDITION_MAX).nullish().describe("The bank's details: whose salary, which card or bundle, how many debits… Required for \"other\"."),
          required: z
            .boolean()
            .describe("True: no loan without it (\"vendas associadas obrigatórias\"). False: it only lowers the rate (\"vendas associadas facultativas\", a spread discount)."),
          rateIncrease: z
            .number()
            .positive()
            .max(RATE_INCREASE_MAX)
            .nullish()
            .describe("When `required` is false: how many points the rate goes up without it, if the document says (0.25 means 0,25 points)."),
        }),
      )
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe("What the bank asks for to give these figures, one row per condition: required ones and those that lower the rate."),
  perks: jsonText(
    z
      .array(
        z.object({
          text: z.string().trim().min(1).max(PERK_MAX).describe("What the bank offers, in one sentence (cashback, the deed paid, free insurance the first year…)."),
          atDeed: z
            .number()
            .positive()
            .max(1e9)
            .nullish()
            .describe(
              "Only for money received at the deed or a cost there the bank pays, which isn't already left out of `upfrontCosts`: its amount, in euros. It lowers what is paid at the deed.",
            ),
        }),
      )
      .max(OFFER_ROWS_MAX)
      .nullish(),
  ).describe("What the bank offers with this simulation, one row per perk."),
  note: z.string().trim().max(NOTE_MAX).nullish().describe(`Anything else worth keeping, at most ${NOTE_MAX} characters.`),
  documentText: z
    .string()
    .max(DOCUMENT_TEXT_MAX)
    .nullish()
    .describe(
      "The document the simulation came from, transcribed word for word as you read it: every page or part with figures, conditions, commissions and costs " +
        "(tables as Markdown tables). It is kept with the simulation so a later chat can check the simulation against it without the file. " +
        `Leave out personal data (names, NIF, addresses, IBAN, document numbers). At most ${DOCUMENT_TEXT_MAX} characters.`,
    ),
  sources: jsonText(
    z
      .record(z.string().max(40), z.string().max(2000))
      .refine((s) => Object.keys(s).length <= SOURCE_KEYS_MAX, `At most ${SOURCE_KEYS_MAX} sources.`)
      .nullish(),
  ).describe(
    "For each field filled in, the sentence or table line of the document it came from, word for word, by the field's name " +
      '(for example {"spread": "Spread: 0,50%"}). The app shows it under the field when the simulation is reviewed.',
  ),
});

export type OfferInput = z.infer<typeof offerInputSchema>;

/** What `get_mortgage_simulation` receives. */
export const offerIdSchema = z.object({ id: z.number().int().positive().max(2_147_483_647).describe("The simulation's id, from list_mortgage_simulations.") });

/** What `get_mortgage_simulation_document` receives. */
export const offerDocumentSchema = offerIdSchema.extend({
  documentId: z.number().int().positive().max(2_147_483_647).describe("The file's id, from the simulation's `documents` (get_mortgage_simulation)."),
});

/**
 * What `update_mortgage_simulation` receives: the id and only the fields to change. A field left
 * out stays as it is; null empties it (the app then works it out, when it can); a list replaces
 * the whole list. The bank, the amount, the term and the rate type can be changed, not emptied.
 */
export const offerUpdateSchema = offerInputSchema.partial().extend(offerIdSchema.shape);

export type OfferUpdate = z.infer<typeof offerUpdateSchema>;

/** A number as the form would have it typed: a comma for the decimals, so "1.125" is never read as 1125. */
const typed = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

/** The simulation as the form's values, so it goes through the same validation as one typed by hand. */
export function toOfferValues(input: OfferInput): OfferValues {
  return {
    ...EMPTY_OFFER,
    bank: plainText(input.bank),
    origin: plainText(input.origin ?? ""),
    receivedOn: input.receivedOn ?? "",
    validUntil: input.validUntil ?? "",
    amount: typed(input.amount),
    term: String(input.termMonths),
    termUnit: "months",
    rateType: input.rateType,
    rateIndex: input.rateIndex ?? "",
    indexValue: typed(input.indexValue),
    spread: typed(input.spread),
    fixedRate: typed(input.fixedRate),
    fixedYears: input.fixedYears == null ? "" : String(input.fixedYears),
    tan: typed(input.tan),
    taeg: typed(input.taeg),
    installment: typed(input.installment),
    installmentAfter: typed(input.installmentAfter),
    periods: (input.installmentPeriods ?? []).map((p) => ({
      from: String(p.fromMonth),
      to: String(p.toMonth),
      rate: typed(p.rate),
      amount: typed(p.amount),
      label: plainText(p.label ?? ""),
    })),
    discounts: (input.installmentDiscounts ?? []).map((d) => ({
      from: String(d.fromMonth),
      to: String(d.toMonth),
      amount: typed(d.amount),
      rateDiscount: typed(d.rateDiscount),
      label: plainText(d.label),
    })),
    credits: (input.monthlyCredits ?? []).map((c) => ({ from: String(c.fromMonth), to: String(c.toMonth), amount: typed(c.amount), label: plainText(c.label) })),
    clawbackUntil: input.clawback ? String(input.clawback.untilMonth) : "",
    clawbackText: plainText(input.clawback?.description ?? ""),
    insuranceMonthly: typed(input.insuranceMonthly),
    otherMonthly: typed(input.otherMonthly),
    mtic: typed(input.mtic),
    earlyRepaymentFixed: typed(input.earlyRepaymentFixed),
    earlyRepaymentVariable: typed(input.earlyRepaymentVariable),
    note: plainText(input.note ?? ""),
    costs: (input.upfrontCosts ?? []).map((c) => ({ name: plainText(c.name), amount: typed(c.amount) })),
    conditions: (input.conditions ?? []).map((c) => ({
      kind: c.kind,
      detail: plainText(c.detail ?? ""),
      required: c.required ? "loan" : "rate",
      rateIncrease: c.required ? "" : typed(c.rateIncrease),
    })),
    perks: (input.perks ?? []).map((p) => ({ text: plainText(p.text), atDeed: typed(p.atDeed) })),
  };
}

/**
 * A saved simulation as the tools' fields: what `get_mortgage_simulation` answers and what a change
 * starts from. Without a date, the day it was saved, as the app's form shows it.
 */
export function savedAsInput(o: MortgageOffer): OfferInput {
  return {
    bank: o.bank,
    origin: o.origin,
    receivedOn: o.receivedOn ?? dayOf(o.createdAt),
    validUntil: o.validUntil,
    amount: o.amount,
    termMonths: o.termMonths,
    rateType: o.rateType,
    rateIndex: o.rateIndex,
    indexValue: o.indexValue,
    spread: o.spread,
    fixedRate: o.fixedRate,
    fixedYears: o.fixedYears,
    tan: o.tan,
    taeg: o.taeg,
    installment: o.installment,
    installmentAfter: o.installmentAfter,
    // A row saved before the periods (by the version live then) has them in the two fields above.
    installmentPeriods: o.installmentPeriods.length ? o.installmentPeriods : legacyPeriods(o),
    installmentDiscounts: o.installmentDiscounts,
    monthlyCredits: o.monthlyCredits,
    clawback: o.clawback,
    insuranceMonthly: o.insuranceMonthly,
    otherMonthly: o.otherMonthly,
    mtic: o.mtic,
    earlyRepaymentFixed: o.earlyRepaymentFixed,
    earlyRepaymentVariable: o.earlyRepaymentVariable,
    upfrontCosts: o.upfrontCosts,
    conditions: o.conditions,
    perks: o.perks,
    note: o.note,
  };
}

/** The tool's field names, by the name of the form's field each source is shown under. */
const SOURCE_FIELDS: Record<string, string> = {
  bank: "bank",
  origin: "origin",
  receivedOn: "receivedOn",
  validUntil: "validUntil",
  amount: "amount",
  termMonths: "term",
  rateType: "rateType",
  rateIndex: "rateIndex",
  indexValue: "indexValue",
  spread: "spread",
  fixedRate: "fixedRate",
  fixedYears: "fixedYears",
  tan: "tan",
  taeg: "taeg",
  installment: "installment",
  installmentAfter: "installmentAfter",
  installmentPeriods: "periods",
  installmentDiscounts: "discounts",
  monthlyCredits: "credits",
  clawback: "clawback",
  insuranceMonthly: "insuranceMonthly",
  otherMonthly: "otherMonthly",
  mtic: "mtic",
  earlyRepaymentFixed: "earlyRepaymentFixed",
  earlyRepaymentVariable: "earlyRepaymentVariable",
  upfrontCosts: "costs",
  conditions: "conditions",
  perks: "perks",
};

/** The form fields a source can be shown under. */
export const SOURCE_KEYS = [...new Set(Object.values(SOURCE_FIELDS))];

/** The lists whose rows can each have a source too: "installmentPeriods.0" is shown under "periods.0". */
const ROW_SOURCES = ["installmentPeriods", "installmentDiscounts", "monthlyCredits"] as const;

/** The form's name for a source's key (a field, or a row of a list), or undefined when it is neither. */
function sourceField(key: string): string | undefined {
  // Own keys only: "constructor" or "toString" are not fields.
  if (Object.hasOwn(SOURCE_FIELDS, key)) return SOURCE_FIELDS[key];
  const row = /^(\w+)\.(\d{1,2})$/.exec(key);
  return row && (ROW_SOURCES as readonly string[]).includes(row[1]) && Number(row[2]) < OFFER_ROWS_MAX ? `${SOURCE_FIELDS[row[1]]}.${Number(row[2])}` : undefined;
}

/**
 * The sources worth keeping, by the form's field names: only known fields, one line each, at most
 * SOURCE_MAX characters. Null when none is left.
 */
export function cleanSources(sources: Record<string, string> | null | undefined): Record<string, string> | null {
  const kept: Record<string, string> = {};
  for (const [key, text] of Object.entries(sources ?? {})) {
    const field = sourceField(key);
    const line = typeof text === "string" ? plainText(text).trim().replace(/\s+/g, " ") : "";
    if (field && line) kept[field] = line.length > SOURCE_MAX ? `${line.slice(0, SOURCE_MAX - 1)}…` : line;
  }
  return Object.keys(kept).length ? kept : null;
}

/** The old fields the periods are made from, when a change sends them without the periods. */
const PERIOD_FIELDS = ["installment", "installmentAfter", "fixedYears", "termMonths", "rateType"] as const;

/** A change to a simulation with periods of their own that sends only the old fields: they would be lost. */
export const OWN_PERIODS =
  "This simulation has installment periods of their own: send installmentPeriods (every period it should keep) with this change.";

/**
 * A change sent by Claude on top of the saved simulation: the fields sent replace the saved ones
 * (null empties them), the others stay. A field whose value changes loses its old source (and its
 * rows' ones), which no longer says where the value came from; a new source replaces the old one.
 * A change to the old installment fields (or to the term, the rate type, the fixed years) without
 * `installmentPeriods` makes the periods again from them, as the migration did, when the saved ones
 * are just those; on periods of their own it is refused (`error`), so none is lost.
 */
export function mergeUpdate(
  saved: MortgageOffer,
  update: OfferUpdate,
): { input: OfferInput; sources: Record<string, string> | null; error?: string } {
  const before = savedAsInput(saved);
  const input: Record<string, unknown> = { ...before };
  const sources: Record<string, string> = { ...(saved.sources ?? {}) };
  const forget = (field: string) => {
    for (const k of Object.keys(sources)) if (k === field || k.startsWith(`${field}.`)) delete sources[k];
  };
  for (const [key, value] of Object.entries(update)) {
    // The tool's fields only (the schema already drops anything else): not the id, not the sources.
    const field = Object.hasOwn(SOURCE_FIELDS, key) || key === "note";
    if (value === undefined || !field) continue;
    if (Object.hasOwn(SOURCE_FIELDS, key) && !sameValue(input[key], value)) forget(SOURCE_FIELDS[key]);
    input[key] = value;
  }
  const oldFields = PERIOD_FIELDS.some((k) => update[k] !== undefined && !sameValue(before[k], update[k]));
  if (update.installmentPeriods === undefined && oldFields) {
    if (!sameValue(before.installmentPeriods, legacyPeriods(saved))) return { input: before, sources: saved.sources, error: OWN_PERIODS };
    input.installmentPeriods = null;
    forget(SOURCE_FIELDS.installmentPeriods);
  }
  Object.assign(sources, cleanSources(update.sources));
  return { input: input as OfferInput, sources: Object.keys(sources).length ? sources : null };
}

/** The document's transcription as it is kept: plain text with its line breaks, null when empty. */
export function cleanDocumentText(text: string | null | undefined): string | null {
  const clean = plainText((text ?? "").replace(/\r\n?/g, "\n")).trim();
  return clean || null;
}

/** A value as text with its objects' keys in order: the database gives jsonb keys back in its own order. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.entries(v)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Whether two saved values are the same, whatever the order of their objects' keys. */
export function sameValue(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

/** The fields whose saved value (`before`, as the tools give it) a change made different; the offer's names are the tool's. */
export function changedFields(before: OfferInput, after: OfferData): string[] {
  return (Object.keys(after) as (keyof OfferData)[]).filter((k) => stable(before[k]) !== stable(after[k]));
}

const FIGURES = ["indexValue", "spread", "fixedRate", "tan", "taeg", "mtic", "earlyRepaymentFixed", "earlyRepaymentVariable"] as const;

/**
 * What the app's maths says about the bank's figures: where they differ beyond the tolerance
 * (`differs`, the bank's and the app's; for the commissions on paying early, the law's most) and
 * what the app worked out because the bank didn't say.
 */
export function offerChecks(r: ResolvedOffer): {
  differs: { field: string; bank: number; app: number }[];
  calculated: { field: string; value: number }[];
} {
  // The figures, then each period's rate and installment and each campaign's amount, by the tools' names.
  const figures: [string, Figure][] = [
    ...FIGURES.map((k): [string, Figure] => [k, r[k]]),
    ...r.periods.flatMap((p, i): [string, Figure][] => [
      [`installmentPeriods.${i}.rate`, p.rate],
      [`installmentPeriods.${i}.amount`, p.installment],
    ]),
    ...r.discounts.map((d, i): [string, Figure] => [`installmentDiscounts.${i}.amount`, d.amount]),
  ];
  const differs = figures.flatMap(([field, f]) => (f.expected != null && f.value != null ? [{ field, bank: f.value, app: f.expected }] : []));
  const calculated: { field: string; value: number }[] = figures.flatMap(([field, f]) => (f.calculated && f.value != null ? [{ field, value: f.value }] : []));
  if (r.loanStampDuty != null) calculated.push({ field: "loanStampDuty", value: r.loanStampDuty });
  return { differs, calculated };
}
