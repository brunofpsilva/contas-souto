import { ChevronRight, Plus, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { HelpPopover } from "@/components/help-popover";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { RATE_INDEXES } from "@/lib/domain";
import { getSettings, listOffers } from "@/lib/data";
import { latestEuribor } from "@/lib/euribor";
import { ensureEuribor } from "@/lib/euribor-store";
import { formatPercent, monthYear, shortDate } from "@/lib/format";
import { purchaseTaxes } from "@/lib/house-taxes";
import { dayOf } from "@/lib/months";
import { atDeed, isExpired, offerEuribor, offerPhases, perMonth, rateLine, resolveOffer, sortOffers, youngShareKey } from "@/lib/mortgage";
import { KeyFigure, Line } from "@/components/figures";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.mortgage };
}

const CARD_LINK =
  "focus-visible:ring-ring/50 hover:bg-surface-muted/40 grid gap-3 rounded-xl p-4 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset";

/**
 * The house purchase in a few lines (edited on its own page) and the offers received, cheapest
 * per month first, each with what it costs per month, at the deed and in total; under them, the
 * ECB's latest Euribor. Comparing and choosing come later (docs/credito-habitacao.md).
 */
export default async function MortgagePage() {
  await requireUser();
  const [t, settings, offers] = await Promise.all([getT(), getSettings(), listOffers()]);
  const m = t.mortgage;
  const today = dayOf(new Date());
  // Simulations saved without the ECB's Euribor (before the app kept it, or with the ECB down) take it from here.
  const history = await ensureEuribor(offers.filter((o) => o.referenceEuribor == null).map((o) => o.receivedOn ?? dayOf(o.createdAt)));
  const latest = latestEuribor(history);
  const list = sortOffers(
    offers.map((o) => {
      const resolved = resolveOffer(o, offerEuribor(o, history));
      const after = offerPhases(o, resolved)[1] ?? null;
      return {
        ...o,
        resolved,
        perMonth: perMonth(resolved.installment.value, o),
        after: after && { year: (after.from - 1) / 12 + 1, perMonth: perMonth(after.installment.value, o), calculated: after.installment.calculated },
        deed: atDeed(o, resolved, settings),
      };
    }),
  );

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

      <Section id="offers" title={m.offers} className="md:col-span-7">
        {list.length > 0 ? (
          <ul className="grid gap-3">
            {list.map((o) => {
              const expired = isExpired(o, today);
              const { taeg, mtic, installment } = o.resolved;
              return (
                <li key={o.id}>
                  <Card>
                    <Link href={`/mortgage/${o.id}`} className={CARD_LINK}>
                      <span className="flex items-start justify-between gap-3">
                        <span className="grid min-w-0 gap-0.5">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-semibold wrap-break-word">{o.bank}</span>
                            {(o.status === "review" || o.status === "chosen") && (
                              <Badge variant={o.status === "review" ? "warning" : "neutral"}>{m.statuses[o.status]}</Badge>
                            )}
                          </span>
                          <span className="text-ink-muted text-sm">{rateLine(t, o)}</span>
                        </span>
                        <ChevronRight className="text-ink-muted mt-1 size-5 shrink-0" aria-hidden />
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

                      {o.validUntil &&
                        (expired ? (
                          <span className="text-warning flex items-center gap-1.5 text-sm font-medium">
                            <TriangleAlert className="size-4 shrink-0" aria-hidden />
                            {m.expired(shortDate(t, o.validUntil))}
                          </span>
                        ) : (
                          <span className="text-ink-muted text-sm">{m.validUntil(shortDate(t, o.validUntil))}</span>
                        ))}
                    </Link>
                  </Card>
                </li>
              );
            })}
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
