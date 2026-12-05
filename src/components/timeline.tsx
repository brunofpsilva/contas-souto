import { cn } from "@/lib/utils";

/** Steps down a line of dots: the stretches of a mortgage's rate, the payments of an expense. */
export function Timeline({ label, className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <ol aria-label={label} className={cn("grid", className)}>
      {children}
    </ol>
  );
}

/**
 * One step. The dot takes a chart colour: the darker tone for what is fixed or already paid, the
 * lighter one for what is variable or still to pay (the same two as the bars).
 */
export function TimelineItem({ dot, children }: { dot: "dark" | "light"; children: React.ReactNode }) {
  return (
    <li className="group relative grid gap-0.5 pb-5 pl-6 last:pb-0">
      <span className={cn("absolute top-1.5 left-0 size-3 rounded-full", dot === "dark" ? "bg-chart-paid" : "bg-chart-unpaid")} aria-hidden />
      <span className="bg-line absolute top-5 bottom-0 left-[5px] w-0.5 group-last:hidden" aria-hidden />
      {children}
    </li>
  );
}
