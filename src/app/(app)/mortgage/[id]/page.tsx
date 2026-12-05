import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateOffer } from "@/actions/mortgage";
import { OfferForm } from "@/components/offer-form";
import { db, schema } from "@/db";
import type { MortgageOffer } from "@/db/schema";
import { getT } from "@/i18n/server";
import type { Messages } from "@/i18n/config";
import { listBanks, userNames } from "@/lib/data";
import { getEuriborHistory } from "@/lib/euribor-store";
import { toInputAmount } from "@/lib/format";
import { dayOf } from "@/lib/months";
import type { OfferValues } from "@/lib/offer-validation";
import { DeleteOffer } from "./delete-offer";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.editOffer };
}

/** The saved offer as the form shows it. The term goes in years when it is a whole number of them. */
function toValues(t: Messages, o: MortgageOffer): OfferValues {
  const text = (v: number | null) => (v == null ? "" : toInputAmount(t, v));
  const inYears = o.termMonths % 12 === 0;
  return {
    bank: o.bank,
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
    note: o.note,
    version: o.updatedAt.toISOString(),
    costs: o.upfrontCosts.map((c) => ({ name: c.name, amount: toInputAmount(t, c.amount) })),
    conditions: o.conditions,
  };
}

export default async function EditOfferPage({ params }: PageProps<"/mortgage/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [t, [offer], banks, names, history] = await Promise.all([
    getT(),
    db.select().from(schema.mortgageOffers).where(eq(schema.mortgageOffers.id, id)).limit(1),
    listBanks(),
    userNames(),
    getEuriborHistory(),
  ]);
  if (!offer) notFound();

  return (
    <>
      <OfferForm
        action={updateOffer.bind(null, offer.id)}
        submitText={t.common.save}
        banks={banks}
        initial={toValues(t, offer)}
        history={history}
      />
      <div className="grid max-w-xl gap-2 border-t pt-4">
        <DeleteOffer id={offer.id} bank={offer.bank} />
        {offer.createdBy && <p className="text-ink-muted text-sm">{t.mortgage.createdBy(names.get(offer.createdBy) ?? offer.createdBy)}</p>}
      </div>
    </>
  );
}
