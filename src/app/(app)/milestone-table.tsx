"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { Amount } from "@/components/amount";
import { Card } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import type { MilestoneCard } from "@/lib/home";
import { cn } from "@/lib/utils";

export interface MilestoneRow {
  key: string;
  title: string;
  /** The date, or "Until March 2027" for the expenses after the last milestone. */
  when: string;
  toPay: number;
  count: number;
  balance: number | null;
  /** P10 of the simulation: 1 path in 10 ends lower (only milestones; null otherwise). */
  worst: number | null;
  tone: MilestoneCard["tone"];
  /** Expenses link to their page; the payments the chosen simulation makes at the deed ("Do crédito", `loan`), to the simulation. */
  items: { id: number; href: string; description: string; amount: number; installment: number; installments: number; loan: boolean }[];
}

/** Colour of a balance: red below zero, amber below the reserve. */
const TONE: Record<MilestoneCard["tone"], string> = { negative: "text-negative", warning: "text-warning", neutral: "" };
const DOT: Record<MilestoneCard["tone"], string> = { negative: "bg-negative", warning: "bg-warning", neutral: "bg-brand" };
/** The timeline rail runs through the middle of the dots (left-4 + half of size-3). */
const RAIL = "bg-line absolute left-[21px] w-0.5";

/**
 * What is paid at each milestone and the balance after it: a timeline down the left of a table,
 * with the labels once at the top and the figures aligned on the right. The expense count opens
 * the expenses under the row.
 */
export function MilestoneTable({ rows, reserve }: { rows: MilestoneRow[]; reserve: number }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const withBalance = rows.some((x) => x.balance != null);
  const columns = withBalance ? 3 : 2;

  return (
    <Card className="overflow-hidden">
      <table className="w-full text-sm">
        <thead className="text-ink-muted">
          <tr className="border-b">
            <th scope="col" className="py-2 pl-10 text-left font-normal">
              <span className="sr-only">{t.home.milestones}</span>
            </th>
            <th scope="col" className={cn("py-2 pl-3 text-right font-normal whitespace-nowrap", !withBalance && "pr-4")}>
              {t.common.toPay}
            </th>
            {withBalance && (
              <th scope="col" className="py-2 pr-4 pl-3 text-right font-normal whitespace-nowrap">
                {t.home.balanceAfter}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => {
            const isOpen = open === x.key;
            const first = i === 0;
            const last = i === rows.length - 1;
            // A step with no date of its own (the expenses after the last milestone) has a hollow dot.
            const dated = x.key !== "after";
            const listId = `milestone-${x.key}`;
            return (
              <Fragment key={x.key}>
                <tr className="align-top">
                  <th scope="row" className="relative py-3 pl-10 text-left font-normal">
                    {!(first && last) && <span className={cn(RAIL, first ? "top-6 bottom-0" : last ? "top-0 h-6" : "inset-y-0")} aria-hidden />}
                    <span
                      className={cn(
                        "ring-card absolute top-[18px] left-4 size-3 rounded-full ring-4",
                        dated ? DOT[x.tone] : "bg-card border-2",
                        !dated && (x.tone === "neutral" ? "border-brand" : x.tone === "warning" ? "border-warning" : "border-negative"),
                      )}
                      aria-hidden
                    />
                    <span className="text-ink block text-base font-medium">{x.title}</span>
                    <span className="text-ink-muted">{x.when}</span>
                  </th>
                  <td className={cn("py-3 pl-3 text-right", !withBalance && "pr-4")}>
                    {x.count > 0 ? (
                      <>
                        <Amount v={x.toPay} whole className="block text-base font-medium" />
                        {/* The hit area grows to 44px without moving the row. */}
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={listId}
                          onClick={() => setOpen(isOpen ? null : x.key)}
                          className={cn(
                            "focus-visible:ring-ring/50 -my-3 inline-flex items-center gap-1 rounded-sm py-3 whitespace-nowrap outline-none hover:underline focus-visible:ring-3",
                            isOpen ? "text-brand" : "text-ink-muted",
                          )}
                        >
                          {isOpen ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                          {t.expenseCount(x.count)}
                        </button>
                      </>
                    ) : (
                      <span className="text-ink-muted">{t.home.nothingToPay}</span>
                    )}
                  </td>
                  {withBalance && (
                    <td className="py-3 pr-4 pl-3 text-right">
                      <Amount v={x.balance} whole private className={cn("block text-base font-medium", TONE[x.tone])} />
                      {/* P10 of the simulation, when it differs from the balance (there are day-to-day flows). */}
                      {x.worst != null && x.worst !== x.balance && (
                        // A short label, so the column stays as narrow as the balance on phones.
                        <span className={cn("block text-xs whitespace-nowrap tabular-nums", x.worst < reserve ? "text-warning" : "text-ink-muted")}>
                          <span aria-hidden>{t.home.worstShort}</span>
                          <span className="sr-only">{t.home.worstCase}</span> <Amount v={x.worst} whole private />
                        </span>
                      )}
                    </td>
                  )}
                </tr>
                {isOpen && (
                  <tr id={listId}>
                    <td colSpan={columns} className="bg-surface-muted/50 relative py-1">
                      {!last && <span className={cn(RAIL, "inset-y-0")} aria-hidden />}
                      <ul>
                        {x.items.map((e) => (
                          <li key={e.id}>
                            <Link
                              href={e.href}
                              className="focus-visible:ring-ring/50 hover:bg-surface-muted flex min-h-11 items-center justify-between gap-3 pr-4 pl-10 outline-none focus-visible:ring-3 focus-visible:ring-inset"
                            >
                              <span className="min-w-0 wrap-break-word">
                                {e.description}
                                {e.installments > 1 && <span className="text-ink-muted"> {t.expenses.installment(e.installment, e.installments)}</span>}
                                {e.loan && <span className="text-ink-muted"> · {t.mortgage.fromLoan}</span>}
                              </span>
                              <Amount v={e.amount} whole />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
