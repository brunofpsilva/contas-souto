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

export const BANK_MAX = 60;
export const COST_NAME_MAX = 60;
export const CONDITION_MAX = 120;
/** Most rows of upfront costs, and of conditions, an offer can have. */
export const OFFER_ROWS_MAX = 20;
/** Longest term, in months (50 years). */
export const TERM_MAX = 600;

/** Form and URL value for expenses with no room (not a table row; it can't be deleted). */
export const NO_ROOM = "none";
