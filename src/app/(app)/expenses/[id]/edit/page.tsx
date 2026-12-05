import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateExpense } from "@/actions/expenses";
import { ExpenseForm } from "@/components/expense-form";
import { getT } from "@/i18n/server";
import { getExpense, getMilestoneDates, listPayees, listRooms, userNames } from "@/lib/data";
import { NO_ROOM } from "@/lib/domain";
import { shortDate, toInputAmount } from "@/lib/format";
import { dayOf } from "@/lib/months";
import { DeleteExpense } from "./delete-expense";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.editExpense };
}

export default async function EditExpensePage({ params }: PageProps<"/expenses/[id]/edit">) {
  await requireUser();
  const [t, found, dates, rooms, names, payees] = await Promise.all([
    getT(),
    params.then(({ id }) => getExpense(Number(id))),
    getMilestoneDates(),
    listRooms(),
    userNames(),
    listPayees(),
  ]);
  if (!found) notFound();
  const { expense: e, payments } = found;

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
