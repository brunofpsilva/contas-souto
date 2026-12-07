import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { BankLogo } from "@/components/bank-logo";
import { BestBadge, BestMark, WarningText } from "@/components/offer-marks";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getSettings, listOffers } from "@/lib/data";
import { ensureEuribor } from "@/lib/euribor-store";
import { fieldNumber, formatEuros, formatPercent, shortDate } from "@/lib/format";
import { breakEvenText, euriborBreakEven } from "@/lib/euribor-break-even";
import { FIRST_YEARS, offerEuribor, offerOrigin, offerSummary, rateLine, type Figure } from "@/lib/mortgage";
import { dayOf } from "@/lib/months";
import {
  groupByBank,
  inPlay,
  isComparable,
  markBest,
  offerWarnings,
  pickPair,
  rankOffers,
  warningText,
  type OfferWarning,
} from "@/lib/offer-ranking";
import { cn } from "@/lib/utils";
import { ComparePair, type CompareRow, type PairOffer } from "./compare-pair";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.compareOffers };
}

/**
 * The simulations still in play side by side (docs/credito-habitacao.md, section 4.1). From md up,
 * a table: one column per simulation, a bank's side by side under its name, in the list's order
 * (from the lowest per month), one row per attribute, the best of each row marked (among the valid
 * confirmed ones). On phones, two of them side by side, chosen at the top (`?a=&b=`; at first, the
 * two with the lowest per month). Warnings sit in the cell they are about.
 */
export default async function ComparePage({ searchParams }: PageProps<"/mortgage/compare">) {
  await requireUser();
  const [t, settings, offers, params] = await Promise.all([getT(), getSettings(), listOffers(), searchParams]);
  const m = t.mortgage;
  const f = m.form;
  const today = dayOf(new Date());
  const live = offers.filter(inPlay);
  const history = await ensureEuribor(live.filter((o) => o.referenceEuribor == null).map((o) => o.receivedOn ?? dayOf(o.createdAt)));
  const rows = live.map((o) => ({ ...o, ...offerSummary(o, offerEuribor(o, history), settings) }));
  // The list's order, by bank: a bank's simulations next to each other.
  const byPerMonth = rankOffers(rows, (o) => o.average, today);
  const breakEven = euriborBreakEven(rows, today);
  const banks = groupByBank(byPerMonth, (r) => r.offer.bank);
  const ranked = banks.flatMap((g) => g.offers);
  const cols = ranked.map((r) => r.offer);
  // The first column of each bank after the first: a line before it.
  const starts = new Set(banks.slice(1).map((g) => g.offers[0].offer.id));
  const startLine = (id: number) => starts.has(id) && "border-l";
  const eligible = cols.map((o) => isComparable(o, today));
  const warnings = offerWarnings(rows, today);

  if (cols.length < 2) {
    return (
      <Card className="grid justify-items-start gap-3 p-4">
        <p>{m.compareFewer}</p>
        <Link href="/mortgage" className="text-brand font-medium underline-offset-4 hover:underline">
          {t.nav.mortgage}
        </Link>
      </Card>
    );
  }

  const approx = (calculated: boolean) => (calculated ? m.approx : "");
  const euros = (v: number | null, calculated = false) => (
    <>
      {approx(calculated)}
      <Amount v={v} whole />
    </>
  );
  const percent = (fig: Figure) => (
    <>
      {approx(fig.calculated && fig.value != null)}
      {formatPercent(t, fig.value)}
    </>
  );
  /**
   * A cell with its warning: on the amount and the term, the value and why (the row already says
   * what it is); on the validity, the warning as the list writes it. Without one, the plain cell.
   */
  const warned = (o: (typeof cols)[number], kinds: OfferWarning["kind"][], plain: React.ReactNode) => {
    const w = warnings.get(o.id);
    if (!w || !kinds.includes(w.kind)) return plain;
    if (w.kind === "amount" || w.kind === "term") {
      return (
        <span className="grid gap-0.5">
          <WarningText className="text-base">{plain}</WarningText>
          <span className="text-warning text-sm">{m.unlikeOthers}</span>
        </span>
      );
    }
    return <WarningText className="max-w-52 text-base whitespace-normal">{warningText(t, w)}</WarningText>;
  };
  const any = (test: (o: (typeof cols)[number]) => boolean) => cols.some(test);

  const groups: CompareRow[][] = [
    [
      { label: f.rateType, cells: cols.map((o) => rateLine(t, o)) },
      { label: f.amount, cells: cols.map((o) => warned(o, ["amount"], <Amount v={o.amount} whole />)) },
      { label: f.term, cells: cols.map((o) => warned(o, ["term"], f.inYears(o.termMonths))) },
      { label: f.tan, values: cols.map((o) => o.resolved.tan.value), decimals: 3, cells: cols.map((o) => percent(o.resolved.tan)) },
      ...(any((o) => o.rateType !== "fixed")
        ? [{ label: f.spread, values: cols.map((o) => o.resolved.spread.value), decimals: 3, cells: cols.map((o) => percent(o.resolved.spread)) }]
        : []),
    ],
    [
      {
        label: f.installment,
        values: cols.map((o) => o.resolved.installment.value),
        cells: cols.map((o) => euros(o.resolved.installment.value, o.resolved.installment.calculated)),
      },
      { label: f.insuranceMonthly, values: cols.map((o) => o.insuranceMonthly), cells: cols.map((o) => euros(o.insuranceMonthly)) },
      { label: f.otherMonthly, values: cols.map((o) => o.otherMonthly), cells: cols.map((o) => euros(o.otherMonthly)) },
      {
        label: m.firstMonth,
        values: cols.map((o) => o.perMonth),
        cells: cols.map((o) => euros(o.perMonth, o.resolved.installment.calculated)),
      },
      // What the order and the best go by: the first month alone would favour a short campaign.
      {
        label: m.firstYearsAverage(FIRST_YEARS),
        values: cols.map((o) => o.average),
        cells: cols.map((o) => euros(o.average, o.resolved.installment.calculated)),
        strong: true,
        ranks: true,
      },
      ...(any((o) => o.clawback != null)
        ? [
            {
              label: m.form.clawbackText,
              cells: cols.map((o) =>
                o.clawback ? (
                  <WarningText key={o.id} className="max-w-52 text-base whitespace-normal">
                    {m.clawback(o.clawback.untilMonth)}
                  </WarningText>
                ) : (
                  "—"
                ),
              ),
            },
          ]
        : []),
      ...(any((o) => o.after != null)
        ? [
            {
              label: m.afterFixed,
              cells: cols.map((o) =>
                o.after ? (
                  <span key={o.id} className="grid">
                    <span>{euros(o.after.perMonth, o.after.calculated)}</span>
                    <span className="text-ink-muted text-sm">{m.fromYear(o.after.year)}</span>
                  </span>
                ) : (
                  "—"
                ),
              ),
            },
          ]
        : []),
    ],
    [
      // The bank's own costs (the TAEG counts them); the house's price and taxes are the same for all.
      { label: m.offerCosts, values: cols.map((o) => o.resolved.upfrontTotal), cells: cols.map((o) => euros(o.resolved.upfrontTotal)) },
      { label: f.taeg, values: cols.map((o) => o.resolved.taeg.value), decimals: 3, cells: cols.map((o) => percent(o.resolved.taeg)) },
      {
        label: m.totalToPay,
        values: cols.map((o) => o.resolved.mtic.value),
        cells: cols.map((o) => euros(o.resolved.mtic.value, o.resolved.mtic.calculated)),
        strong: true,
      },
      // Paying early: the commission of each stretch of the rate (the law's most when the bank didn't say).
      ...(any((o) => o.rateType !== "variable")
        ? [
            {
              label: f.earlyRepaymentFixed,
              values: cols.map((o) => o.resolved.earlyRepaymentFixed.value),
              decimals: 3,
              cells: cols.map((o) => (o.rateType === "variable" ? "—" : percent(o.resolved.earlyRepaymentFixed))),
            },
          ]
        : []),
      ...(any((o) => o.rateType !== "fixed")
        ? [
            {
              label: f.earlyRepaymentVariable,
              values: cols.map((o) => o.resolved.earlyRepaymentVariable.value),
              decimals: 3,
              cells: cols.map((o) => (o.rateType === "fixed" ? "—" : percent(o.resolved.earlyRepaymentVariable))),
            },
          ]
        : []),
    ],
    [
      {
        label: f.validUntil,
        cells: cols.map((o) =>
          warned(o, ["expired", "expiresSoon"], o.validUntil ? shortDate(t, o.validUntil) : "—"),
        ),
      },
      ...(any((o) => o.conditions.length > 0)
        ? [
            {
              label: f.conditions,
              wrap: true,
              cells: cols.map((o) =>
                o.conditions.length ? (
                  <ul key={o.id} className="grid gap-1">
                    {o.conditions.map((c, i) => (
                      <li key={i} className="grid">
                        <span>{c.kind === "other" ? c.detail : m.conditionKinds[c.kind]}</span>
                        <span className="text-ink-muted text-sm">
                          {c.required ? f.requiredOptions.loan : c.rateIncrease != null ? m.points(fieldNumber(t, c.rateIncrease, 3)) : f.requiredOptions.rate}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  "—"
                ),
              ),
            },
          ]
        : []),
      ...(any((o) => o.perks.length > 0)
        ? [
            {
              label: m.perks,
              wrap: true,
              cells: cols.map((o) =>
                o.perks.length ? (
                  <ul key={o.id} className="grid gap-1">
                    {o.perks.map((p, i) => (
                      <li key={i} className="grid">
                        <span>{p.text}</span>
                        {p.atDeed != null && <span className="text-ink-muted text-sm">{m.atDeedValue(formatEuros(t, p.atDeed, { whole: true }))}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  "—"
                ),
              ),
            },
          ]
        : []),
    ],
  ];

  const badges = (o: (typeof cols)[number], best: boolean) =>
    (best || o.status === "review" || o.status === "chosen") && (
      <span className="grid gap-1">
        <span className="flex flex-wrap gap-1">
          {best && <BestBadge>{m.best}</BestBadge>}
          {(o.status === "review" || o.status === "chosen") && <Badge variant={o.status === "review" ? "warning" : "neutral"}>{m.statuses[o.status]}</Badge>}
        </span>
        {best && breakEven && <span className="text-ink-muted text-sm">{breakEvenText(t, breakEven, rows)}</span>}
      </span>
    );

  // Phones: each simulation as a choice. A bank with several is told apart by the origin and the date.
  const several = new Set(banks.filter((g) => g.offers.length > 1).flatMap((g) => g.offers.map((r) => r.offer.id)));
  const choices: PairOffer[] = ranked.map(({ offer: o, best }, i) => {
    const origin = offerOrigin(t, o);
    const short = several.has(o.id) ? `${o.bank} · ${origin}` : o.bank;
    const date = shortDate(t, o.receivedOn ?? dayOf(o.createdAt));
    return {
      id: o.id,
      name: `${o.bank} · ${origin}${o.status === "review" ? ` (${m.statuses.review})` : ""}`,
      short,
      eligible: eligible[i],
      face: (
        <span className="flex min-w-0 items-center gap-2">
          <BankLogo bank={o.bank} size="sm" />
          <span className="grid min-w-0 text-left leading-tight">
            <span className="truncate text-sm font-semibold">{o.bank}</span>
            <span className="text-ink-muted truncate text-xs">{[o.origin, date].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      ),
      badges: badges(o, best),
    };
  });
  const pair = pickPair(
    cols.map((o) => o.id),
    byPerMonth.filter((r) => isComparable(r.offer, today)).map((r) => r.offer.id),
    params.a,
    params.b,
  );

  return (
    <div className="grid gap-4">
      <div className="md:hidden">
        <ComparePair offers={choices} groups={groups} initial={pair} />
      </div>
      {/* Wider than the screen with many banks: it scrolls sideways, the labels stay. Relative, so
          the texts for screen readers (absolute) scroll inside it instead of widening the page. */}
      <Card className="relative overflow-x-auto max-md:hidden">
        <table className="w-full border-separate border-spacing-0 tabular-nums">
          <caption className="sr-only">{m.compareCaption}</caption>
          {/* The labels, then one group of columns per bank, so its name heads its simulations. */}
          <colgroup />
          {banks.map((g) => (
            <colgroup key={g.bank} span={g.offers.length} />
          ))}
          <thead>
            <tr>
              <td rowSpan={2} className="bg-card sticky left-0 z-10" />
              {banks.map((g, n) => (
                <th key={g.bank} scope="colgroup" colSpan={g.offers.length} className={cn("border-line px-3 pt-3 text-left font-normal", n > 0 && "border-l")}>
                  <span className="flex items-center gap-2">
                    <BankLogo bank={g.bank} size="sm" />
                    <span className="min-w-0 text-lg font-semibold wrap-break-word">{g.bank}</span>
                  </span>
                </th>
              ))}
            </tr>
            <tr>
              {ranked.map(({ offer: o, best }) => (
                <th key={o.id} scope="col" className={cn("border-line min-w-44 px-3 pt-2 pb-3 text-left align-bottom font-normal", startLine(o.id))}>
                  <span className="grid justify-items-start gap-1">
                    {badges(o, best)}
                    {/* Where it came from and when: what tells a bank's simulations apart. */}
                    <Link
                      href={`/mortgage/${o.id}`}
                      className="focus-visible:ring-ring/50 min-w-0 rounded-sm text-sm font-medium wrap-break-word underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                    >
                      <span className="sr-only">{o.bank}: </span>
                      {offerOrigin(t, o)}
                    </Link>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group, g) => (
            <tbody key={g}>
              {group.map((row, r) => {
                const best = row.values ? markBest(row.values, eligible, row.decimals ?? 0) : null;
                const sorted = row.ranks === true;
                // A line between groups; the row the list is ranked by, on a tinted band.
                const cell = cn("border-line p-3 align-top", r === 0 && "border-t", sorted ? "bg-surface-muted" : "bg-card");
                return (
                  <tr key={row.label}>
                    <th scope="row" className={cn(cell, "sticky left-0 z-10 min-w-40 text-left font-normal")}>
                      <span className={sorted || row.strong ? "font-medium" : "text-ink-muted"}>{row.label}</span>
                    </th>
                    {row.cells.map((c, i) => (
                      <td key={cols[i].id} className={cn(cell, startLine(cols[i].id), row.wrap ? "max-w-64 wrap-break-word" : "whitespace-nowrap", row.strong && "font-semibold")}>
                        {best?.[i] ? (
                          <span className="text-brand inline-flex items-center gap-1.5">
                            <BestMark />
                            <span>{c}</span>
                            <span className="sr-only">({m.bestOfRow})</span>
                          </span>
                        ) : (
                          c
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </Card>
    </div>
  );
}
