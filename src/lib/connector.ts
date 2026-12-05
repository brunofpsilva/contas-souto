// The Claude connector's pure parts (docs/credito-habitacao.md, section 8): what the tools receive,
// how a simulation read by Claude becomes the form's values, and what goes back to Claude.
import { z } from "zod";
import { BANK_MAX, CONDITION_MAX, COST_NAME_MAX, NOTE_MAX, OFFER_ROWS_MAX, RATE_INDEXES, RATE_TYPES, TERM_MAX } from "./domain";
import type { ResolvedOffer } from "./mortgage";
import { EMPTY_OFFER, type OfferValues } from "./offer-validation";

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
const percent = (what: string) => z.number().min(-5).max(30).nullish().describe(`${what} In percent: 2.6 means 2.6 %.`);

/** What `add_mortgage_simulation` receives. Null and missing are the same: not in the document. */
export const offerInputSchema = z.object({
  bank: z.string().trim().min(1).max(BANK_MAX).describe("The bank's name, as the document writes it."),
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
    .array(z.string().trim().min(1).max(CONDITION_MAX))
    .max(OFFER_ROWS_MAX)
    .nullish()
    .describe("What the bank asks for to keep the spread (salary account, card, insurance with the bank), one per row."),
  note: z.string().trim().max(NOTE_MAX).nullish().describe(`Anything else worth keeping, at most ${NOTE_MAX} characters.`),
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

/** A number as the form would have it typed: a comma for the decimals, so "1.125" is never read as 1125. */
const typed = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

/** The simulation as the form's values, so it goes through the same validation as one typed by hand. */
export function toOfferValues(input: OfferInput): OfferValues {
  return {
    ...EMPTY_OFFER,
    bank: plainText(input.bank),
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
    note: plainText(input.note ?? ""),
    costs: (input.upfrontCosts ?? []).map((c) => ({ name: plainText(c.name), amount: typed(c.amount) })),
    conditions: (input.conditions ?? []).map(plainText),
  };
}

/** The tool's field names, by the name of the form's field each source is shown under. */
const SOURCE_FIELDS: Record<string, string> = {
  bank: "bank",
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
  upfrontCosts: "costs",
  conditions: "conditions",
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

const FIGURES = ["indexValue", "spread", "fixedRate", "tan", "installment", "installmentAfter", "taeg", "mtic"] as const;

/**
 * What the app's maths says about the bank's figures: where they differ beyond the tolerance
 * (`differs`, the bank's and the app's) and what the app worked out because the bank didn't say.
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
