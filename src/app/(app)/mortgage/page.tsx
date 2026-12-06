import { ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { HelpPopover } from "@/components/help-popover";
import { BankLogo } from "@/components/bank-logo";
import { BestBadge, WarningText } from "@/components/offer-marks";
import { Section } from "@/components/section";
import { SegmentedLinks } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { RATE_INDEXES } from "@/lib/domain";
import { getSettings, listOffers } from "@/lib/data";
import { latestEuribor } from "@/lib/euribor";
import { ensureEuribor } from "@/lib/euribor-store";
import { formatEuros, formatPercent, monthYear, shortDate } from "@/lib/format";
import { purchaseTaxes } from "@/lib/house-taxes";
import { dayOf } from "@/lib/months";
import { isExpired, offerEuribor, offerOrigin, offerSummary, rateLine, youngShareKey } from "@/lib/mortgage";
import {
  CRITERIA,
  criterionOf,
  criterionValue,
  groupByBank,
  inPlay,
  offerWarnings,
  rankOffers,
  warningText,
  type Criterion,
} from "@/lib/offer-ranking";
import { cn } from "@/lib/utils";
import { KeyFigure, Line } from "@/components/figures";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.mortgage };
}

/** A simulation in its bank's card: the card clips its hover to the rounded corners. */
const ROW_LINK =
  "focus-visible:ring-ring/50 hover:bg-surface-muted/40 grid gap-3 p-4 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset";

/** The list by a criterion (?sort=deed); per month needs nothing in the address. */
const listHref = (path: string, c: Criterion) => (c === "monthly" ? path : `${path}?sort=${c}`);

/**
 * The house purchase in a few lines (edited on its own page) and the offers received, by bank: one
 * card per bank, the banks with one to review first, then from the one with the best by the chosen
 * criterion (per month, at the deed, in total); in each, its simulations in that order, each with
 * where it came from, how far it is from the best and at most one warning. Under them, the ECB's
 * latest Euribor. From md up, "Comparar" opens them side by side (docs/credito-habitacao.md, section 4.1).
 */
export default async function MortgagePage({ searchParams }: PageProps<"/mortgage">) {
  await requireUser();
  const criterion = criterionOf((await searchParams).sort);
  const [t, settings, offers] = await Promise.all([getT(), getSettings(), listOffers()]);
  const m = t.mortgage;
  const today = dayOf(new Date());
  // Simulations saved without the ECB's Euribor (before the app kept it, or with the ECB down) take it from here.
  const history = await ensureEuribor(offers.filter((o) => o.referenceEuribor == null).map((o) => o.receivedOn ?? dayOf(o.createdAt)));
  const latest = latestEuribor(history);
  const rows = offers.map((o) => ({ ...o, ...offerSummary(o, offerEuribor(o, history), settings) }));
  const list = rankOffers(rows, (o) => criterionValue(criterion, o), today);
  const banks = groupByBank(list, (r) => r.offer.bank);
  const warnings = offerWarnings(rows, today);
  // Sorting needs two offers that enter it; comparing, two still in play.
  const sortable = rows.filter((o) => o.status !== "review").length > 1;
  const comparable = rows.filter(inPlay).length > 1;

  const price = settings.housePrice;
  const taxes = price != null && price > 0 ? purchaseTaxes(price, settings.youngBuyerShare) : null;
  const taxesTotal = taxes && taxes.imt + taxes.stampDuty;
  const stillToPay = price != null && taxesTotal != null ? price - (settings.depositPaid ?? 0) + taxesTotal : null;
  const approx = (calculated: boolean) => (calculated ? m.approx : "");

  return (
    // Phones: one column. From md up, the purchase on the left and the offers on the right.
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      <Section
        id="house"
        title={m.housePurchase}
        className="md:col-span-5"
        action={
          stillToPay != null && (
            <Button asChild variant="outline">
              <Link href="/mortgage/house">{t.common.edit}</Link>
            </Button>
          )
        }
      >
        <Card className="p-4">
          {stillToPay == null ? (
            <Link
              href="/mortgage/house"
              className="focus-visible:ring-ring/50 -m-4 flex min-h-14 items-center justify-between gap-3 rounded-xl px-4 outline-none focus-visible:ring-3"
            >
              <span>{m.noHousePrice}</span>
              <span className="text-brand flex items-center gap-1 font-medium">
                {t.common.set}
                <ChevronRight className="size-4" aria-hidden />
              </span>
            </Link>
          ) : (
            <dl className="grid gap-2">
              <Line label={m.housePrice}>
                <Amount v={price} whole />
              </Line>
              <Line label={m.depositPaid}>
                <Amount v={-(settings.depositPaid ?? 0)} whole />
              </Line>
              <Line label={m.purchaseTaxes} sub={m.youngBuyerSummary[youngShareKey(settings.youngBuyerShare)]}>
                <Amount v={taxesTotal} whole sign />
              </Line>
              {/* What has to be found for the deed: the loan and the money of one's own. */}
              <div className="mt-1 flex items-center justify-between gap-3 border-t pt-3">
                <dt className="flex items-center font-medium">
                  {m.stillToPay}
                  <HelpPopover label={m.stillToPayHelpLabel} className="-my-2">
                    {m.stillToPayHelp}
                  </HelpPopover>
                </dt>
                <dd className="text-2xl font-semibold">
                  <Amount v={stillToPay} whole />
                </dd>
              </div>
            </dl>
          )}
        </Card>
      </Section>

      <Section
        id="offers"
        title={m.offers}
        className="md:col-span-7"
        action={
          // A table needs room: on phones, the list already compares.
          comparable && (
            <Button asChild variant="outline" className="max-md:hidden">
              <Link href={listHref("/mortgage/compare", criterion)}>{m.compare}</Link>
            </Button>
          )
        }
      >
        {sortable && (
          <SegmentedLinks
            label={m.sortLabel}
            scroll={false}
            className="sm:w-96"
            options={CRITERIA.map((c) => ({ href: listHref("/mortgage", c), text: m.criteria[c], active: c === criterion }))}
          />
        )}
        {banks.length > 0 ? (
          <ul className="grid gap-3">
            {banks.map((g) => (
              <li key={g.bank}>
                <Card className="overflow-hidden">
                  {/* The bank once; under it, each of its simulations is a link of its own. */}
                  <h3 className="flex items-center gap-3 px-4 pt-4">
                    <BankLogo bank={g.bank} />
                    <span className="min-w-0 text-lg font-semibold wrap-break-word">{g.bank}</span>
                    {g.offers.length > 1 && <span className="text-ink-muted ml-auto shrink-0 text-sm">{m.simulationCount(g.offers.length)}</span>}
                  </h3>
                  <ul>
                    {g.offers.map(({ offer: o, best, more }, i) => {
                      const { taeg, mtic, installment } = o.resolved;
                      const warning = warnings.get(o.id);
                      const aboutValidity = warning?.kind === "expired" || warning?.kind === "expiresSoon";
                      const moreText = more != null && `${formatEuros(t, more, { whole: true })}${criterion === "monthly" ? m.perMonth : ""}`;
                      return (
                        <li key={o.id} className={cn(i > 0 && "border-t")}>
                          <Link href={`/mortgage/${o.id}`} className={cn(ROW_LINK, i === 0 && "pt-3")}>
                            <span className="flex items-start justify-between gap-3">
                              <span className="grid min-w-0 gap-0.5">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="sr-only">{g.bank}:</span>
                                  <span className="font-medium">{rateLine(t, o)}</span>
                                  {(o.status === "review" || o.status === "chosen") && (
                                    <Badge variant={o.status === "review" ? "warning" : "neutral"}>{m.statuses[o.status]}</Badge>
                                  )}
                                </span>
                                {/* Where it came from and when: what tells a bank's simulations apart, with the rate. */}
                                <span className="text-ink-muted text-sm wrap-break-word">{offerOrigin(t, o)}</span>
                              </span>
                              <span className="mt-0.5 flex shrink-0 items-center gap-1">
                                {best && <BestBadge>{m.best}</BestBadge>}
                                {moreText && (
                                  <span className="text-ink-muted text-sm whitespace-nowrap">
                                    <span aria-hidden>+{moreText}</span>
                                    <span className="sr-only">{m.moreThanBest(moreText)}</span>
                                  </span>
                                )}
                                <ChevronRight className="text-ink-muted size-5" aria-hidden />
                              </span>
                            </span>

                            <span className="grid gap-0.5">
                              <span className="text-ink-muted">
                                <span className="text-ink text-2xl font-semibold">
                                  {approx(installment.calculated)}
                                  <Amount v={o.perMonth} whole />
                                </span>
                                {m.perMonth}
                              </span>
                              {o.after?.perMonth != null && (
                                <span className="text-ink-muted text-sm">
                                  {m.fromYear(o.after.year)} · {approx(o.after.calculated)}
                                  <Amount v={o.after.perMonth} whole />
                                  {m.perMonth}
                                </span>
                              )}
                            </span>

                            <dl className="grid grid-cols-3 gap-3 border-t pt-3">
                              <KeyFigure label={m.atDeed}>
                                <Amount v={o.deed.total} whole />
                              </KeyFigure>
                              <KeyFigure label={m.form.taeg}>
                                {approx(taeg.calculated)}
                                {formatPercent(t, taeg.value)}
                              </KeyFigure>
                              <KeyFigure label={m.total}>
                                {approx(mtic.calculated)}
                                <Amount v={mtic.value} whole />
                              </KeyFigure>
                            </dl>

                            {/* The validity, unless the warning is about it; then the one warning, if any. */}
                            {o.validUntil && !aboutValidity && (
                              <span className="text-ink-muted text-sm">
                                {(isExpired(o, today) ? m.expired : m.validUntil)(shortDate(t, o.validUntil))}
                              </span>
                            )}
                            {warning && <WarningText>{warningText(t, warning)}</WarningText>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card className="p-4">
            <p>{m.noOffers}</p>
          </Card>
        )}

        {latest && (
          <Card className="grid gap-2 p-4">
            <p className="grid">
              <span className="font-medium">{m.euriborLatest(monthYear(t, latest.month))}</span>
              <span className="text-ink-muted text-sm">{m.euriborSource}</span>
            </p>
            <dl className="grid grid-cols-3 gap-3">
              {RATE_INDEXES.map((i) => (
                <KeyFigure key={i} label={m.indexShort[i]}>
                  {formatPercent(t, latest.values[i])}
                </KeyFigure>
              ))}
            </dl>
          </Card>
        )}

        <Button asChild className="max-sm:w-full sm:justify-self-start">
          <Link href="/mortgage/new">
            <Plus aria-hidden />
            {m.addOffer}
          </Link>
        </Button>
      </Section>
    </div>
  );
}
