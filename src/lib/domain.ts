// Fixed domain values, shared by the database, validation and the UI.
// What is stored is a key; the label shown on screen comes from the dictionaries in src/i18n.

export const CATEGORIES = [
  "deed_and_taxes",
  "renovation",
  "furniture",
  "appliances",
  "kitchen",
  "utilities",
  "moving",
  "decoration",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STATUSES = ["planned", "paid"] as const;
export type Status = (typeof STATUSES)[number];

export const SYNC_SOURCES = ["manual", "cron"] as const;
export type SyncSource = (typeof SYNC_SOURCES)[number];

/** Largest id a table has (Postgres integer): a bigger one in an address or an action is no row. */
export const ID_MAX = 2_147_483_647;

/** Whether `id` can be a table row's id; anything else is answered as "not found", never sent to the database. */
export function isRowId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= ID_MAX;
}

export const DESCRIPTION_MAX = 120;
export const NOTE_MAX = 200;
export const ROOM_NAME_MAX = 40;
export const PAYEE_MAX = 60;
/** Most payments (installments) an expense can have. */
export const PAYMENTS_MAX = 60;

// Mortgage offers (docs/credito-habitacao.md).
/** "review" only comes from Claude (the connector); at most one offer is "chosen". */
export const OFFER_STATUSES = ["review", "active", "chosen", "rejected", "archived"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];
export const OFFER_SOURCES = ["manual", "claude"] as const;
export type OfferSource = (typeof OFFER_SOURCES)[number];
export const RATE_TYPES = ["variable", "fixed", "mixed"] as const;
export type RateType = (typeof RATE_TYPES)[number];
export const RATE_INDEXES = ["euribor_3m", "euribor_6m", "euribor_12m"] as const;
export type RateIndex = (typeof RATE_INDEXES)[number];

/**
 * What a bank asks for (docs/credito-habitacao.md, section 4.3): the usual ones by name, so they
 * read the same in every simulation and line up in the comparison; the rest is "other".
 */
export const CONDITION_KINDS = ["salary", "lifeInsurance", "homeInsurance", "card", "account", "directDebits", "other"] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

/**
 * A condition of a simulation: its kind, the bank's details, whether there is no loan without it
 * (`required`) or only the rate is lower with it, and then how many points the rate goes up
 * without it, when the bank says.
 */
export interface OfferCondition {
  kind: ConditionKind;
  detail: string;
  required: boolean;
  rateIncrease: number | null;
}

/** What the bank offers: a sentence and, for money received or not paid at the deed, its amount. */
export interface OfferPerk {
  text: string;
  atDeed: number | null;
}

/**
 * A stretch of the loan's installment (docs/credito-habitacao.md, section 6): months `fromMonth` to
 * `toMonth` (1-based, both included), at `rate` (the TAN of the stretch, in percent) with the
 * installment `amount` (contractual, without insurance), as the bank states them. Null: the app
 * works it out (the rate: the simulation's TAN in the fixed years, Euribor + spread after them).
 */
export interface InstallmentPeriod {
  fromMonth: number;
  toMonth: number;
  rate: number | null;
  amount: number | null;
  label?: string | null;
}

/**
 * A campaign that lowers what is paid in months `fromMonth` to `toMonth` without changing what is
 * still owed (the bank takes on the interest): `amount` a month or, without it, `rateDiscount`
 * points on the loan amount (amount × points / 100 / 12, to the cent).
 */
export interface InstallmentDiscount {
  fromMonth: number;
  toMonth: number;
  amount: number | null;
  rateDiscount: number | null;
  label: string;
}

/** Money the bank pays back into the account every month (the life insurance's premium, say). */
export interface MonthlyCredit {
  fromMonth: number;
  toMonth: number;
  amount: number;
  label: string;
}

/** The bank takes the campaigns back if the loan is paid off or moved to another bank by `untilMonth`. */
export interface Clawback {
  untilMonth: number;
  description: string;
}

/** Longest label of a period, a discount or a credit, and the clawback's description. */
export const PERIOD_LABEL_MAX = 120;
/** Most points a discount can take off the rate. */
export const RATE_DISCOUNT_MAX = 10;

export const BANK_MAX = 60;
/** Who gave the simulation: the bank itself or a credit intermediary's name. */
export const ORIGIN_MAX = 60;
export const COST_NAME_MAX = 60;
export const CONDITION_MAX = 120;
export const PERK_MAX = 120;
/** Most rows of upfront costs, of conditions and of perks an offer can have. */
export const OFFER_ROWS_MAX = 20;
/** Most points a condition can put on the rate. */
export const RATE_INCREASE_MAX = 5;
/** Longest term, in months (50 years). */
export const TERM_MAX = 600;

/** Longest transcription of a simulation's document that Claude can save with it (a FINE's pages with figures). */
export const DOCUMENT_TEXT_MAX = 40_000;
/** Most files (the PDF, prints) attached to one simulation. */
export const OFFER_DOCUMENTS_MAX = 5;
/** Largest file: under what a request to the app can carry on Vercel (4.5 MB). */
export const DOCUMENT_SIZE_MAX = 4 * 1024 * 1024;
/** Longest file name kept. */
export const DOCUMENT_NAME_MAX = 120;
/** The kinds of file a simulation's document can be, told by their first bytes (never by the name or the browser). */
export const DOCUMENT_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Form and URL value for expenses with no room (not a table row; it can't be deleted). */
export const NO_ROOM = "none";
