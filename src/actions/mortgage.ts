"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { listBanks } from "@/lib/data";
import { RATE_INDEXES } from "@/lib/domain";
import { euriborOn } from "@/lib/euribor";
import { ensureEuribor } from "@/lib/euribor-store";
import { parseMilestoneDate } from "@/lib/milestones";
import { dayOf } from "@/lib/months";
import { readOfferForm, validateHousePurchase, validateOffer, type HousePurchase, type OfferErrors, type OfferValues } from "@/lib/offer-validation";
import { knownSpelling } from "@/lib/validation";

export type OfferFormState = {
  errors: OfferErrors;
  message?: string;
  /** What was submitted, so the form doesn't lose what was typed. */
  values: OfferValues;
} | null;

export type HousePurchaseState = {
  ok: boolean;
  message?: string;
  errors: Partial<Record<keyof HousePurchase, string>>;
  at: number;
} | null;

const o = schema.mortgageOffers;

/**
 * The day the simulation was made (today when left empty) and the ECB's Euribor for its index on
 * that day, saved with it so it doesn't change later. Null on a fixed rate or without the ECB.
 */
async function simulationEuribor(values: OfferValues): Promise<{ receivedOn: string; euribor: number | null }> {
  const parsed = parseMilestoneDate(values.receivedOn);
  const receivedOn = (parsed.ok && parsed.date) || dayOf(new Date());
  if (values.rateType === "fixed") return { receivedOn, euribor: null };
  const index = RATE_INDEXES.find((i) => i === values.rateIndex) ?? null;
  return { receivedOn, euribor: euriborOn(await ensureEuribor([receivedOn]), index, receivedOn)?.value ?? null };
}

function isValidId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0;
}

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

export async function updateOffer(id: number, _previous: OfferFormState, form: FormData): Promise<OfferFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readOfferForm(form.entries());
  if (!isValidId(id)) return { errors: {}, message: t.mortgage.gone, values };
  const { receivedOn, euribor } = await simulationEuribor(values);
  const r = validateOffer(values, t, euribor);
  if (!r.ok) return { errors: r.errors, values };
  r.offer.bank = knownSpelling(r.offer.bank, await listBanks());

  const outcome = await db.transaction(async (tx) => {
    // Locked until the end; changed since the form was loaded: saving would undo that change.
    const [now] = await tx.select({ updatedAt: o.updatedAt }).from(o).where(eq(o.id, id)).for("update");
    if (!now) return "gone";
    if (values.version && now.updatedAt.getTime() !== new Date(values.version).getTime()) return "changed";
    await tx
      .update(o)
      .set({ ...r.offer, receivedOn, referenceEuribor: euribor, updatedBy: me.email, updatedAt: new Date() })
      .where(eq(o.id, id));
    return "saved";
  });

  revalidatePath("/", "layout");
  if (outcome !== "saved") return { errors: {}, message: t.mortgage[outcome], values };
  redirect("/mortgage");
}

/** Deletes the offer and goes back to the list. Only returns something if it goes wrong. */
export async function deleteOffer(id: number): Promise<{ ok: false; message: string }> {
  await requireUser();
  const t = await getT();
  if (!isValidId(id)) return { ok: false, message: t.common.somethingWrong };
  const rows = await db.delete(o).where(eq(o.id, id)).returning({ id: o.id });
  revalidatePath("/", "layout");
  if (!rows.length) return { ok: false, message: t.mortgage.gone };
  redirect("/mortgage");
}

/** Saves the house price, the deposit paid, the IMT Jovem share and the deed (a single "Save"). */
export async function saveHousePurchase(_previous: HousePurchaseState, form: FormData): Promise<HousePurchaseState> {
  const me = await requireUser();
  const t = await getT();
  const r = validateHousePurchase(
    {
      housePrice: form.get("housePrice"),
      depositPaid: form.get("depositPaid"),
      youngBuyerShare: form.get("youngBuyerShare"),
      deedCosts: form.get("deedCosts"),
    },
    t,
  );
  if (!r.ok) return { ok: false, errors: r.errors, at: Date.now() };

  await db
    .insert(schema.settings)
    .values({ id: 1, ...r.purchase, updatedBy: me.email })
    .onConflictDoUpdate({ target: schema.settings.id, set: { ...r.purchase, updatedBy: me.email, updatedAt: new Date() } });

  revalidatePath("/", "layout");
  return { ok: true, message: t.common.saved, errors: {}, at: Date.now() };
}
