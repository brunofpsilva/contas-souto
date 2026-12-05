import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { ExpenseRow } from "@/components/expense-row";
import { SegmentedLinks } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { cycleOf } from "@/lib/cycle";
import { getMilestoneDates, listPayments, listRooms } from "@/lib/data";
import { NO_ROOM } from "@/lib/domain";
import { applySelection, countBy, FACETS, NO_MILESTONE, readSelection, selectionQuery, type Facet, type Selection } from "@/lib/expense-filters";
import { countExpenses } from "@/lib/forecast";
import { capitalize, longMonth } from "@/lib/format";
import { groupByMonth, shownMonth } from "@/lib/grouping";
import { MILESTONES, type Milestone } from "@/lib/milestones";
import { newExpenseHref } from "@/lib/routes";
import { FilterMenu } from "./filter-menu";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.expenses };
}

// On opening, the list shows what is still to pay (?show=paid and ?show=all show the rest).
const FILTERS = ["unpaid", "paid", "all"] as const;
type Filter = (typeof FILTERS)[number];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const NO_FILTERS: Selection = { month: [], milestone: [], room: [], payee: [] };

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  await requireUser();
  const params = await searchParams;
  const filter: Filter = FILTERS.find((f) => f === params.show) ?? "unpaid";
  const [t, all, dates, rooms] = await Promise.all([getT(), listPayments(), getMilestoneDates(), listRooms()]);
  const currentMonth = cycleOf(new Date());
  const show = filter === "unpaid" ? null : filter;

  // ?month=YYYY-MM, ?milestone=deed|construction|none, ?room=ID|none, ?payee=NAME (empty = none); each can repeat.
  const roomValues = [...rooms.map((r) => String(r.id)), NO_ROOM];
  const milestoneValues: string[] = [...MILESTONES, NO_MILESTONE];
  const payees = [...new Set(all.map((e) => e.payee).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const payeeValues = [...payees, ""];
  const valid: Record<Exclude<Facet, "month">, string[]> = { milestone: milestoneValues, room: roomValues, payee: payeeValues };
  const sel = readSelection(params, (f, v) => (f === "month" ? MONTH.test(v) : valid[f].includes(v)));
  const filtered = FACETS.some((f) => sel[f].length > 0);

  const byStatus = all.filter((e) => filter === "all" || (filter === "paid") === (e.status === "paid"));
  const list = applySelection(byStatus, sel, currentMonth);
  const groups = groupByMonth(list, currentMonth);
  const total = Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;

  const href = (s: Selection, f: Filter = filter) => {
    const query = selectionQuery(f === "unpaid" ? null : f, s);
    return query ? `/expenses?${query}` : "/expenses";
  };
  const text: Record<Facet, (v: string) => string> = {
    month: (v) => capitalize(longMonth(t, v)),
    milestone: (v) => (v === NO_MILESTONE ? t.expenses.noMilestone : t.milestones[v as Milestone].title),
    room: (v) => (v === NO_ROOM ? t.budget.noRoom : (rooms.find((r) => String(r.id) === v)?.name ?? v)),
    payee: (v) => v || t.expenses.noPayee,
  };
  const values: Record<Facet, string[]> = {
    // Months with expenses in this view, plus any already picked.
    month: [...new Set([...byStatus.map((e) => shownMonth(e, currentMonth)), ...sel.month])].sort(),
    milestone: milestoneValues,
    room: roomValues,
    payee: payeeValues,
  };
  // Without rooms (or payees), the filter would only have "No room" ("No payee").
  const menus = FACETS.filter(
    (f) => (f !== "room" || rooms.length > 0 || sel.room.length > 0) && (f !== "payee" || payees.length > 0 || sel.payee.length > 0),
  );
  // Adding from a list of a single room brings that room already chosen.
  const oneRoom = sel.room.length === 1 ? sel.room[0] : null;

  return (
    <div className="grid gap-4">
      {/* One bar: what to show, then the filter chips next to it (they wrap on a phone). */}
      <div className="flex flex-wrap items-center gap-x-4">
        <SegmentedLinks
          label={t.expenses.filterLabel}
          className="w-full sm:w-80"
          options={FILTERS.map((f) => ({ href: href(sel, f), text: t.expenses.filters[f], active: f === filter }))}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {menus.map((f) => {
            const counts = countBy(byStatus, sel, f, currentMonth);
            return (
              <FilterMenu
                key={f}
                name={f}
                label={t.expenses.facets[f]}
                base={selectionQuery(show, { ...sel, [f]: [] })}
                options={values[f].map((v) => ({ value: v, text: text[f](v), count: counts.get(v) ?? 0 }))}
                selected={sel[f]}
              />
            );
          })}
          {filtered && (
            <Link
              href={href(NO_FILTERS)}
              scroll={false}
              className="text-brand flex h-11 items-center rounded-lg px-2 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t.expenses.clearFilters}
            </Link>
          )}
        </div>
      </div>

      {groups.length === 0 ? (
        <Card className="grid justify-items-start gap-3 p-4">
          <p>{filtered ? t.expenses.noMatch : t.expenses.empty[filter]}</p>
          <Button asChild variant="outline" className="max-sm:w-full">
            <Link href={newExpenseHref(oneRoom)}>
              <Plus aria-hidden />
              {t.common.addExpense}
            </Link>
          </Button>
        </Card>
      ) : (
        <>
          <p className="text-ink-muted flex items-baseline justify-between gap-3 px-1 text-sm">
            <span>{t.expenseCount(countExpenses(list))}</span>
            <Amount v={total} className="text-ink font-medium" />
          </p>

          {groups.map((g) => (
            <section key={g.month} aria-labelledby={`month-${g.month}`} className="grid gap-2">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 id={`month-${g.month}`} className="font-semibold">
                  {capitalize(longMonth(t, g.month))}
                </h2>
                <Amount v={g.unpaid + g.paid} className="text-ink-muted text-sm" />
              </div>
              <Card className="overflow-hidden">
                <ul className="divide-y">
                  {g.expenses.map((e) => (
                    <ExpenseRow key={e.id} e={e} dates={dates} />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
