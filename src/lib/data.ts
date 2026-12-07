// Reads shared by the pages.
import { and, asc, count, desc, eq, isNull, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Expense, MortgageOffer, OfferDocument, OfferRevision, Payment } from "@/db/schema";
import { computeAvailable, markIncluded } from "./accounts";
import type { BudgetRoom } from "./budget";
import { isRowId, type Category, type Status } from "./domain";
import type { MilestoneDates } from "./milestones";
import { computeTrend, type Trend } from "./trend";

export async function getSettings() {
  const [s] = await db.select().from(schema.settings).limit(1);
  if (s) return s;
  const [created] = await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(schema.settings).limit(1))[0];
}

export async function getAccounts() {
  const [accounts, settings] = await Promise.all([db.select().from(schema.accounts).orderBy(asc(schema.accounts.name)), getSettings()]);
  const withSelection = markIncluded(accounts, settings.selectedAccounts);
  return {
    accounts: withSelection,
    available: computeAvailable(withSelection),
    manualSelection: settings.selectedAccounts != null,
    reserve: settings.reserve,
  };
}

/** Dates of the deed and of the end of construction. */
export async function getMilestoneDates(): Promise<MilestoneDates> {
  const s = await getSettings();
  return { deedDate: s.deedDate, constructionEndDate: s.constructionEndDate };
}

/** Day-to-day spending written by hand, by cycle. */
async function getSpendingOverrides(): Promise<Map<string, number>> {
  const o = schema.spendingOverrides;
  const rows = await db.select({ month: o.month, amount: o.amount }).from(o);
  return new Map(rows.map((r) => [r.month, r.amount]));
}

/** Day-to-day forecast from the transactions stored in the last sync. */
export async function getTrend(): Promise<Trend> {
  const t = schema.transactions;
  const transactions = await db
    .select({
      month: t.month,
      amount: t.amount,
      currency: t.currency,
      categoryId: t.categoryId,
      parentCategoryId: t.parentCategoryId,
      categoryName: t.categoryName,
      categoryGroup: t.categoryGroup,
      note: t.note,
      date: t.date,
      isTransfer: t.isTransfer,
    })
    .from(t);
  return computeTrend({ transactions, spendingOverrides: await getSpendingOverrides() });
}

/** Rooms of the house, in the order they were created. */
export async function listRooms(): Promise<BudgetRoom[]> {
  const r = schema.rooms;
  return db.select({ id: r.id, name: r.name, budget: r.budget }).from(r).orderBy(asc(r.id));
}

/** Every mortgage offer, in the order they were added (see `sortOffers` for the list's order). */
export async function listOffers(): Promise<MortgageOffer[]> {
  const o = schema.mortgageOffers;
  return db.select().from(o).orderBy(asc(o.id));
}

/**
 * One expense by its id from the address, with its payments (by month) and the name of its room;
 * null when the id isn't valid or the expense is gone.
 */
export async function getExpense(id: number): Promise<{ expense: Expense; payments: Payment[]; room: string | null } | null> {
  if (!isRowId(id)) return null;
  const e = schema.expenses;
  const p = schema.payments;
  const [[row], payments] = await Promise.all([
    db.select({ expense: e, room: schema.rooms.name }).from(e).leftJoin(schema.rooms, eq(schema.rooms.id, e.roomId)).where(eq(e.id, id)).limit(1),
    db.select().from(p).where(eq(p.expenseId, id)).orderBy(asc(p.month), asc(p.id)),
  ]);
  return row ? { expense: row.expense, payments, room: row.room } : null;
}

/** One offer by its id from the address; null when the id isn't valid or the offer is gone. */
export async function getOffer(id: number): Promise<MortgageOffer | null> {
  if (!isRowId(id)) return null;
  const o = schema.mortgageOffers;
  const [offer] = await db.select().from(o).where(eq(o.id, id)).limit(1);
  return offer ?? null;
}

/** Claude's latest change to a simulation not undone yet, or null. */
export async function latestOfferRevision(offerId: number): Promise<OfferRevision | null> {
  if (!isRowId(offerId)) return null;
  const rv = schema.offerRevisions;
  const [revision] = await db
    .select()
    .from(rv)
    .where(and(eq(rv.offerId, offerId), isNull(rv.undoneAt)))
    .orderBy(desc(rv.createdAt))
    .limit(1);
  return revision ?? null;
}

/** Banks already used, for the form's suggestions. */
export async function listBanks(): Promise<string[]> {
  const o = schema.mortgageOffers;
  const rows = await db.selectDistinct({ bank: o.bank }).from(o).orderBy(asc(o.bank));
  return rows.map((r) => r.bank);
}

/** Origins of the simulations already used (intermediaries, "Banco"), for the form's suggestions. */
export async function listOrigins(): Promise<string[]> {
  const o = schema.mortgageOffers;
  const rows = await db.selectDistinct({ origin: o.origin }).from(o).where(ne(o.origin, "")).orderBy(asc(o.origin));
  return rows.map((r) => r.origin);
}

/** How many files each simulation has attached, by its id (none: not in the map). */
export async function countOfferDocuments(): Promise<Map<number, number>> {
  const d = schema.offerDocuments;
  const rows = await db.select({ offerId: d.offerId, n: count() }).from(d).groupBy(d.offerId);
  return new Map(rows.map((r) => [r.offerId, r.n]));
}

/** The files attached to a simulation, without their bytes, in the order they were attached. */
export async function listOfferDocuments(offerId: number): Promise<Omit<OfferDocument, "data">[]> {
  if (!isRowId(offerId)) return [];
  const d = schema.offerDocuments;
  return db
    .select({ id: d.id, offerId: d.offerId, name: d.name, type: d.type, size: d.size, createdBy: d.createdBy, createdAt: d.createdAt })
    .from(d)
    .where(eq(d.offerId, offerId))
    .orderBy(asc(d.id));
}

/** One file of a simulation, with its bytes; null when either id isn't valid or the file is gone. */
export async function getOfferDocument(offerId: number, id: number): Promise<OfferDocument | null> {
  if (!isRowId(offerId) || !isRowId(id)) return null;
  const d = schema.offerDocuments;
  const [doc] = await db.select().from(d).where(and(eq(d.id, id), eq(d.offerId, offerId))).limit(1);
  return doc ?? null;
}

/** Payees already used, by name (for the form's suggestions and to keep one spelling). */
export async function listPayees(): Promise<string[]> {
  const e = schema.expenses;
  const rows = await db.selectDistinct({ payee: e.payee }).from(e).where(ne(e.payee, "")).orderBy(asc(e.payee));
  return rows.map((r) => r.payee);
}

/** Map email -> first name, to show who did what. */
export async function userNames(): Promise<Map<string, string>> {
  const rows = await db.select({ email: schema.users.email, name: schema.users.name }).from(schema.users);
  return new Map(rows.map((u) => [u.email, u.name.split(" ")[0] || u.name]));
}

export interface PaymentView {
  id: number;
  expenseId: number;
  description: string;
  amount: number;
  month: string;
  category: Category;
  status: Status;
  atDeed: boolean;
  atConstructionEnd: boolean;
  /** null = no room */
  roomId: number | null;
  room: string | null;
  /** "" = no payee */
  payee: string;
  /** Position among the expense's payments (1-based) and how many it has: "2/3". */
  installment: number;
  installments: number;
  /** The whole expense (sum of its payments); equals `amount` when paid at once. */
  total: number;
}

/** Every payment (one per expense, or one per installment), with its expense and room. */
export async function listPayments(): Promise<PaymentView[]> {
  const p = schema.payments;
  const e = schema.expenses;
  const [rows, rooms] = await Promise.all([
    db
      .select({ payment: p, description: e.description, category: e.category, roomId: e.roomId, payee: e.payee })
      .from(p)
      .innerJoin(e, eq(e.id, p.expenseId))
      .orderBy(asc(p.month), asc(p.id)),
    listRooms(),
  ]);
  const roomNames = new Map(rooms.map((r) => [r.id, r.name]));
  // Rows come by month, so counting them in order gives each installment's position.
  const seen = new Map<number, number>();
  const totals = new Map<number, number>();
  for (const { payment: x } of rows) {
    seen.set(x.expenseId, (seen.get(x.expenseId) ?? 0) + 1);
    totals.set(x.expenseId, (totals.get(x.expenseId) ?? 0) + x.amount);
  }
  const position = new Map<number, number>();
  return rows.map(({ payment: x, ...r }) => {
    const installment = (position.get(x.expenseId) ?? 0) + 1;
    position.set(x.expenseId, installment);
    return {
      id: x.id,
      expenseId: x.expenseId,
      description: r.description,
      amount: x.amount,
      month: x.month,
      category: r.category,
      status: x.status,
      atDeed: x.atDeed,
      atConstructionEnd: x.atConstructionEnd,
      roomId: r.roomId,
      room: r.roomId != null ? (roomNames.get(r.roomId) ?? null) : null,
      payee: r.payee,
      installment,
      installments: seen.get(x.expenseId)!,
      total: Math.round(totals.get(x.expenseId)! * 100) / 100,
    };
  });
}
