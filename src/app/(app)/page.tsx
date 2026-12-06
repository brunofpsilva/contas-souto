import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { BalanceChart } from "@/components/balance-chart";
import { BankLogo } from "@/components/bank-logo";
import { BudgetBar } from "@/components/budget-bar";
import { ForecastStatus } from "@/components/forecast-status";
import { RefreshButton } from "@/components/refresh-button";
import { Section } from "@/components/section";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { computeBudget, totalsByPayee } from "@/lib/budget";
import { cycleOf } from "@/lib/cycle";
import { getAccounts, getMilestoneDates, getSettings, getTrend, listOffers, listPayments, listRooms } from "@/lib/data";
import { getEuriborHistory } from "@/lib/euribor-store";
import { offerEuribor, perMonth, resolveOffer } from "@/lib/mortgage";
import { loanNotice, loanPaymentName, planFor } from "@/lib/mortgage-forecast";
import { inPlay, isComparable, sortOffers } from "@/lib/offer-ranking";
import { computeForecast } from "@/lib/forecast";
import { simulate } from "@/lib/simulate";
import { balancePoints } from "@/lib/forecast-view";
import { capitalize, formatDateTime, shortDate, statusText } from "@/lib/format";
import { afterMilestones, milestoneCards } from "@/lib/home";
import { dayOf } from "@/lib/months";
import { syncStatus } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { MilestoneTable, type MilestoneRow } from "./milestone-table";
import { requireUser } from "@/lib/auth";

const TILE = "focus-visible:ring-ring/50 grid min-h-11 content-center rounded-sm outline-none focus-visible:ring-3";
const LINK = "text-brand focus-visible:ring-ring/50 flex min-h-11 items-center rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3";
/** Rooms shown on Home; the rest are in the Budget tab. */
const TOP_ROOMS = 4;

/**
 * Home answers: how much is committed to the house, how much of it is paid, and is there enough
 * money for the rest? Next to it, the projected balance; under it, what is paid at each milestone
 * the rooms that cost the most, and how much of each payee is paid. The expense lists are in the other tabs.
 */
export default async function HomePage() {
  await requireUser();
  const [t, expenses, accounts, status, dates, trend, rooms, offers, euribor, settings] = await Promise.all([
    getT(),
    listPayments(),
    getAccounts(),
    syncStatus(),
    getMilestoneDates(),
    getTrend(),
    listRooms(),
    listOffers(),
    // Only what is saved: the ECB is asked on the Crédito page, not here.
    getEuriborHistory(),
    getSettings(),
  ]);
  const today = dayOf(new Date());
  // Offers still in play; the cheapest per month among the reviewed ones still valid.
  const liveOffers = offers.filter(inPlay);
  // Read by Claude and still to confirm in the app.
  const toReview = offers.filter((o) => o.status === "review").length;
  const lowest = sortOffers(
    liveOffers
      .filter((o) => isComparable(o, today))
      .map((o) => {
        const { installment } = resolveOffer(o, offerEuribor(o, euribor));
        return { ...o, calculated: installment.calculated, perMonth: perMonth(installment.value, o) };
      }),
    (o) => o.perMonth,
    today,
  )[0];
  // The chosen simulation in the forecast: its payments at the deed ("Do crédito") and its per month after it.
  const cycle = cycleOf(new Date());
  const chosen = offers.find((o) => o.status === "chosen") ?? null;
  const chosenInstallment = chosen && resolveOffer(chosen, offerEuribor(chosen, euribor)).installment;
  const plan = chosen && planFor(chosen, euribor, settings, cycle);
  const notice = loanNotice(chosen != null, dates.deedDate, cycle);
  const payments = [
    ...expenses.map((e) => ({ ...e, href: `/expenses/${e.expenseId}`, loan: false })),
    ...(plan?.atDeed ?? []).map((p) => ({
      ...p,
      description: loanPaymentName(t, p.key),
      installment: 1,
      installments: 1,
      href: `/mortgage/${chosen!.id}#forecast`,
      loan: true,
    })),
  ];
  const f = computeForecast({
    expenses: payments,
    available: accounts.available,
    reserve: accounts.reserve,
    ...dates,
    flows: trend.flows,
    loan: plan?.monthly,
  });
  const sim = simulate(f, trend);
  const s = f.summary;
  const headline = statusText(t, s, f, sim);
  const committed = s.paid + s.unpaid;
  // Right after the last milestone, the point the status talks about; without milestones, the end of the forecast.
  const finalBalance = f.end?.after?.base ?? s.finalBalance ?? 0;
  const cards = milestoneCards(f, payments, today);
  const after = afterMilestones(f, payments);
  const noDates = !dates.deedDate && !dates.constructionEndDate;
  // One row per milestone, plus the expenses after the last one: together, all that is unpaid.
  // Only what the list under each row shows goes to the browser.
  const items = (list: typeof payments) =>
    list.map(({ id, href, description, amount, installment, installments, loan }) => ({ id, href, description, amount, installment, installments, loan }));
  const steps: MilestoneRow[] = [
    ...cards.map((c) => ({
      key: c.kind,
      title: t.milestones[c.kind].title,
      when: shortDate(t, c.date),
      toPay: c.toPay,
      count: c.toPayCount,
      balance: c.balanceAfter,
      worst: sim?.milestones.find((x) => x.kind === c.kind)?.p10 ?? null,
      tone: c.tone,
      items: items(c.items),
    })),
    ...(after
      ? [
          {
            key: "after",
            title: capitalize(t.milestones[after.since].after),
            when: t.home.until(`${t.months.short[Number(after.month.slice(5)) - 1]} ${after.month.slice(0, 4)}`),
            toPay: after.toPay,
            count: after.toPayCount,
            balance: after.balance,
            worst: null,
            tone: after.tone,
            items: items(after.items),
          },
        ]
      : []),
  ];
  const budget = computeBudget(rooms, expenses);
  const topRooms = [...budget.rooms].sort((a, b) => b.total - a.total).slice(0, TOP_ROOMS);
  const payees = totalsByPayee(expenses);
  const sumOf = (f: (p: (typeof payees)[number]) => number) => Math.round(payees.reduce((s, p) => s + f(p), 0) * 100) / 100;
  const payeesTotal = { paid: sumOf((p) => p.paid), unpaid: sumOf((p) => p.unpaid), total: sumOf((p) => p.total), count: sumOf((p) => p.expenseCount) };

  return (
    // Phones: one column in code order (summary, milestones, chart, payees, rooms).
    // From md up, two rows on the same 5/7 columns (summary and chart, then milestones and rooms), then payees full width.
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      {/* Summary and chart stretch to the same height, so both cards line up top and bottom. */}
      <Section id="summary" title={t.home.summary} className="md:col-span-5 md:grid-rows-[auto_1fr] md:self-stretch">
        <Card className="grid content-start gap-1 p-4">
          <ForecastStatus tone={headline.tone}>{headline.text}</ForecastStatus>

          {/* The big number: everything recorded, paid or not. */}
          <h3 className="text-ink-muted mt-2 text-sm">{t.home.committed}</h3>
          <p className="text-figure font-semibold">
            <Amount v={committed} whole />
          </p>
          <BudgetBar paid={s.paid} unpaid={s.unpaid} className="mt-2" />

          <div className="mt-1 grid grid-cols-2 gap-3">
            <Link href="/expenses?show=paid" className={TILE}>
              <span className="text-ink-muted flex items-center gap-1.5 text-sm">
                <span className="bg-chart-paid size-2.5 shrink-0 rounded-sm" aria-hidden />
                {t.common.paid}
              </span>
              <Amount v={s.paid} whole className="font-medium" />
            </Link>
            <Link href="/expenses?show=unpaid" className={cn(TILE, "justify-items-end")}>
              <span className="text-ink-muted flex items-center gap-1.5 text-sm">
                <span className="bg-chart-unpaid size-2.5 shrink-0 rounded-sm" aria-hidden />
                {t.common.toPay}
              </span>
              <Amount v={s.unpaid} whole className="font-medium" />
            </Link>
          </div>

          {s.available != null ? (
            <div className="mt-2 grid grid-cols-2 gap-3 border-t pt-2">
              <Link href="/settings#accounts" className={TILE}>
                <span className="text-ink-muted text-sm">{t.common.balanceToday}</span>
                <Amount v={s.available} whole private className="font-medium" />
              </Link>
              {/* The balance after the last milestone (salaries and spending included): the milestone the status above talks about. */}
              <div className="grid min-h-11 content-center justify-items-end text-right">
                <span className="text-ink-muted text-sm">{f.end ? t.milestones[f.end.kind].balance : t.home.balanceAtEnd}</span>
                <Amount
                  v={finalBalance}
                  whole
                  private
                  className={cn("font-medium", finalBalance < 0 ? "text-negative" : f.reserve > 0 && finalBalance < f.reserve && "text-warning")}
                />
              </div>
            </div>
          ) : (
            <div className="mt-2 grid gap-3 border-t pt-3">
              <p className="text-ink-muted text-sm">{t.common.needsBalances}</p>
              <RefreshButton variant="default" />
            </div>
          )}

          {status.lastError ? (
            <p className="text-warning mt-2 flex items-center gap-1.5 text-xs font-medium">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              <span>
                {t.common.lastUpdateFailed}{" "}
                <Link href="/settings#accounts" className="underline underline-offset-4">
                  {t.common.view}
                </Link>
              </span>
            </p>
          ) : (
            status.lastOk && (
              <p className="text-ink-muted mt-2 text-xs">{t.common.updated(formatDateTime(t, status.lastOk.finishedAt ?? status.lastOk.startedAt))}</p>
            )
          )}
        </Card>
      </Section>

      {/* Milestones and the mortgage share the left column (the mortgage pays at the deed). */}
      <div className="grid content-start gap-6 md:col-span-5 md:row-start-2">
      <Section id="milestones" title={t.home.milestones}>
        {steps.length > 0 ? (
          <MilestoneTable rows={steps} reserve={f.reserve} />
        ) : (
          <Card>
            <Link
              href="/settings#dates"
              className="focus-visible:ring-ring/50 flex min-h-12 items-center justify-between gap-3 rounded-xl px-4 outline-none focus-visible:ring-3"
            >
              <span>{noDates ? t.home.noDates : t.home.datesPassed}</span>
              <span className="text-brand flex items-center gap-1 font-medium">
                {noDates ? t.common.set : t.common.edit}
                <ChevronRight className="size-4" aria-hidden />
              </span>
            </Link>
          </Card>
        )}
      </Section>

      <Section id="mortgage" title={t.home.mortgage}>
        <Card>
          <Link
            href={liveOffers.length ? "/mortgage" : "/mortgage/new"}
            className="focus-visible:ring-ring/50 hover:bg-surface-muted/50 flex min-h-14 items-center justify-between gap-3 rounded-xl px-4 py-2 outline-none focus-visible:ring-3"
          >
            <span className="flex min-w-0 items-center gap-3">
              {chosen && <BankLogo bank={chosen.bank} />}
              <span className="grid min-w-0 gap-0.5">
                {/* Once one is chosen, it is the one that matters: the bank and what the forecast counts per month. */}
                <span className={chosen || lowest || toReview ? "font-medium" : undefined}>
                  {chosen ? chosen.bank : liveOffers.length ? t.mortgage.offerCount(liveOffers.length) : t.mortgage.noOffers}
                </span>
                {chosen && chosenInstallment && (
                  <span className="text-ink-muted text-sm">
                    {t.mortgage.inForecast} · {chosenInstallment.calculated && t.mortgage.approx}
                    <Amount v={perMonth(chosenInstallment.value, chosen)} whole />
                    {t.mortgage.perMonth}
                  </span>
                )}
                {!chosen && lowest && (
                  <span className="text-ink-muted text-sm">
                    {t.mortgage.lowest(lowest.bank)} {lowest.calculated && t.mortgage.approx}
                    <Amount v={lowest.perMonth} whole />
                    {t.mortgage.perMonth}
                  </span>
                )}
                {toReview > 0 && <span className="text-warning text-sm font-medium">{t.mortgage.toReview(toReview)}</span>}
                {notice && <span className="text-ink-muted text-sm">{t.mortgage[notice]}</span>}
              </span>
            </span>
            <span className="text-brand flex shrink-0 items-center gap-1 font-medium">
              {liveOffers.length ? t.common.view : t.mortgage.addOffer}
              <ChevronRight className="size-4" aria-hidden />
            </span>
          </Link>
        </Card>
      </Section>
      </div>

      {s.available != null && f.months.length > 0 && (
        <Section
          id="projected-balance"
          title={t.common.projectedBalance}
          className="md:col-span-7 md:col-start-6 md:row-start-1 md:grid-rows-[auto_1fr] md:self-stretch"
          action={
            <Link href="/forecast" className={LINK}>
              {t.home.seeForecast}
            </Link>
          }
        >
          <Card className="py-3 pr-2 pl-1">
            <BalanceChart
              points={balancePoints(f, s.available, sim)}
              reserve={f.reserve}
              milestones={f.milestones.map((x) => ({ key: x.month, title: t.milestones[x.kind].title }))}
              className="md:h-full md:min-h-52"
            />
          </Card>
        </Section>
      )}

      {/* Full width under everything on md up (above the rooms on phones): a table, so the amounts line up. */}
      {payees.length > 0 && (
        <Section
          id="payees"
          title={t.home.payees}
          className="md:col-span-12 md:row-start-3"
        >
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="text-ink-muted">
                <tr className="border-b">
                  <th scope="col" className="py-2 pl-4 text-left font-normal">
                    {t.expenses.facets.payee}
                  </th>
                  {/* On phones, only the amounts: the % would squeeze the names. */}
                  <th scope="col" className="hidden py-2 pl-3 text-left font-normal whitespace-nowrap sm:table-cell">
                    {t.home.paidPercent}
                  </th>
                  <th scope="col" className="py-2 pl-3 text-right font-normal whitespace-nowrap">
                    {t.common.paid}
                  </th>
                  <th scope="col" className="py-2 pl-3 text-right font-normal whitespace-nowrap">
                    {t.common.toPay}
                  </th>
                  <th scope="col" className="py-2 pr-4 pl-3 text-right font-normal whitespace-nowrap">
                    {t.expenseForm.total}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {payees.map((p) => (
                  <tr key={p.name}>
                    <th scope="row" className="pl-4 text-left font-normal">
                      <Link
                        href={`/expenses?${new URLSearchParams({ show: "all", payee: p.name })}`}
                        className="focus-visible:ring-ring/50 grid min-h-12 content-center gap-1 rounded-sm outline-none focus-visible:ring-3 max-sm:py-2"
                      >
                        <span className="flex items-center gap-2 text-base font-medium wrap-break-word hover:underline">
                          <span className="min-w-0">{p.name}</span>
                          {/* How many expenses, as a count after the name (before it, it read as a rank). */}
                          <span className="bg-surface-muted text-ink-muted shrink-0 rounded-full px-2 text-xs font-medium tabular-nums" aria-hidden>
                            {p.expenseCount}
                          </span>
                          <span className="sr-only">{t.expenseCount(p.expenseCount)}</span>
                        </span>
                        <PaidMeter paid={p.paid} total={p.total} className="sm:hidden" />
                      </Link>
                    </th>
                    <td className="hidden pl-3 sm:table-cell">
                      <PaidMeter paid={p.paid} total={p.total} />
                    </td>
                    <td className="pl-3 text-right whitespace-nowrap">
                      <Amount v={p.paid} whole className={cn("text-base", p.paid === 0 && "text-ink-muted")} />
                    </td>
                    <td className="pl-3 text-right whitespace-nowrap">
                      <Amount v={p.unpaid} whole className={cn("text-base", p.unpaid === 0 && "text-ink-muted")} />
                    </td>
                    <td className="pr-4 pl-3 text-right whitespace-nowrap">
                      <Amount v={p.total} whole className="text-base font-semibold" />
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* The sum of the rows (expenses with no payee stay out, as in the rows). */}
              <tfoot className="bg-surface-muted/50 border-t">
                <tr>
                  <th scope="row" className="pl-4 text-left font-semibold">
                    <span className="grid min-h-12 content-center gap-1 max-sm:py-2">
                      <span className="flex items-center gap-2 text-base">
                        {t.expenseForm.total}
                        <span className="bg-surface-muted text-ink-muted rounded-full px-2 text-xs font-medium tabular-nums" aria-hidden>
                          {payeesTotal.count}
                        </span>
                        <span className="sr-only">{t.expenseCount(payeesTotal.count)}</span>
                      </span>
                      <PaidMeter paid={payeesTotal.paid} total={payeesTotal.total} className="font-normal sm:hidden" />
                    </span>
                  </th>
                  <td className="hidden pl-3 sm:table-cell">
                    <PaidMeter paid={payeesTotal.paid} total={payeesTotal.total} />
                  </td>
                  <td className="pl-3 text-right whitespace-nowrap">
                    <Amount v={payeesTotal.paid} whole className="text-base font-semibold" />
                  </td>
                  <td className="pl-3 text-right whitespace-nowrap">
                    <Amount v={payeesTotal.unpaid} whole className="text-base font-semibold" />
                  </td>
                  <td className="pr-4 pl-3 text-right whitespace-nowrap">
                    <Amount v={payeesTotal.total} whole className="text-base font-semibold" />
                  </td>
                </tr>
              </tfoot>
            </table>
          </Card>
        </Section>
      )}

      {topRooms.length > 0 && (
        <Section
          id="rooms"
          title={t.budget.rooms}
          className="md:col-span-7 md:col-start-6 md:row-start-2"
          action={
            <Link href="/budget" className={LINK}>
              {t.home.seeBudget}
            </Link>
          }
        >
          {/* A meter list: name and amount on one line, the bar under them, bars aligned. */}
          <Card className="overflow-hidden">
            <ul className="divide-y">
              {topRooms.map((r) => {
                const over = r.remaining != null && r.remaining < 0;
                return (
                  <li key={r.id}>
                    <Link
                      href={`/expenses?show=all&room=${r.id}`}
                      className="focus-visible:ring-ring/50 hover:bg-surface-muted/50 grid gap-2 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-inset"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-medium wrap-break-word">{r.name}</span>
                        <span className="text-ink-muted text-sm whitespace-nowrap">
                          <Amount v={r.total} whole className={cn("text-ink font-medium", over && "text-warning")} />{" "}
                          {r.budget != null ? (
                            <>
                              {t.budget.of} <Amount v={r.budget} whole />
                            </>
                          ) : (
                            t.budget.noLimit
                          )}
                        </span>
                      </span>
                      <BudgetBar paid={r.paid} unpaid={r.unpaid} limit={r.budget} scale={r.budget == null ? topRooms[0].total : undefined} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
          {budget.overall.overCount > 0 && (
            <p className="text-warning flex items-center gap-1.5 px-1 text-sm font-medium">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              {t.budget.roomsOver(budget.overall.overCount)}
            </p>
          )}
        </Section>
      )}
    </div>
  );
}

/** How much of a total is paid: a short bar on a neutral track (only the paid part filled) and the %. */
function PaidMeter({ paid, total, className }: { paid: number; total: number; className?: string }) {
  return (
    <span className={cn("text-ink-muted flex items-center gap-2 text-sm", className)}>
      <BudgetBar paid={paid} unpaid={0} limit={total} className="w-24 lg:w-40" />
      <span className="w-10 text-right tabular-nums">{total > 0 ? Math.round((paid / total) * 100) : 0}%</span>
    </span>
  );
}
