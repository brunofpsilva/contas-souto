import { Plus, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { getSettings, listOffers } from "@/lib/data";
import { formatPercent, shortDate } from "@/lib/format";
import { dayOf } from "@/lib/months";
import { isExpired, perMonth, rateSummary, resolveOffer, sortOffers } from "@/lib/mortgage";
import { HousePurchaseForm } from "./house-purchase-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.mortgage };
}

/**
 * The house purchase (price, deposit, reference Euribor) and the offers received, cheapest per
 * month first. Comparing and choosing come later (docs/credito-habitacao.md).
 */
export default async function MortgagePage() {
  const [t, settings, offers] = await Promise.all([getT(), getSettings(), listOffers()]);
  const m = t.mortgage;
  const today = dayOf(new Date());
  const list = sortOffers(
    offers.map((o) => {
      const resolved = resolveOffer(o, settings.referenceEuribor);
      return { ...o, resolved, perMonth: perMonth(resolved.installment.value, o) };
    }),
  );

  return (
    // Phones: one column. From md up, the purchase on the left and the offers on the right.
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      <Section id="house" title={m.housePurchase} className="md:col-span-5">
        <HousePurchaseForm
          initial={{
            housePrice: settings.housePrice,
            depositPaid: settings.depositPaid,
            referenceEuribor: settings.referenceEuribor,
            youngBuyerShare: settings.youngBuyerShare,
          }}
        />
      </Section>

      <Section id="offers" title={m.offers} className="md:col-span-7">
        {list.length > 0 ? (
          <Card className="overflow-hidden">
            <ul className="divide-y">
              {list.map((o) => {
                const expired = isExpired(o, today);
                const { taeg, installment } = o.resolved;
                // "≈": worked out by the app, not given by the bank.
                const approx = (calculated: boolean) => (calculated ? m.approx : "");
                const details = [
                  m.phases[o.phase],
                  rateSummary(t, o),
                  taeg.value != null ? m.taeg(approx(taeg.calculated) + formatPercent(t, taeg.value)) : null,
                ].filter(Boolean);
                return (
                  <li key={o.id}>
                    <Link
                      href={`/mortgage/${o.id}`}
                      className="focus-visible:ring-ring/50 hover:bg-surface-muted/50 grid gap-1 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-inset"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="font-medium wrap-break-word">{o.bank}</span>
                          {(o.status === "review" || o.status === "chosen") && (
                            <Badge variant={o.status === "review" ? "warning" : "neutral"}>{m.statuses[o.status]}</Badge>
                          )}
                        </span>
                        <span className="text-ink-muted text-sm whitespace-nowrap">
                          <span className="text-ink text-base font-medium">
                            {approx(installment.calculated)}
                            <Amount v={o.perMonth} whole />
                          </span>
                          {m.perMonth}
                        </span>
                      </span>
                      <span className="text-ink-muted text-sm">{details.join(" · ")}</span>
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
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : (
          <Card className="p-4">
            <p>{m.noOffers}</p>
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
