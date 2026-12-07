"use server";

import { and, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { listBanks, listOrigins } from "@/lib/data";
import { isRowId, OFFER_DOCUMENTS_MAX } from "@/lib/domain";
import { simulationEuribor } from "@/lib/euribor-store";
import { checkDocument, documentName } from "@/lib/offer-documents";
import { undoRevision } from "@/lib/offer-revisions";
import {
  originSuggestions,
  readOfferForm,
  validateHousePurchase,
  validateOffer,
  type HousePurchase,
  type OfferErrors,
  type OfferValues,
} from "@/lib/offer-validation";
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
const rv = schema.offerRevisions;

/** A new offer typed by hand. */
export async function createOffer(_previous: OfferFormState, form: FormData): Promise<OfferFormState> {
  const me = await requireUser();
  const t = await getT();
  const values = readOfferForm(form.entries());
  const { receivedOn, euribor } = await simulationEuribor(values);
  const r = validateOffer(values, t, euribor);
  if (!r.ok) return { errors: r.errors, values };
  r.offer.bank = knownSpelling(r.offer.bank, await listBanks());
  r.offer.origin = knownSpelling(r.offer.origin, originSuggestions(t, await listOrigins()));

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
  r.offer.origin = knownSpelling(r.offer.origin, originSuggestions(t, await listOrigins()));

  const outcome = await db.transaction(async (tx) => {
    // Locked until the end; changed since the form was loaded: saving would undo that change.
    const [now] = await tx.select({ updatedAt: o.updatedAt, status: o.status }).from(o).where(eq(o.id, id)).for("update");
    if (!now) return "gone";
    if (values.version && now.updatedAt.getTime() !== new Date(values.version).getTime()) return "changed";
    const status = now.status === "review" ? "active" : now.status;
    await tx
      .update(o)
      // Saved in the app: no longer "changed by Claude".
      .set({ ...r.offer, receivedOn, referenceEuribor: euribor, status, updatedBy: me.email, updatedAt: new Date(), claudeEditedAt: null })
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

/**
 * Undoes a change Claude made (the connector): the simulation gets back the values it had before.
 * Only while nothing changed it since; the forecast follows, on the chosen one.
 */
export async function undoClaudeEdit(revisionId: number): Promise<ChoiceResult> {
  const me = await requireUser();
  const t = await getT();
  if (!isRowId(revisionId)) return { ok: false, message: t.common.somethingWrong };
  const outcome = await db.transaction(async (tx) => {
    const [ref] = await tx.select({ offerId: rv.offerId }).from(rv).where(eq(rv.id, revisionId));
    if (!ref) return "gone";
    // The simulation locked first, as every change to it does; the change read again under the lock,
    // so undone twice at once, the second one finds it undone.
    const [now] = await tx.select({ updatedAt: o.updatedAt }).from(o).where(eq(o.id, ref.offerId)).for("update");
    const [revision] = await tx.select().from(rv).where(eq(rv.id, revisionId));
    if (!now || !revision) return "gone";
    const undo = undoRevision(revision, now.updatedAt);
    if (!undo.ok) return undo.reason;
    const at = new Date();
    await tx.update(o).set({ ...undo.values, updatedBy: me.email, updatedAt: at }).where(eq(o.id, revision.offerId));
    await tx.update(rv).set({ undoneAt: at, undoneBy: me.email }).where(eq(rv.id, revisionId));
    return "undone";
  });
  if (outcome === "gone") return { ok: false, message: t.mortgage.gone };
  // Only once undone: a refusal stays on the page, with its message, until it is reloaded.
  if (outcome === "undone") {
    revalidatePath("/", "layout");
    return { ok: true };
  }
  return { ok: false, message: outcome === "changed" ? t.mortgage.undoChanged : t.mortgage.alreadyUndone };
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

/** Only an error comes back: once attached, the page shows the file. */
export type DocumentState = { error: string } | null;

const d = schema.offerDocuments;

/**
 * Attaches a file the simulation came from (the bank's PDF, a print), for a later chat with Claude
 * to check the simulation against it: a PDF or an image, told by its first bytes, at most
 * OFFER_DOCUMENTS_MAX per simulation (docs/credito-habitacao.md, section 8).
 */
export async function attachOfferDocument(offerId: number, _previous: DocumentState, form: FormData): Promise<DocumentState> {
  const me = await requireUser();
  const t = await getT();
  if (!isRowId(offerId)) return { error: t.common.somethingWrong };
  const file = form.get("file");
  if (!(file instanceof File)) return { error: t.validation.documentMissing };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkDocument(bytes, t);
  if (!check.ok) return { error: check.error };

  const outcome = await db.transaction(async (tx) => {
    // The simulation locked until the end: two files at once can't go past the most.
    const [offer] = await tx.select({ id: o.id }).from(o).where(eq(o.id, offerId)).for("update");
    if (!offer) return "gone";
    const [{ attached }] = await tx.select({ attached: count() }).from(d).where(eq(d.offerId, offerId));
    if (attached >= OFFER_DOCUMENTS_MAX) return "full";
    await tx.insert(d).values({
      offerId,
      name: documentName(file.name, check.type, t.mortgage.documentFallback),
      type: check.type,
      size: bytes.length,
      data: Buffer.from(bytes),
      createdBy: me.email,
    });
    return "saved";
  });
  if (outcome === "gone") return { error: t.mortgage.gone };
  if (outcome === "full") return { error: t.validation.documentsTooMany(OFFER_DOCUMENTS_MAX) };
  revalidatePath(`/mortgage/${offerId}`);
  return null;
}

/** Takes a file off a simulation. */
export async function deleteOfferDocument(offerId: number, id: number): Promise<ChoiceResult> {
  await requireUser();
  const t = await getT();
  if (!isRowId(offerId) || !isRowId(id)) return { ok: false, message: t.common.somethingWrong };
  await db.delete(d).where(and(eq(d.id, id), eq(d.offerId, offerId)));
  revalidatePath(`/mortgage/${offerId}`);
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
