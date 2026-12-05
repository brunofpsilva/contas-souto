import { HelpPopover } from "@/components/help-popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * A form field: label, the control, and the error under it (linked by `${id}-error`; the hint by
 * `${id}-hint`; the source by `${id}-source`).
 */
export function Field({
  id,
  labelFor = id,
  label,
  error,
  hint,
  source,
  help,
  className,
  children,
}: {
  id: string;
  /** The control the label names; null when there is none. */
  labelFor?: string | null;
  label: React.ReactNode;
  error?: string;
  /** One line under the control, only when it avoids a mistake. */
  hint?: React.ReactNode;
  /** Where the value came from, when a document was read for it (a simulation read by Claude). */
  source?: React.ReactNode;
  /** An explanation behind an "(i)" next to the label, for whoever asks (`label` names the button). */
  help?: { label: string; content: React.ReactNode };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      {help ? (
        // The "(i)" sits next to the label, outside it (a button can't be inside a label).
        <div className="-my-2 flex items-center justify-between">
          <Label htmlFor={labelFor ?? undefined}>{label}</Label>
          <HelpPopover label={help.label} className="-mr-3">
            {help.content}
          </HelpPopover>
        </div>
      ) : (
        <Label htmlFor={labelFor ?? undefined}>{label}</Label>
      )}
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-ink-muted text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-negative text-sm">
          {error}
        </p>
      )}
      {source && <SourceLine id={`${id}-source`}>{source}</SourceLine>}
    </div>
  );
}

/** Where a value came from: the document's own words, or that it isn't there. */
export function SourceLine({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-ink-muted border-line border-l-2 pl-2 text-sm wrap-break-word">
      {children}
    </p>
  );
}

/** A number field with its unit inside, on the right ("€", "%"). */
export function UnitInput({ unit, className, ...props }: React.ComponentProps<typeof Input> & { unit: string }) {
  return (
    <div className="relative">
      <Input inputMode="decimal" autoComplete="off" className={cn("pr-8 tabular-nums", className)} {...props} />
      <span className="text-ink-muted pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">{unit}</span>
    </div>
  );
}
