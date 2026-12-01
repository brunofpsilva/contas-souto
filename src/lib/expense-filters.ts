// Filters of the expenses list: month, milestone, room and payee, each with several values
// (?month=2026-12&month=2027-01). Values of one filter add up (OR); different filters narrow (AND).
import { NO_ROOM, type Status } from "./domain";
import { milestoneOf } from "./forecast";
import { shownMonth } from "./grouping";

export const FACETS = ["month", "milestone", "room", "payee"] as const;
export type Facet = (typeof FACETS)[number];
export type Selection = Record<Facet, string[]>;

/** Address value for payments with no milestone. */
export const NO_MILESTONE = "none";

export interface Filterable {
  month: string;
  status: Status;
  atDeed: boolean;
  atConstructionEnd: boolean;
  roomId: number | null;
  /** "" = no payee (also its value in the address: ?payee=). */
  payee: string;
}

/** The value an expense has for a filter (the month is the one it is listed under). */
export function facetValue(e: Filterable, facet: Facet, currentMonth: string): string {
  if (facet === "month") return shownMonth(e, currentMonth);
  if (facet === "milestone") return milestoneOf(e) ?? NO_MILESTONE;
  if (facet === "payee") return e.payee;
  return e.roomId == null ? NO_ROOM : String(e.roomId);
}

/** Reads the address, keeping only values `valid` accepts (an unknown one would hide everything). */
export function readSelection(
  params: Record<string, string | string[] | undefined>,
  valid: (facet: Facet, value: string) => boolean,
): Selection {
  const sel = {} as Selection;
  for (const f of FACETS) sel[f] = [...new Set([params[f] ?? []].flat())].filter((v) => valid(f, v));
  return sel;
}

/** The expenses that pass every filter except `skip`. */
export function applySelection<T extends Filterable>(list: readonly T[], sel: Selection, currentMonth: string, skip?: Facet): T[] {
  return list.filter((e) =>
    FACETS.every((f) => f === skip || sel[f].length === 0 || sel[f].includes(facetValue(e, f, currentMonth))),
  );
}

/**
 * How many expenses each value of `facet` would show, with the other filters as they are.
 * Counted like the list's summary: an expense in installments counts once.
 */
export function countBy(
  list: readonly (Filterable & { expenseId: number })[],
  sel: Selection,
  facet: Facet,
  currentMonth: string,
): Map<string, number> {
  const ids = new Map<string, Set<number>>();
  for (const e of applySelection(list, sel, currentMonth, facet)) {
    const v = facetValue(e, facet, currentMonth);
    ids.set(v, (ids.get(v) ?? new Set()).add(e.expenseId));
  }
  return new Map([...ids].map(([v, s]) => [v, s.size]));
}

/** Query string for the list (without "?"); `show` null = the default (to pay). */
export function selectionQuery(show: string | null, sel: Selection): string {
  const q = new URLSearchParams();
  if (show) q.set("show", show);
  for (const f of FACETS) for (const v of sel[f]) q.append(f, v);
  return q.toString();
}
