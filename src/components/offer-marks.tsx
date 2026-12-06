// What marks a simulation in the list and in the comparison: the best one and a warning.
import { Diamond, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** "◆ Melhor": the best simulation by the chosen criterion, in the brand colour (never green). */
export function BestBadge({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="brand">
      <Diamond fill="currentColor" aria-hidden />
      {children}
    </Badge>
  );
}

/** The diamond alone, beside the best value of a row. */
export function BestMark({ className }: { className?: string }) {
  return <Diamond fill="currentColor" className={cn("size-3 shrink-0", className)} aria-hidden />;
}

/** An amber warning: always the icon and the text, never the colour alone. */
export function WarningText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("text-warning flex items-center gap-1.5 text-sm font-medium", className)}>
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      {children}
    </span>
  );
}
