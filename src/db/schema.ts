import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  BANK_MAX,
  CATEGORIES,
  type Clawback,
  type InstallmentDiscount,
  type InstallmentPeriod,
  type MonthlyCredit,
  DESCRIPTION_MAX,
  DOCUMENT_NAME_MAX,
  NOTE_MAX,
  OFFER_SOURCES,
  OFFER_STATUSES,
  ORIGIN_MAX,
  PAYEE_MAX,
  type OfferCondition,
  type OfferPerk,
  RATE_INDEXES,
  RATE_TYPES,
  ROOM_NAME_MAX,
  STATUSES,
  SYNC_SOURCES,
} from "../lib/domain";
import type { OfferBefore } from "../lib/offer-revisions";

export const categoryEnum = pgEnum("expense_category", CATEGORIES);
export const statusEnum = pgEnum("expense_status", STATUSES);
export const syncSourceEnum = pgEnum("sync_source", SYNC_SOURCES);
export const offerStatusEnum = pgEnum("offer_status", OFFER_STATUSES);
export const offerSourceEnum = pgEnum("offer_source", OFFER_SOURCES);
export const rateTypeEnum = pgEnum("rate_type", RATE_TYPES);
export const rateIndexEnum = pgEnum("rate_index", RATE_INDEXES);

const now = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** Bytes, as Node gives and takes them (postgres.js reads bytea into a Buffer). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Who has signed in to the app (updated on every sign-in). Used to show names instead of emails. */
export const users = pgTable("users", {
  email: text().primaryKey(),
  name: text().notNull(),
  createdAt: now(),
  lastLoginAt: now(),
});

/** Rooms of the house (editable in the app). An expense without a room is "No room". */
export const rooms = pgTable(
  "rooms",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: varchar({ length: ROOM_NAME_MAX }).notNull(),
    /** Maximum budget; null = no budget. */
    budget: numeric({ precision: 12, scale: 2, mode: "number" }),
    createdBy: text().references(() => users.email),
    createdAt: now(),
    updatedBy: text().references(() => users.email),
    updatedAt: now(),
  },
  (t) => [check("rooms_budget_positive", sql`${t.budget} >= 0`), uniqueIndex("rooms_name_unique").on(sql`lower(${t.name})`)],
);

/** What was bought. How and when it is paid is in `payments` (one or more per expense). */
export const expenses = pgTable(
  "expenses",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    description: varchar({ length: DESCRIPTION_MAX }).notNull(),
    category: categoryEnum().notNull().default("other"),
    note: varchar({ length: NOTE_MAX }).notNull().default(""),
    /** Who is paid (free text, spelled like earlier expenses); "" = no payee. */
    payee: varchar({ length: PAYEE_MAX }).notNull().default(""),
    /** Room of the house; null = no room (also when the room is deleted). */
    roomId: integer().references(() => rooms.id, { onDelete: "set null" }),

    createdBy: text().references(() => users.email),
    createdAt: now(),
    updatedBy: text().references(() => users.email),
    updatedAt: now(),
  },
  (t) => [index("expenses_room_idx").on(t.roomId)],
);

/** A payment of an expense: the whole amount at once, or one of several installments. */
export const payments = pgTable(
  "payments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    expenseId: integer()
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    amount: numeric({ precision: 12, scale: 2, mode: "number" }).notNull(),
    /** YYYY-MM */
    month: char({ length: 7 }).notNull(),
    status: statusEnum().notNull().default("planned"),
    /**
     * Paid at the deed signing: the month follows the deed date (the actions update it whenever
     * the date changes). Without a date set, the stored month counts.
     */
    atDeed: boolean().notNull().default(false),
    /** Paid at the end of construction (to the contractor): like `atDeed`, with the construction date. */
    atConstructionEnd: boolean().notNull().default(false),
    paidBy: text().references(() => users.email),
    paidAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    check("payments_amount_positive", sql`${t.amount} >= 0`),
    check("payments_month_format", sql`${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    // A planned payment doesn't store who paid.
    check("payments_paid_consistent", sql`${t.status} = 'paid' OR (${t.paidAt} IS NULL AND ${t.paidBy} IS NULL)`),
    // Paid at the deed or at the end of construction, never both.
    check("payments_one_milestone", sql`NOT (${t.atDeed} AND ${t.atConstructionEnd})`),
    index("payments_status_month_idx").on(t.status, t.month),
    index("payments_expense_idx").on(t.expenseId),
  ],
);

/** Latest snapshot of the Wallet accounts (replaced on every sync). */
export const accounts = pgTable("accounts", {
  id: text().primaryKey(), // Wallet id
  name: text().notNull(),
  type: text().notNull().default(""),
  balance: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
  currency: char({ length: 3 }).notNull().default("EUR"),
  syncedAt: timestamp({ withTimezone: true }).notNull(),
});

/**
 * Wallet transactions of the last 12 months (replaced on every update).
 * Only from the synced accounts; used to forecast salaries and day-to-day spending.
 */
export const transactions = pgTable(
  "transactions",
  {
    id: text().primaryKey(), // Wallet id
    accountId: text().notNull(),
    date: timestamp({ withTimezone: true }).notNull(),
    /** YYYY-MM in Lisbon time */
    month: char({ length: 7 }).notNull(),
    /** Signed: negative = money out. */
    amount: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
    currency: char({ length: 3 }).notNull().default("EUR"),
    categoryId: text(),
    /** Base category, when the category is a custom one. */
    parentCategoryId: text(),
    categoryName: text().notNull().default(""),
    categoryGroup: text().notNull().default(""),
    note: varchar({ length: NOTE_MAX }).notNull().default(""),
    isTransfer: boolean().notNull().default(false),
    syncedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index("transactions_month_idx").on(t.month)],
);

/** A single row (id = 1) with the shared settings. */
export const settings = pgTable(
  "settings",
  {
    id: integer().primaryKey().default(1),
    reserve: numeric({ precision: 12, scale: 2, mode: "number" }).notNull().default(0),
    /** null = by default the accounts with a positive balance count. */
    selectedAccounts: text().array(),
    /** YYYY-MM-DD; null = no date yet. The forecast runs up to this date. */
    deedDate: date({ mode: "string" }),
    /** YYYY-MM-DD; null = no date yet. Day the end of construction is paid to the contractor. */
    constructionEndDate: date({ mode: "string" }),
    /** House purchase (for the mortgage): price and deposit already paid; null = not set. */
    housePrice: numeric({ precision: 12, scale: 2, mode: "number" }),
    depositPaid: numeric({ precision: 12, scale: 2, mode: "number" }),
    /** Part of the house bought with IMT Jovem (buyers up to 35): 0, 0.5 or 1; all of it by default. */
    youngBuyerShare: numeric({ precision: 3, scale: 2, mode: "number" }).notNull().default(1),
    updatedBy: text().references(() => users.email),
    updatedAt: now(),
  },
  (t) => [
    check("settings_single_row", sql`${t.id} = 1`),
    check("settings_reserve_positive", sql`${t.reserve} >= 0`),
    check("settings_house_price_positive", sql`${t.housePrice} >= 0`),
    check("settings_deposit_positive", sql`${t.depositPaid} >= 0`),
    check("settings_young_buyer_share_range", sql`${t.youngBuyerShare} BETWEEN 0 AND 1`),
  ],
);

/**
 * A mortgage simulation from a bank. The bank's own figures are kept
 * as given; the app only checks them and compares (docs/credito-habitacao.md).
 */
export const mortgageOffers = pgTable(
  "mortgage_offers",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    bank: varchar({ length: BANK_MAX }).notNull(),
    /** Who gave the simulation: "Banco" or a credit intermediary's name; empty when not said. */
    origin: varchar({ length: ORIGIN_MAX }).notNull().default(""),
    status: offerStatusEnum().notNull().default("active"),
    source: offerSourceEnum().notNull().default("manual"),
    /** When the bank made the simulation; its Euribor is the average of the month before. */
    receivedOn: date({ mode: "string" }),
    validUntil: date({ mode: "string" }),
    amount: numeric({ precision: 12, scale: 2, mode: "number" }).notNull(),
    termMonths: integer().notNull(),
    rateType: rateTypeEnum().notNull(),
    /** Variable and mixed rates; null on a fixed rate. */
    rateIndex: rateIndexEnum(),
    /** Percentages. `indexValue` is the Euribor the bank used. */
    indexValue: numeric({ precision: 6, scale: 3, mode: "number" }),
    spread: numeric({ precision: 6, scale: 3, mode: "number" }),
    fixedRate: numeric({ precision: 6, scale: 3, mode: "number" }),
    /**
     * The ECB's Euribor for `rateIndex` in the month before `receivedOn`, saved with the
     * simulation so it doesn't change later; used when the bank didn't give `indexValue`.
     */
    referenceEuribor: numeric({ precision: 6, scale: 3, mode: "number" }),
    /** Mixed rate: years at the fixed rate. */
    fixedYears: integer(),
    tan: numeric({ precision: 6, scale: 3, mode: "number" }),
    taeg: numeric({ precision: 6, scale: 3, mode: "number" }),
    /**
     * Derived from `installmentPeriods`, kept in step for the version that was live before them:
     * the first period's amount and, on a mixed rate, the first variable one's. Not read by the
     * app; the columns go in a later migration, once no deployed version reads them.
     */
    installment: numeric({ precision: 12, scale: 2, mode: "number" }),
    installmentAfter: numeric({ precision: 12, scale: 2, mode: "number" }),
    /**
     * The installment month by month, from month 1 to `termMonths`, without gaps (src/lib/mortgage.ts).
     * Empty: worked out from `installment`, `installmentAfter` and `fixedYears` (a row saved by the
     * version before the periods, while it was still live).
     */
    installmentPeriods: jsonb().$type<InstallmentPeriod[]>().notNull().default([]),
    /** Campaigns that lower what is paid without changing what is owed ("spread zero for 2 years"). */
    installmentDiscounts: jsonb().$type<InstallmentDiscount[]>().notNull().default([]),
    /** Money the bank pays back into the account every month. */
    monthlyCredits: jsonb().$type<MonthlyCredit[]>().notNull().default([]),
    /** Until when the bank takes the campaigns back if the loan is paid off or moved; null: never. */
    clawback: jsonb().$type<Clawback>(),
    insuranceMonthly: numeric({ precision: 12, scale: 2, mode: "number" }),
    /** Other required monthly costs (account fees, bundled products). */
    otherMonthly: numeric({ precision: 12, scale: 2, mode: "number" }),
    /** Montante total imputado ao consumidor. */
    mtic: numeric({ precision: 14, scale: 2, mode: "number" }),
    /** Costs paid at the deed (stamp duty, valuation, fees…). */
    upfrontCosts: jsonb().$type<{ name: string; amount: number }[]>().notNull().default([]),
    /** What the bank asks for (salary account, card, insurance with the bank…), by kind. */
    conditions: jsonb("offer_conditions").$type<OfferCondition[]>().notNull().default([]),
    /**
     * The conditions as plain sentences, before they had a kind: no longer read or written (their
     * rows were copied to `offer_conditions`). The column goes in a later migration, once no
     * deployed version reads it.
     */
    legacyConditions: jsonb("conditions").$type<string[]>().notNull().default([]),
    /** What the bank offers (cashback, the deed paid…); an amount at the deed lowers what is paid there. */
    perks: jsonb().$type<OfferPerk[]>().notNull().default([]),
    /**
     * Commission on paying part of the loan early, in percent of what is paid, as the bank states
     * it: in the fixed-rate years and in the variable-rate ones. Null: the law's (src/lib/mortgage.ts).
     */
    earlyRepaymentFixed: numeric({ precision: 6, scale: 3, mode: "number" }),
    earlyRepaymentVariable: numeric({ precision: 6, scale: 3, mode: "number" }),
    /** Read by Claude: the sentence each field came from, by field name. */
    sources: jsonb().$type<Record<string, string>>(),
    /**
     * Read by Claude: the document the simulation came from, as Claude transcribed it, so another
     * chat can check the simulation against it without the file (the file itself is in offer_documents).
     */
    documentText: text(),
    note: varchar({ length: NOTE_MAX }).notNull().default(""),
    createdBy: text().references(() => users.email),
    createdAt: now(),
    updatedBy: text().references(() => users.email),
    updatedAt: now(),
    /** When Claude last changed it (the connector); null once it is saved in the app. */
    claudeEditedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    check("mortgage_offers_amount_positive", sql`${t.amount} > 0`),
    check("mortgage_offers_term_range", sql`${t.termMonths} BETWEEN 1 AND 600`),
    check("mortgage_offers_installment_positive", sql`${t.installment} >= 0`),
    // At most one offer feeds the forecast.
    uniqueIndex("mortgage_offers_one_chosen").on(t.status).where(sql`${t.status} = 'chosen'`),
  ],
);

/**
 * The files a simulation came from (a bank's PDF, prints), attached in the app: kept so a later chat
 * with Claude can check the simulation against them. Gone with the simulation.
 */
export const offerDocuments = pgTable(
  "offer_documents",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    offerId: integer()
      .notNull()
      .references(() => mortgageOffers.id, { onDelete: "cascade" }),
    name: varchar({ length: DOCUMENT_NAME_MAX }).notNull(),
    /** One of DOCUMENT_TYPES, told by the file's first bytes. */
    type: varchar({ length: 40 }).notNull(),
    size: integer().notNull(),
    data: bytea().notNull(),
    createdBy: text().references(() => users.email),
    createdAt: now(),
  },
  (t) => [index("offer_documents_offer_idx").on(t.offerId)],
);

/**
 * A change Claude made to a simulation (the connector), with the simulation as it was before, so it
 * can be undone in the app. Only the latest can be: `createdAt` is the simulation's `updatedAt` it left.
 */
export const offerRevisions = pgTable(
  "offer_revisions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    offerId: integer()
      .notNull()
      .references(() => mortgageOffers.id, { onDelete: "cascade" }),
    before: jsonb().$type<OfferBefore>().notNull(),
    /** The fields that changed, by their names in the code. */
    changed: text().array().notNull(),
    source: offerSourceEnum().notNull().default("claude"),
    createdAt: now(),
    undoneAt: timestamp({ withTimezone: true }),
    undoneBy: text().references(() => users.email),
  },
  (t) => [index("offer_revisions_offer_idx").on(t.offerId, t.createdAt)],
);

/** Euribor from the ECB: the average of the daily rates of each month (%), by index. */
export const euriborRates = pgTable(
  "euribor_rates",
  {
    rateIndex: rateIndexEnum().notNull(),
    /** YYYY-MM */
    month: char({ length: 7 }).notNull(),
    value: numeric({ precision: 6, scale: 3, mode: "number" }).notNull(),
    updatedAt: now(),
  },
  (t) => [primaryKey({ columns: [t.rateIndex, t.month] })],
);

/** Day-to-day spending and rent written by hand for a cycle (replaces the automatic forecast). */
export const spendingOverrides = pgTable(
  "spending_overrides",
  {
    /** Cycle YYYY-MM. In the current cycle, it is what is still to be spent. */
    month: char({ length: 7 }).primaryKey(),
    amount: numeric({ precision: 12, scale: 2, mode: "number" }).notNull(),
    updatedBy: text().references(() => users.email),
    updatedAt: now(),
  },
  (t) => [check("spending_overrides_amount_positive", sql`${t.amount} >= 0`)],
);

/** Log of every sync with Wallet (manual or from the cron). */
export const syncs = pgTable(
  "syncs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    source: syncSourceEnum().notNull(),
    startedBy: text().references(() => users.email),
    startedAt: now(),
    finishedAt: timestamp({ withTimezone: true }),
    ok: boolean(),
    message: text(),
    errorCode: text(),
    accountCount: integer(),
    /** Transactions read in this sync (null = the transactions were not updated). */
    transactionCount: integer(),
    /** Wallet said it was still syncing (X-Sync-In-Progress). */
    walletSyncing: boolean().notNull().default(false),
  },
  (t) => [index("syncs_started_idx").on(t.startedAt)],
);

export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;
export type Payment = typeof payments.$inferSelect;
export type Room = typeof rooms.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type Sync = typeof syncs.$inferSelect;
export type User = typeof users.$inferSelect;
export type MortgageOffer = typeof mortgageOffers.$inferSelect;
export type OfferDocument = typeof offerDocuments.$inferSelect;
export type OfferRevision = typeof offerRevisions.$inferSelect;
