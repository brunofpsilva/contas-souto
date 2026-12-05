import type { Metadata } from "next";
import { createOffer } from "@/actions/mortgage";
import { OfferForm } from "@/components/offer-form";
import { getT } from "@/i18n/server";
import { getSettings, listBanks } from "@/lib/data";
import { EMPTY_OFFER } from "@/lib/offer-validation";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.newOffer };
}

export default async function NewOfferPage() {
  const [t, banks, settings] = await Promise.all([getT(), listBanks(), getSettings()]);
  return (
    <OfferForm action={createOffer} submitText={t.mortgage.addOffer} banks={banks} initial={EMPTY_OFFER} referenceEuribor={settings.referenceEuribor} />
  );
}
