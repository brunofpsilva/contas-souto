import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateExpense } from "@/actions/expenses";
import { ExpenseForm } from "@/components/expense-form";
import { db, schema } from "@/db";
import { getT } from "@/i18n/server";
import { getMilestoneDates, listPayees, listRooms, userNames } from "@/lib/data";
import { NO_ROOM } from "@/lib/domain";
import { shortDate, toInputAmount } from "@/lib/format";
import { dayOf } from "@/lib/months";
import { DeleteExpense } from "./delete-expense";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.editExpense };
}

export default async function EditExpensePage({ params }: PageProps<"/expenses/[id]/edit">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const p = schema.payments;
  const [t, [e], payments, dates, rooms, names, payees] = await Promise.all([
    getT(),
    db.select().from(schema.expenses).where(eq(schema.expenses.id, id)).limit(1),
    db.select().from(p).where(eq(p.expenseId, id)).orderBy(asc(p.month), asc(p.id)),
    getMilestoneDates(),
    listRooms(),
    userNames(),
    listPayees(),
  ]);
  if (!e) notFound();

  const name = (email: string) => names.get(email) ?? email;
  // "Paga por…" for the expense; "Pago por…" for one of several payments (Portuguese agreement).
  const paidBy = payments.length > 1 ? t.expenses.paymentPaidBy : t.expenses.paidBy;
  const paidNotes = Object.fromEntries(
    payments.flatMap((x) => (x.status === "paid" && x.paidBy && x.paidAt ? [[String(x.id), paidBy(name(x.paidBy), shortDate(t, dayOf(x.paidAt)))]] : [])),
  );

  return (
    <>
      <ExpenseForm
        action={updateExpense.bind(null, e.id)}
        submitText={t.common.save}
        dates={dates}
        rooms={rooms}
        payees={payees}
        paidNotes={paidNotes}
        initial={{
          description: e.description,
          category: e.category,
          room: e.roomId != null ? String(e.roomId) : NO_ROOM,
          payee: e.payee,
          note: e.note,
          version: e.updatedAt.toISOString(),
          payments: payments.map((x) => ({
            id: String(x.id),
            amount: toInputAmount(t, x.amount),
            month: x.month,
            when: x.atDeed ? "deed" : x.atConstructionEnd ? "construction" : "month",
            paid: x.status === "paid",
          })),
        }}
      />
      <div className="grid max-w-xl gap-2 border-t pt-4">
        <DeleteExpense id={e.id} description={e.description} />
        {e.createdBy && <p className="text-ink-muted text-sm">{t.expenses.createdBy(name(e.createdBy))}</p>}
      </div>
    </>
  );
}
