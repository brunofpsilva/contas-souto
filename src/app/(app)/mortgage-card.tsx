import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { BankLogo } from "@/components/bank-logo";
import { KeyFigure } from "@/components/figures";
import { BestBadge } from "@/components/offer-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { MortgageOffer } from "@/db/schema";
import type { Messages } from "@/i18n/config";
import type { EuriborHistory } from "@/lib/euribor";
import { formatEuros, formatNumber, formatPercent } from "@/lib/format";
import { isExpired, offerEuribor, offerOrigin, offerSummary, rateLine, rateSummary, type House } from "@/lib/mortgage";
import { breakEvenText, euriborBreakEven } from "@/lib/euribor-break-even";
import { isComparable, rankOffers } from "@/lib/offer-ranking";
import { cn } from "@/lib/utils";

/** Simulations shown side by side; the rest are on the Crédito page. */
const TOP_OFFERS = 3;

/**
 * The mortgage on Home, full width. With none chosen: what the forecast is missing, then the
 * cheapest valid simulations per month side by side (rows on phones). With one chosen: that one,
 * what the forecast counts from it, and the cheapest of the others next to it.
 */
export function MortgageCard({
  t,
  offers,
  euribor,
  house,
  today,
  notice,
}: {
  t: Messages;
  offers: MortgageOffer[];
  euribor: EuriborHistory;
  house: House;
  today: string;
  notice: "noLoan" | "noDeedDate" | null;
}) {
  const m = t.mortgage;
  if (offers.length === 0) {
    return (
      <Card>
        <Link
          href="/mortgage/new"
          className="focus-visible:ring-ring/50 hover:bg-surface-muted/50 flex min-h-14 items-center justify-between gap-3 rounded-xl px-4 outline-none focus-visible:ring-3"
        >
          <span>{m.noOffers}</span>
          <span className="text-brand flex shrink-0 items-center gap-1 font-medium">
            {m.addOffer}
            <ChevronRight className="size-4" aria-hidden />
          </span>
        </Link>
      </Card>
    );
  }

  const rows = offers.map((o) => ({
    ...o,
    ...offerSummary(o, offerEuribor(o, euribor), house),
  }));
  const ranked = rankOffers(
    rows.filter((o) => isComparable(o, today)),
    (o) => o.average,
    today,
  );
  const breakEven = euriborBreakEven(rows, today);
  const chosen = rows.find((o) => o.status === "chosen") ?? null;
  const toReview = rows.filter((o) => o.status === "review").length;
  const expired = rows.filter((o) => (o.status === "active" || o.status === "chosen") && isExpired(o, today)).length;
  const approx = (calculated: boolean) => (calculated ? m.approx : "");
  const euros = (v: number) => formatEuros(t, v, { whole: true });

  // With one chosen, the cheapest of the others; without, those past the ones shown.
  const other = chosen ? ranked.find((r) => r.offer.id !== chosen.id)?.offer : undefined;
  // What the card shows: the first month of each (the order goes by the first years' average).
  const diff = other?.perMonth != null && chosen?.perMonth != null ? Math.round(other.perMonth) - Math.round(chosen.perMonth) : null;
  const hidden = chosen ? 0 : ranked.length - TOP_OFFERS;
  const notes = [
    other && diff != null && (diff >= 0 ? m.nextOffer(other.bank, euros(diff)) : m.cheaperOffer(other.bank, euros(-diff))),
    hidden > 0 && m.moreOffers(hidden),
    expired > 0 && m.expiredCount(expired),
  ].filter(Boolean);

  return (
    <Card className="overflow-hidden">
      {notice && (
        <div className="bg-warning-muted text-warning flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 text-sm">
          <p className="flex min-w-0 flex-1 basis-64 items-start gap-2 font-medium">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {m[notice]}
          </p>
          {notice === "noLoan" && ranked.length > 0 && (
            <Button asChild className="max-sm:w-full">
              <Link href={ranked.length > 1 ? "/mortgage/compare" : `/mortgage/${ranked[0].offer.id}`}>{m.choose}</Link>
            </Button>
          )}
          {notice === "noDeedDate" && (
            <Link href="/settings#dates" className="min-h-11 content-center font-medium underline underline-offset-4">
              {t.common.set}
            </Link>
          )}
        </div>
      )}

      {chosen ? (
        <Link
          href={`/mortgage/${chosen.id}`}
          className="focus-visible:ring-ring/50 hover:bg-surface-muted/40 grid gap-4 p-4 outline-none focus-visible:ring-3 focus-visible:ring-inset md:grid-cols-[minmax(0,2fr)_minmax(0,5fr)_auto] md:items-center md:gap-8"
        >
          <span className="flex min-w-0 items-center gap-3">
            <BankLogo bank={chosen.bank} size="lg" />
            <span className="grid min-w-0 justify-items-start gap-1">
              <span className="text-lg font-semibold wrap-break-word">{chosen.bank}</span>
              <span className="text-ink-muted text-sm">
                {rateSummary(t, chosen)} · {m.taeg(approx(chosen.resolved.taeg.calculated) + formatPercent(t, chosen.resolved.taeg.value))}
              </span>
              <Badge variant="brand">{m.inForecast}</Badge>
            </span>
          </span>
          <dl className="grid grid-cols-2 gap-3 md:border-l md:pl-8 lg:grid-cols-4">
            <KeyFigure label={m.perMonthLabel}>
              <span className="text-xl font-semibold">
                {approx(chosen.resolved.installment.calculated)}
                <Amount v={chosen.perMonth} whole />
              </span>
            </KeyFigure>
            {chosen.after?.perMonth != null && (
              <KeyFigure label={m.fromYear(chosen.after.year)}>
                {approx(chosen.after.calculated)}
                <Amount v={chosen.after.perMonth} whole />
              </KeyFigure>
            )}
            <KeyFigure label={m.loan}>{m.loanTerm(euros(chosen.amount), m.years(formatNumber(t, chosen.termMonths / 12)))}</KeyFigure>
            <KeyFigure label={m.total}>
              {approx(chosen.resolved.mtic.calculated)}
              <Amount v={chosen.resolved.mtic.value} whole />
            </KeyFigure>
          </dl>
          <ChevronRight className="text-ink-muted size-5 max-md:hidden" aria-hidden />
        </Link>
      ) : (
        ranked.length > 0 && (
          // Phones: one row each. From md up: side by side, each in its own box.
          <ul className="divide-y md:grid md:grid-cols-3 md:gap-4 md:divide-y-0 md:p-4">
            {ranked.slice(0, TOP_OFFERS).map(({ offer: o, best, more }) => {
              const figure = (
                <>
                  <span className="text-xl font-semibold md:text-2xl">
                    {approx(o.resolved.installment.calculated)}
                    <Amount v={o.perMonth} whole />
                  </span>
                  <span className="text-ink-muted max-md:hidden">{m.perMonth}</span>
                </>
              );
              const mark = best ? (
                <BestBadge>{m.best}</BestBadge>
              ) : (
                more != null && (
                  <span className="text-ink-muted text-sm whitespace-nowrap">
                    <span aria-hidden>
                      +{euros(more)}
                      {m.perMonth}
                    </span>
                    <span className="sr-only">{m.moreThanBest(euros(more) + m.perMonth)}</span>
                  </span>
                )
              );
              return (
                <li key={o.id}>
                  <Link
                    href={`/mortgage/${o.id}`}
                    className={cn(
                      "focus-visible:ring-ring/50 hover:bg-surface-muted/40 grid h-full content-start gap-3 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-inset",
                      "md:rounded-xl md:border md:p-4",
                      best && "md:border-brand/40",
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <BankLogo bank={o.bank} size="sm" />
                      <span className="grid min-w-0 flex-1">
                        <span className="font-medium wrap-break-word">{o.bank}</span>
                        <span className="text-ink-muted truncate text-sm max-md:hidden">{offerOrigin(t, o)}</span>
                        <span className="text-ink-muted text-sm md:hidden">
                          {rateSummary(t, o)} · {m.taeg(approx(o.resolved.taeg.calculated) + formatPercent(t, o.resolved.taeg.value))}
                        </span>
                      </span>
                      <span className="grid shrink-0 justify-items-end gap-0.5 md:hidden">
                        {figure}
                        {mark}
                      </span>
                    </span>

                    <span className="flex flex-wrap items-baseline gap-x-1 gap-y-1 max-md:hidden">
                      {figure}
                      <span className="ml-auto self-center">{mark}</span>
                    </span>
                    {best && breakEven && <span className="text-ink-muted text-sm max-md:hidden">{breakEvenText(t, breakEven, rows)}</span>}
                    <span className="text-ink-muted grid text-sm max-md:hidden">
                      <span>{rateLine(t, o)}</span>
                      {o.after?.perMonth != null && (
                        <span>
                          {m.fromYear(o.after.year)} · {approx(o.after.calculated)}
                          <Amount v={o.after.perMonth} whole />
                          {m.perMonth}
                        </span>
                      )}
                    </span>
                    <dl className="grid grid-cols-2 gap-3 border-t pt-3 max-md:hidden">
                      <KeyFigure label={m.form.taeg}>
                        {approx(o.resolved.taeg.calculated)}
                        {formatPercent(t, o.resolved.taeg.value)}
                      </KeyFigure>
                      <KeyFigure label={m.total}>
                        {approx(o.resolved.mtic.calculated)}
                        <Amount v={o.resolved.mtic.value} whole />
                      </KeyFigure>
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      )}

      {(notes.length > 0 || toReview > 0) && (
        <p className="text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-3 text-sm">
          {toReview > 0 && <span className="text-warning font-medium">{m.toReview(toReview)}</span>}
          {notes.map((n) => (
            <span key={String(n)}>{n}</span>
          ))}
        </p>
      )}
    </Card>
  );
}
