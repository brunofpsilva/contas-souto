import type { Metadata } from "next";
import { createOffer } from "@/actions/mortgage";
import { OfferForm } from "@/components/offer-form";
import { getT } from "@/i18n/server";
import { listBanks } from "@/lib/data";
import { EMPTY_OFFER } from "@/lib/offer-validation";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.newOffer };
}

export default async function NewOfferPage() {
  const [t, banks] = await Promise.all([getT(), listBanks()]);
  return <OfferForm action={createOffer} submitText={t.mortgage.addOffer} banks={banks} initial={EMPTY_OFFER} />;
}
