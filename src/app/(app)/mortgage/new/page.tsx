import type { Metadata } from "next";
import { createOffer } from "@/actions/mortgage";
import { OfferForm } from "@/components/offer-form";
import { getT } from "@/i18n/server";
import { listBanks, listOrigins } from "@/lib/data";
import { ensureEuribor } from "@/lib/euribor-store";
import { dayOf } from "@/lib/months";
import { EMPTY_OFFER, originSuggestions } from "@/lib/offer-validation";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.newOffer };
}

export default async function NewOfferPage() {
  await requireUser();
  const [t, banks, origins, history] = await Promise.all([getT(), listBanks(), listOrigins(), ensureEuribor()]);
  return (
    <OfferForm
      action={createOffer}
      submitText={t.mortgage.addOffer}
      banks={banks}
      origins={originSuggestions(t, origins)}
      initial={{ ...EMPTY_OFFER, receivedOn: dayOf(new Date()) }}
      history={history}
    />
  );
}
