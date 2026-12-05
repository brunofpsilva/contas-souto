// Small pieces for pages that show figures (a simulation, an expense): a line of a sum and a key figure.
import { cn } from "@/lib/utils";

/**
 * A label and its value on one line, the value on the right. `sub` is a second, quieter line under
 * the label. Figures stay on one line; `text` lets a value in words (a payee, a room) wrap.
 */
export function Line({
  label,
  sub,
  text = false,
  className,
  children,
}: {
  label: React.ReactNode;
  sub?: React.ReactNode;
  text?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", className)}>
      <dt className={cn("wrap-break-word", text ? "shrink-0" : "min-w-0")}>
        {label}
        {sub && <span className="text-ink-muted block text-sm">{sub}</span>}
      </dt>
      <dd className={cn("text-right", text ? "min-w-0 wrap-break-word" : "whitespace-nowrap")}>{children}</dd>
    </div>
  );
}

/** A key figure: the label above, the value under it. They come in rows of three. */
export function KeyFigure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5">
      <dt className="text-ink-muted truncate text-sm">{label}</dt>
      <dd className="font-medium whitespace-nowrap">{children}</dd>
    </div>
  );
}
