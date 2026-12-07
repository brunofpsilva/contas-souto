import { Check, Pencil, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Amount } from "@/components/amount";
import { BarLegend, BudgetBar } from "@/components/budget-bar";
import { Line } from "@/components/figures";
import { Section } from "@/components/section";
import { Timeline, TimelineItem } from "@/components/timeline";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Payment } from "@/db/schema";
import type { Messages } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { cycleOf } from "@/lib/cycle";
import { getExpense, getMilestoneDates, userNames } from "@/lib/data";
import { milestoneOf } from "@/lib/forecast";
import { capitalize, longMonth, shortDate } from "@/lib/format";
import { milestoneDate, type MilestoneDates } from "@/lib/milestones";
import { dayOf } from "@/lib/months";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.expense };
}

/** When a payment is due: "Dezembro", or the milestone with its date ("Escritura · 15 jan 2027"). */
function whenText(t: Messages, p: Payment, dates: MilestoneDates): string {
  const milestone = milestoneOf(p);
  if (!milestone) return capitalize(longMonth(t, p.month));
  const date = milestoneDate(milestone, dates);
  return date ? `${t.milestones[milestone].title} · ${shortDate(t, date)}` : t.milestones[milestone].title;
}

/**
 * One expense, to read (editing is a page of its own), in the style of a simulation's page: the
 * amount in large type and, in several payments, what is paid and still to pay; each payment down
 * a line of dots; the room and the payee beside the amount; the note.
 */
export default async function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  await requireUser();
  const [t, found, dates, names] = await Promise.all([getT(), params.then(({ id }) => getExpense(Number(id))), getMilestoneDates(), userNames()]);
  if (!found) notFound();
  const { expense: e, payments, room } = found;
  const current = cycleOf(new Date());
  const name = (email: string) => names.get(email) ?? email;

  const round = (v: number) => Math.round(v * 100) / 100;
  const paid = round(payments.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0));
  const total = round(payments.reduce((s, p) => s + p.amount, 0));
  const several = payments.length > 1;
  const overdue = (p: Payment) => p.status !== "paid" && p.month < current;
  // "Paga por…" for the expense; "Pago por…" for one of several payments (Portuguese agreement).
  const paidNote = (p: Payment) =>
    p.paidBy && p.paidAt ? (several ? t.expenses.paymentPaidBy : t.expenses.paidBy)(name(p.paidBy), shortDate(t, dayOf(p.paidAt))) : null;
  const only = several ? null : payments[0];

  return (
    // Phones: one column. From md up: the amount and its details in one card, full width; under it the payments
    // and the note side by side, both under a title so they line up.
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      <header className="flex items-start justify-between gap-3 md:col-span-12">
        <div className="grid min-w-0 gap-1">
          <h2 className="text-2xl font-semibold wrap-break-word">{e.description}</h2>
          <p className="text-ink-muted">{t.categories[e.category]}</p>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href={`/expenses/${e.id}/edit`}>
            <Pencil aria-hidden />
            {t.common.edit}
          </Link>
        </Button>
      </header>

      {/* The one big number, full width, with what it is for beside it (under it on phones): no half-empty column. */}
      <Card className="md:col-span-12 md:grid md:grid-cols-12">
        <div className="grid content-start gap-1 p-4 md:col-span-7 md:px-6 md:py-5">
          <h3 className="text-ink-muted text-sm">{several ? t.expenseForm.total : t.expenseForm.amount}</h3>
          <p className="text-figure font-semibold">
            <Amount v={total} />
          </p>
          {several ? (
            <div className="mt-2 grid gap-2">
              <BudgetBar paid={paid} unpaid={round(total - paid)} />
              <BarLegend paid={paid} unpaid={round(total - paid)} />
            </div>
          ) : (
            only &&
            (only.status === "paid" ? (
              <p className="text-ink-muted flex items-center gap-1.5 text-sm">
                <Check className="size-4 shrink-0" aria-hidden />
                {paidNote(only) ?? t.expenses.paidBadge}
              </p>
            ) : overdue(only) ? (
              <p className="text-warning flex items-center gap-1.5 text-sm font-medium">
                <TriangleAlert className="size-4 shrink-0" aria-hidden />
                {t.expenses.overdue(longMonth(t, only.month))}
              </p>
            ) : (
              <p className="text-ink-muted text-sm">
                {t.common.toPay} · {whenText(t, only, dates)}
              </p>
            ))
          )}
        </div>
        <dl className="grid content-center gap-2 border-t p-4 md:col-span-5 md:border-t-0 md:border-l md:px-6 md:py-5">
          <Line label={t.expenses.facets.room} text>{room ?? t.budget.noRoom}</Line>
          <Line label={t.expenses.facets.payee} text>{e.payee || t.expenses.noPayee}</Line>
        </dl>
      </Card>

      {/* Under it, sections that all start with a title, so they line up. */}
      {several && (
        <Section id="payments" title={t.expenseForm.installments} className="md:col-span-7">
          <Card className="p-4">
            {/* Dark dot: paid; lighter: still to pay (the two tones of the bar above). */}
            <Timeline>
              {payments.map((p, i) => (
                <TimelineItem key={p.id} dot={p.status === "paid" ? "dark" : "light"}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{t.expenseForm.installmentTitle(i + 1)}</span>
                    <Amount v={p.amount} className="font-semibold" />
                  </div>
                  {/* An overdue payment says its month in the warning, so it isn't written twice. */}
                  {overdue(p) ? (
                    <span className="text-warning flex items-center gap-1.5 text-sm font-medium">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      {t.expenses.paymentOverdue(longMonth(t, p.month))}
                    </span>
                  ) : (
                    <span className="text-ink-muted text-sm">{whenText(t, p, dates)}</span>
                  )}
                  {p.status === "paid" && (
                    <span className="text-ink-muted flex items-center gap-1.5 text-sm">
                      <Check className="size-4 shrink-0" aria-hidden />
                      {paidNote(p) ?? t.expenseForm.paymentPaid}
                    </span>
                  )}
                </TimelineItem>
              ))}
            </Timeline>
          </Card>
        </Section>
      )}

      {e.note && (
        <Section id="note" title={t.expenses.note} className={several ? "md:col-span-5" : "md:col-span-7"}>
          <Card className="p-4">
            <p className="wrap-break-word whitespace-pre-line">{e.note}</p>
          </Card>
        </Section>
      )}

      {/* Who made it closes the page, full width, instead of hanging under a column. */}
      {e.createdBy && <p className="text-ink-muted border-t pt-3 text-xs md:col-span-12">{t.expenses.createdBy(name(e.createdBy))}</p>}
    </div>
  );
}
