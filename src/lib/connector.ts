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
  PERK_MAX,
  RATE_INCREASE_MAX,
  RATE_INDEXES,
  RATE_TYPES,
  TERM_MAX,
} from "./domain";
import { dayOf } from "./months";
import type { ResolvedOffer } from "./mortgage";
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
  installment: euros("Monthly installment (\"Prestação\"), without insurance; on a mixed rate, the one of the fixed years."),
  installmentAfter: euros("Mixed: the installment after the fixed years, if the document gives it."),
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
  upfrontCosts: z
    .array(z.object({ name: z.string().trim().min(1).max(COST_NAME_MAX), amount: z.number().nonnegative().max(1e10) }))
    .max(OFFER_ROWS_MAX)
    .nullish()
    .describe(
      "Costs paid at the deed, one row per cost as the document lists them: deed or DPA fees, registrations, certificates, valuation, commissions. " +
        "Leave out the IMT and the stamp duty on the purchase (the app works them out from the house price, with IMT Jovem) and the stamp duty on the loan (the app adds it). " +
        "Leave out the registrations that buyers with IMT Jovem don't pay (Decreto-Lei 48-D/2024) and say so in the note.",
    ),
  conditions: z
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
    .nullish()
    .describe("What the bank asks for to give these figures, one row per condition: required ones and those that lower the rate."),
  perks: z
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
    .nullish()
    .describe("What the bank offers with this simulation, one row per perk."),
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
  sources: z
    .record(z.string().max(40), z.string().max(2000))
    .refine((s) => Object.keys(s).length <= SOURCE_KEYS_MAX, `At most ${SOURCE_KEYS_MAX} sources.`)
    .nullish()
    .describe(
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

/**
 * The sources worth keeping, by the form's field names: only known fields, one line each, at most
 * SOURCE_MAX characters. Null when none is left.
 */
export function cleanSources(sources: Record<string, string> | null | undefined): Record<string, string> | null {
  const kept: Record<string, string> = {};
  for (const [key, text] of Object.entries(sources ?? {})) {
    // Own keys only: "constructor" or "toString" are not fields.
    const field = Object.hasOwn(SOURCE_FIELDS, key) ? SOURCE_FIELDS[key] : undefined;
    const line = typeof text === "string" ? plainText(text).trim().replace(/\s+/g, " ") : "";
    if (field && line) kept[field] = line.length > SOURCE_MAX ? `${line.slice(0, SOURCE_MAX - 1)}…` : line;
  }
  return Object.keys(kept).length ? kept : null;
}

/**
 * A change sent by Claude on top of the saved simulation: the fields sent replace the saved ones
 * (null empties them), the others stay. A field whose value changes loses its old source, which no
 * longer says where the value came from; a new source replaces the old one.
 */
export function mergeUpdate(
  saved: MortgageOffer,
  update: OfferUpdate,
): { input: OfferInput; sources: Record<string, string> | null } {
  const input: Record<string, unknown> = { ...savedAsInput(saved) };
  const sources: Record<string, string> = { ...(saved.sources ?? {}) };
  for (const [key, value] of Object.entries(update)) {
    // The tool's fields only (the schema already drops anything else): not the id, not the sources.
    const field = Object.hasOwn(SOURCE_FIELDS, key) || key === "note";
    if (value === undefined || !field) continue;
    if (Object.hasOwn(SOURCE_FIELDS, key) && !sameValue(input[key], value)) delete sources[SOURCE_FIELDS[key]];
    input[key] = value;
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

const FIGURES = ["indexValue", "spread", "fixedRate", "tan", "installment", "installmentAfter", "taeg", "mtic", "earlyRepaymentFixed", "earlyRepaymentVariable"] as const;

/**
 * What the app's maths says about the bank's figures: where they differ beyond the tolerance
 * (`differs`, the bank's and the app's; for the commissions on paying early, the law's most) and
 * what the app worked out because the bank didn't say.
 */
export function offerChecks(r: ResolvedOffer): {
  differs: { field: string; bank: number; app: number }[];
  calculated: { field: string; value: number }[];
} {
  const differs = FIGURES.flatMap((k) => (r[k].expected != null && r[k].value != null ? [{ field: k, bank: r[k].value!, app: r[k].expected! }] : []));
  const calculated: { field: string; value: number }[] = FIGURES.flatMap((k) => (r[k].calculated && r[k].value != null ? [{ field: k, value: r[k].value! }] : []));
  if (r.loanStampDuty != null) calculated.push({ field: "loanStampDuty", value: r.loanStampDuty });
  return { differs, calculated };
}
