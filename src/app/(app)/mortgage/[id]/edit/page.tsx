import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateOffer } from "@/actions/mortgage";
import { OfferForm } from "@/components/offer-form";
import type { MortgageOffer } from "@/db/schema";
import { getT } from "@/i18n/server";
import type { Messages } from "@/i18n/config";
import { getOffer, listBanks, listOrigins, userNames } from "@/lib/data";
import { getEuriborHistory } from "@/lib/euribor-store";
import { toInputAmount } from "@/lib/format";
import { dayOf } from "@/lib/months";
import { periodsOf } from "@/lib/mortgage";
import { originSuggestions, type OfferValues } from "@/lib/offer-validation";
import { DeleteOffer } from "./delete-offer";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.editOffer };
}

/** The saved offer as the form shows it. The term goes in years when it is a whole number of them. */
function toValues(t: Messages, o: MortgageOffer): OfferValues {
  const text = (v: number | null) => (v == null ? "" : toInputAmount(t, v));
  const inYears = o.termMonths % 12 === 0;
  return {
    bank: o.bank,
    origin: o.origin,
    receivedOn: o.receivedOn ?? dayOf(o.createdAt),
    validUntil: o.validUntil ?? "",
    amount: text(o.amount),
    term: String(inYears ? o.termMonths / 12 : o.termMonths),
    termUnit: inYears ? "years" : "months",
    rateType: o.rateType,
    rateIndex: o.rateIndex ?? "",
    indexValue: text(o.indexValue),
    spread: text(o.spread),
    fixedRate: text(o.fixedRate),
    fixedYears: o.fixedYears == null ? "" : String(o.fixedYears),
    tan: text(o.tan),
    taeg: text(o.taeg),
    installment: text(o.installment),
    installmentAfter: text(o.installmentAfter),
    insuranceMonthly: text(o.insuranceMonthly),
    otherMonthly: text(o.otherMonthly),
    mtic: text(o.mtic),
    earlyRepaymentFixed: text(o.earlyRepaymentFixed),
    earlyRepaymentVariable: text(o.earlyRepaymentVariable),
    note: o.note,
    version: o.updatedAt.toISOString(),
    costs: o.upfrontCosts.map((c) => ({ name: c.name, amount: toInputAmount(t, c.amount) })),
    conditions: o.conditions.map((c) => ({ kind: c.kind, detail: c.detail, required: c.required ? "loan" : "rate", rateIncrease: text(c.rateIncrease) })),
    perks: o.perks.map((p) => ({ text: p.text, atDeed: text(p.atDeed) })),
    periods: periodsOf(o).map((p) => ({ from: String(p.fromMonth), to: String(p.toMonth), rate: text(p.rate), amount: text(p.amount), label: p.label ?? "" })),
    discounts: o.installmentDiscounts.map((d) => ({ from: String(d.fromMonth), to: String(d.toMonth), amount: text(d.amount), rateDiscount: text(d.rateDiscount), label: d.label })),
    credits: o.monthlyCredits.map((c) => ({ from: String(c.fromMonth), to: String(c.toMonth), amount: text(c.amount), label: c.label })),
    clawbackUntil: o.clawback ? String(o.clawback.untilMonth) : "",
    clawbackText: o.clawback?.description ?? "",
  };
}

export default async function EditOfferPage({ params }: PageProps<"/mortgage/[id]/edit">) {
  await requireUser();
  const [t, offer, banks, origins, names, history] = await Promise.all([
    getT(),
    params.then(({ id }) => getOffer(Number(id))),
    listBanks(),
    listOrigins(),
    userNames(),
    getEuriborHistory(),
  ]);
  if (!offer) notFound();
  // A simulation read by Claude is reviewed here: each field with the sentence it came from, and saving confirms it.
  const review = offer.status === "review";

  return (
    <>
      <OfferForm
        action={updateOffer.bind(null, offer.id)}
        submitText={review ? t.mortgage.confirmOffer : t.common.save}
        banks={banks}
        origins={originSuggestions(t, origins)}
        initial={toValues(t, offer)}
        history={history}
        review={review}
        sources={offer.sources}
      />
      <div className="grid max-w-xl gap-2 border-t pt-4">
        <DeleteOffer id={offer.id} bank={offer.bank} />
        {offer.createdBy && <p className="text-ink-muted text-sm">{t.mortgage.createdBy(names.get(offer.createdBy) ?? offer.createdBy)}</p>}
      </div>
    </>
  );
}
