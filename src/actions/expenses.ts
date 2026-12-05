"use server";

import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { Payment } from "@/db/schema";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getMilestoneDates, listPayees } from "@/lib/data";
import { knownSpelling, readExpenseForm, validateExpense, type ExpenseErrors, type ExpenseValues, type PaymentData } from "@/lib/validation";

export type ExpenseFormState = {
  errors: ExpenseErrors;
  message?: string;
  /** What was submitted, so the form doesn't lose what was typed. */
  values: ExpenseValues;
} | null;

const e = schema.expenses;
const p = schema.payments;

function isValidId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0;
}

/** The chosen room may have been deleted in the meantime (by someone else). */
async function roomExists(id: number | null): Promise<boolean> {
  if (id == null) return true;
  const [r] = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.id, id)).limit(1);
  return Boolean(r);
}

/** The payment's columns. Who paid and when are kept while it stays paid, and set when it becomes paid. */
function paymentRow(x: PaymentData, old: Payment | undefined, me: string) {
  const { id: _, ...row } = x;
  const paid = x.status === "paid";
  const who = !paid
    ? { paidBy: null, paidAt: null }
    : old?.status === "paid"
      ? { paidBy: old.paidBy, paidAt: old.paidAt }
      : { paidBy: me, paidAt: new Date() };
  return { ...row, ...who };
}

export async function createExpense(_previous: ExpenseFormState, form: FormData): Promise<ExpenseFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readExpenseForm(form.entries());
  const r = validateExpense(values, await getMilestoneDates(), t);
  if (!r.ok) return { errors: r.errors, values };
  if (!(await roomExists(r.expense.roomId))) return { errors: { roomId: t.expenseForm.roomGone }, values };
  r.expense.payee = knownSpelling(r.expense.payee, await listPayees());

  await db.transaction(async (tx) => {
    const [{ id }] = await tx
      .insert(e)
      .values({ ...r.expense, createdBy: me.email, updatedBy: me.email })
      .returning({ id: e.id });
    await tx.insert(p).values(r.payments.map((x) => ({ ...paymentRow(x, undefined, me.email), expenseId: id })));
  });

  revalidatePath("/", "layout");
  redirect(form.get("next") === "another" ? "/expenses/new?added=1" : "/expenses");
}

export async function updateExpense(id: number, _previous: ExpenseFormState, form: FormData): Promise<ExpenseFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readExpenseForm(form.entries());
  if (!isValidId(id)) return { errors: {}, message: t.expenses.gone, values };

  const [current] = await db.select({ id: e.id }).from(e).where(eq(e.id, id)).limit(1);
  if (!current) return { errors: {}, message: t.expenses.gone, values };

  const r = validateExpense(values, await getMilestoneDates(), t);
  if (!r.ok) return { errors: r.errors, values };
  if (!(await roomExists(r.expense.roomId))) return { errors: { roomId: t.expenseForm.roomGone }, values };
  r.expense.payee = knownSpelling(r.expense.payee, await listPayees());

  // Payments sent with an id are updated, without one are added, and the ones not sent are deleted.
  const outcome = await db.transaction(async (tx) => {
    // Locked until the end, so nobody can change or delete it meanwhile. Deleted already: new payments
    // would break the foreign key. Changed since the form was loaded: the form would undo that change
    // and delete the payments it doesn't know about (paid ones included).
    const [now] = await tx.select({ updatedAt: e.updatedAt }).from(e).where(eq(e.id, id)).for("update");
    if (!now) return "gone";
    if (values.version && now.updatedAt.getTime() !== new Date(values.version).getTime()) return "changed";
    await tx
      .update(e)
      .set({ ...r.expense, updatedBy: me.email, updatedAt: new Date() })
      .where(eq(e.id, id));
    const saved = new Map((await tx.select().from(p).where(eq(p.expenseId, id))).map((x) => [x.id, x]));
    const kept = new Set<number>();
    for (const x of r.payments) {
      // An id of another expense (or sent twice) counts as a new payment.
      const old = x.id != null && !kept.has(x.id) ? saved.get(x.id) : undefined;
      const row = paymentRow(x, old, me.email);
      if (old) {
        kept.add(old.id);
        await tx.update(p).set(row).where(eq(p.id, old.id));
      } else {
        await tx.insert(p).values({ ...row, expenseId: id });
      }
    }
    const removed = [...saved.keys()].filter((k) => !kept.has(k));
    if (removed.length) await tx.delete(p).where(inArray(p.id, removed));
    return "saved";
  });

  revalidatePath("/", "layout");
  if (outcome !== "saved") return { errors: {}, message: t.expenses[outcome], values };
  redirect(`/expenses/${id}`);
}

/** Deletes the expense (and its payments) and goes back to the list. Only returns something if it goes wrong. */
export async function deleteExpense(id: number): Promise<{ ok: false; message: string }> {
  await requireUser();
  const t = await getT();
  if (!isValidId(id)) return { ok: false, message: t.common.somethingWrong };
  const rows = await db.delete(e).where(eq(e.id, id)).returning({ id: e.id });
  revalidatePath("/", "layout");
  if (!rows.length) return { ok: false, message: t.expenses.gone };
  redirect("/expenses");
}
