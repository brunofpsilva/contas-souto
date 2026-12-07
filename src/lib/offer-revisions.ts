// Undoing a change Claude made to a simulation (docs/credito-habitacao.md, section 8): the
// simulation as it was is kept with the change (offer_revisions) and written back on request.
import type { MortgageOffer } from "@/db/schema";

/**
 * The simulation before a change: every column a change can write, as it was (the fields, the
 * sources, the transcription, the Euribor they were worked out with), and when Claude had changed
 * it before (ISO, or null). Not its status, who made it, nor the old conditions no longer used.
 */
export type OfferBefore = Omit<
  MortgageOffer,
  "id" | "status" | "source" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt" | "claudeEditedAt" | "legacyConditions"
> & { claudeEditedAt: string | null };

export function revisionBefore(saved: MortgageOffer): OfferBefore {
  const { id: _id, status: _s, source: _src, createdBy: _cb, createdAt: _ca, updatedBy: _ub, updatedAt: _ua, legacyConditions: _lc, claudeEditedAt, ...fields } = saved;
  return { ...fields, claudeEditedAt: claudeEditedAt?.toISOString() ?? null };
}

export type UndoOutcome =
  | { ok: true; values: Omit<OfferBefore, "claudeEditedAt"> & { claudeEditedAt: Date | null } }
  | { ok: false; reason: "undone" | "changed" };

/**
 * What undoing a change writes back on the simulation: the values it had before, the mark "changed
 * by Claude" included (cleared, when it was Claude's first change). Refused once undone, and when the
 * simulation changed after it (`updatedAt` is no longer the change's moment): that would undo the later change too.
 */
export function undoRevision(revision: { before: OfferBefore; createdAt: Date; undoneAt: Date | null }, offerUpdatedAt: Date): UndoOutcome {
  if (revision.undoneAt) return { ok: false, reason: "undone" };
  if (revision.createdAt.getTime() !== offerUpdatedAt.getTime()) return { ok: false, reason: "changed" };
  // shortcut: `before` is written back as it was kept, without validation; a column added later isn't in older
  // ones and keeps Claude's value. When a migration adds a column a change can write, make it fill older revisions too.
  const { claudeEditedAt, ...values } = revision.before;
  return { ok: true, values: { ...values, claudeEditedAt: claudeEditedAt ? new Date(claudeEditedAt) : null } };
}
