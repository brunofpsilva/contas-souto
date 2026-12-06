"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BestMark } from "@/components/offer-marks";
import { Card } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import { markBest } from "@/lib/offer-ranking";
import { cn } from "@/lib/utils";

/** One attribute of the comparison: a label and a cell per simulation. */
export interface CompareRow {
  label: string;
  cells: React.ReactNode[];
  /** When the lowest is the best: the values, compared as shown (`decimals`). */
  values?: (number | null)[];
  decimals?: number;
  /** A sum (per month, in total): in bold. */
  strong?: boolean;
  /** The row the list is ranked by: per month. */
  ranks?: boolean;
  /** Text that can wrap (the conditions). */
  wrap?: boolean;
}

/** A simulation that can be chosen, in the list's order. What it shows comes from the page. */
export interface PairOffer {
  id: number;
  /** The text of its choice in the phone's picker: the bank, the origin and the date. */
  name: string;
  /** What screen readers hear before each of its values: the bank, with the origin when the bank has more than one. */
  short: string;
  /** Competes for the best: confirmed and still valid. */
  eligible: boolean;
  /** The logo, the bank and where it came from: the face of its choice. */
  face: React.ReactNode;
  /** Its badges (Melhor, Por rever, Escolhida), when it has any. */
  badges: React.ReactNode;
}

/**
 * Phones: two simulations side by side, chosen at the top (docs/credito-habitacao.md, section 4.1).
 * The choices stay under the header while scrolling, so each column's simulation is always in
 * sight, and go into the address (`?a=&b=`), so coming back shows the same two. Each row marks the
 * better of the two (among the valid confirmed ones).
 */
export function ComparePair({ offers, groups, initial }: { offers: PairOffer[]; groups: CompareRow[][]; initial: [number, number] }) {
  const m = useT().mortgage;
  const [pair, setPair] = useState(initial);
  const shown = pair.map((id) => offers.findIndex((o) => o.id === id));
  const eligible = shown.map((i) => offers[i].eligible);

  const choose = (side: 0 | 1, id: number) => {
    const next: [number, number] = [...pair];
    // The one the other side has: they swap.
    if (next[1 - side] === id) next[1 - side] = next[side];
    next[side] = id;
    setPair(next);
    const url = new URL(window.location.href);
    url.searchParams.set("a", String(next[0]));
    url.searchParams.set("b", String(next[1]));
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  };

  return (
    <div className="grid gap-3">
      {/* Under the app's header (3.5rem and its border, below the phone's status bar). */}
      <div className="bg-canvas/90 supports-backdrop-filter:bg-canvas/75 sticky top-[calc(3.5rem+1px+env(safe-area-inset-top))] z-10 -mx-4 grid grid-cols-2 gap-2 border-b px-4 py-2 backdrop-blur">
        {([0, 1] as const).map((side) => {
          const o = offers[shown[side]];
          const id = `compare-${side}`;
          return (
            <div key={side} className="relative min-w-0">
              <label htmlFor={id} className="sr-only">
                {side === 0 ? m.compareFirst : m.compareSecond}
              </label>
              {/* The system's list, invisible over its face: a tap opens the phone's own picker. */}
              <select
                id={id}
                value={o.id}
                onChange={(ev) => choose(side, Number(ev.target.value))}
                className="peer absolute inset-0 z-10 size-full cursor-pointer appearance-none text-base opacity-0"
              >
                {offers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <div
                aria-hidden
                className="border-input bg-card peer-focus-visible:border-ring peer-focus-visible:ring-ring/50 flex h-14 items-center gap-2 rounded-lg border pr-2 pl-2 peer-focus-visible:ring-3"
              >
                <span className="min-w-0 flex-1">{o.face}</span>
                <ChevronDown className="text-ink-muted size-4 shrink-0" />
              </div>
            </div>
          );
        })}
      </div>

      {/* The badges on one line and the links on the next, so the two sides line up. */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-2 px-1">
        {shown.some((i) => offers[i].badges) &&
          shown.map((i, side) => (
            <div key={side} className="min-w-0">
              {offers[i].badges}
            </div>
          ))}
        {shown.map((i, side) => (
          <Link
            key={side}
            href={`/mortgage/${offers[i].id}`}
            className="text-brand focus-visible:ring-ring/50 justify-self-start rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          >
            {m.openOffer}
            <span className="sr-only">: {offers[i].short}</span>
          </Link>
        ))}
      </div>

      <Card className="overflow-hidden">
        {groups.map((group, g) => (
          <dl key={g} className={cn("grid", g > 0 && "border-t")}>
            {group.map((row) => {
              const best = row.values ? markBest(shown.map((i) => row.values![i]), eligible, row.decimals ?? 0) : null;
              return (
                <div key={row.label} className={cn("grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-3", row.ranks && "bg-surface-muted")}>
                  <dt className={cn("col-span-2 text-sm", row.ranks || row.strong ? "font-medium" : "text-ink-muted")}>{row.label}</dt>
                  {shown.map((i, side) => (
                    <dd key={side} className={cn("min-w-0 tabular-nums wrap-break-word", row.strong && "font-semibold")}>
                      <span className="sr-only">{offers[i].short}: </span>
                      {best?.[side] ? (
                        <span className="text-brand inline-flex items-center gap-1.5">
                          <BestMark />
                          <span>{row.cells[i]}</span>
                          <span className="sr-only">({m.bestOfPair})</span>
                        </span>
                      ) : (
                        row.cells[i]
                      )}
                    </dd>
                  ))}
                </div>
              );
            })}
          </dl>
        ))}
      </Card>
    </div>
  );
}
