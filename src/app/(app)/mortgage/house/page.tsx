import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { getSettings } from "@/lib/data";
import { HousePurchaseForm } from "./house-purchase-form";
import { requireUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.housePurchase };
}

/** Price, deposit and IMT Jovem, edited on their own page; the mortgage page shows them as a summary. */
export default async function HousePurchasePage() {
  await requireUser();
  const settings = await getSettings();
  return (
    <HousePurchaseForm
      initial={{ housePrice: settings.housePrice, depositPaid: settings.depositPaid, youngBuyerShare: settings.youngBuyerShare }}
    />
  );
}
