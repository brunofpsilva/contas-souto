"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/i18n/client";
import type { PaymentView } from "@/lib/data";
import { milestoneOf } from "@/lib/forecast";
import { longMonth, shortDate } from "@/lib/format";
import { milestoneDate, type MilestoneDates } from "@/lib/milestones";
import { cn } from "@/lib/utils";

/**
 * An expense in a list. The whole row opens the expense; marking it as paid is done there, on
 * purpose, so it can't happen by accident while scrolling.
 */
export function ExpenseRow({ e, dates }: { e: PaymentView & { overdue: boolean }; dates: MilestoneDates }) {
  const t = useT();
  const paid = e.status === "paid";
  const milestone = milestoneOf(e);
  const date = milestone ? milestoneDate(milestone, dates) : null;
  // The month is already in the group title; a room named like the category ("Cozinha · Cozinha") shows once.
  const details = [...new Set([e.payee, t.categories[e.category], e.room].filter(Boolean))];
  if (e.installments > 1) details.unshift(t.expenses.installment(e.installment, e.installments));

  return (
    <li>
      <Link
        href={`/expenses/${e.expenseId}/edit`}
        className="focus-visible:ring-ring/50 hover:bg-surface-muted/50 flex min-h-14 min-w-0 items-center gap-3 px-4 py-2 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset"
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className={cn("font-medium wrap-break-word", paid && "text-ink-muted")}>{e.description}</span>
          <span className="text-ink-muted flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
            {e.overdue && (
              <Badge variant="warning">
                <TriangleAlert aria-hidden />
                {t.expenses.overdue(longMonth(t, e.month))}
              </Badge>
            )}
            {milestone && (
              <Badge>
                {t.milestones[milestone].title}
                {date ? ` · ${shortDate(t, date)}` : ""}
              </Badge>
            )}
            {paid && <Badge variant="outline">{t.expenses.paidBadge}</Badge>}
            {details.length > 0 && <span className="wrap-break-word">{details.join(" · ")}</span>}
          </span>
        </span>
        {/* In installments, the whole expense goes under this payment, smaller (as in pay-later apps). */}
        <span className="grid shrink-0 justify-items-end">
          <Amount v={e.amount} className={cn("font-medium", paid && "text-ink-muted")} />
          {e.installments > 1 && (
            <span className="text-ink-muted text-sm whitespace-nowrap">
              {t.expenses.ofTotal} <Amount v={e.total} />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
