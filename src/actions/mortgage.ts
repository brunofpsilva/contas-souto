"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { listBanks } from "@/lib/data";
import { isRowId } from "@/lib/domain";
import { simulationEuribor } from "@/lib/euribor-store";
import { readOfferForm, validateHousePurchase, validateOffer, type HousePurchase, type OfferErrors, type OfferValues } from "@/lib/offer-validation";
import { knownSpelling } from "@/lib/validation";

export type OfferFormState = {
  errors: OfferErrors;
  message?: string;
  /** What was submitted, so the form doesn't lose what was typed. */
  values: OfferValues;
} | null;

/** Only errors come back: once saved, it goes back to the mortgage page. */
export type HousePurchaseState = { errors: Partial<Record<keyof HousePurchase, string>> } | null;

const o = schema.mortgageOffers;

/** A new offer typed by hand. */
export async function createOffer(_previous: OfferFormState, form: FormData): Promise<OfferFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readOfferForm(form.entries());
  const { receivedOn, euribor } = await simulationEuribor(values);
  const r = validateOffer(values, t, euribor);
  if (!r.ok) return { errors: r.errors, values };
  r.offer.bank = knownSpelling(r.offer.bank, await listBanks());

  await db
    .insert(o)
    .values({ ...r.offer, receivedOn, referenceEuribor: euribor, status: "active", source: "manual", createdBy: me.email, updatedBy: me.email });
  revalidatePath("/", "layout");
  redirect("/mortgage");
}

/** Saves the form. A simulation read by Claude («Por rever») is confirmed by saving it: it becomes active. */
export async function updateOffer(id: number, _previous: OfferFormState, form: FormData): Promise<OfferFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readOfferForm(form.entries());
  if (!isRowId(id)) return { errors: {}, message: t.mortgage.gone, values };
  const { receivedOn, euribor } = await simulationEuribor(values);
  const r = validateOffer(values, t, euribor);
  if (!r.ok) return { errors: r.errors, values };
  r.offer.bank = knownSpelling(r.offer.bank, await listBanks());

  const outcome = await db.transaction(async (tx) => {
    // Locked until the end; changed since the form was loaded: saving would undo that change.
    const [now] = await tx.select({ updatedAt: o.updatedAt, status: o.status }).from(o).where(eq(o.id, id)).for("update");
    if (!now) return "gone";
    if (values.version && now.updatedAt.getTime() !== new Date(values.version).getTime()) return "changed";
    const status = now.status === "review" ? "active" : now.status;
    await tx
      .update(o)
      .set({ ...r.offer, receivedOn, referenceEuribor: euribor, status, updatedBy: me.email, updatedAt: new Date() })
      .where(eq(o.id, id));
    return "saved";
  });

  revalidatePath("/", "layout");
  if (outcome !== "saved") return { errors: {}, message: t.mortgage[outcome], values };
  redirect(`/mortgage/${id}`);
}

/** Deletes the offer and goes back to the list. Only returns something if it goes wrong. */
export async function deleteOffer(id: number): Promise<{ ok: false; message: string }> {
  await requireUser();
  const t = await getT();
  if (!isRowId(id)) return { ok: false, message: t.common.somethingWrong };
  const rows = await db.delete(o).where(eq(o.id, id)).returning({ id: o.id });
  revalidatePath("/", "layout");
  if (!rows.length) return { ok: false, message: t.mortgage.gone };
  redirect("/mortgage");
}

export type ChoiceResult = { ok: true } | { ok: false; message: string };

/**
 * Makes the offer the one the forecast uses (docs/credito-habitacao.md, section 7). Only a
 * confirmed offer (active or already chosen) can be chosen; the one chosen before goes back to
 * active. Neither updatedAt nor updatedBy change: the form doesn't have the status, so a form left
 * open still saves without a conflict.
 */
export async function chooseOffer(id: number): Promise<ChoiceResult> {
  await requireUser();
  const t = await getT();
  if (!isRowId(id)) return { ok: false, message: t.common.somethingWrong };
  let outcome: "chosen" | "gone" | "notConfirmed";
  try {
    outcome = await db.transaction(async (tx) => {
      const [now] = await tx.select({ status: o.status }).from(o).where(eq(o.id, id)).for("update");
      if (!now) return "gone";
      if (now.status !== "active" && now.status !== "chosen") return "notConfirmed";
      // Only one can be chosen (a unique index): first the one there was, then this one.
      await tx.update(o).set({ status: "active" }).where(and(eq(o.status, "chosen"), ne(o.id, id)));
      await tx.update(o).set({ status: "chosen" }).where(eq(o.id, id));
      return "chosen";
    });
  } catch {
    // Someone chose another one at the same moment: the unique index refused this one.
    return { ok: false, message: t.common.somethingWrong };
  }
  revalidatePath("/", "layout");
  if (outcome === "gone") return { ok: false, message: t.mortgage.gone };
  if (outcome === "notConfirmed") return { ok: false, message: t.mortgage.confirmFirst };
  return { ok: true };
}

/** The forecast stops using the offer: it goes back to active. */
export async function stopUsingOffer(id: number): Promise<ChoiceResult> {
  await requireUser();
  const t = await getT();
  if (!isRowId(id)) return { ok: false, message: t.common.somethingWrong };
  await db.update(o).set({ status: "active" }).where(and(eq(o.id, id), eq(o.status, "chosen")));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Saves the house price, the deposit paid and the IMT Jovem share, and goes back to the mortgage page. */
export async function saveHousePurchase(_previous: HousePurchaseState, form: FormData): Promise<HousePurchaseState> {
  const me = await requireUser();
  const t = await getT();
  const r = validateHousePurchase(
    {
      housePrice: form.get("housePrice"),
      depositPaid: form.get("depositPaid"),
      youngBuyerShare: form.get("youngBuyerShare"),
    },
    t,
  );
  if (!r.ok) return { errors: r.errors };

  await db
    .insert(schema.settings)
    .values({ id: 1, ...r.purchase, updatedBy: me.email })
    .onConflictDoUpdate({ target: schema.settings.id, set: { ...r.purchase, updatedBy: me.email, updatedAt: new Date() } });

  revalidatePath("/", "layout");
  redirect("/mortgage");
}
