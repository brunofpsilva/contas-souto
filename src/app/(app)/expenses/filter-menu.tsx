"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Button that opens a list of choices for one filter (month, milestone or room). Each tick changes
 * the address at once, with the menu still open, so several can be picked in a row.
 */
export function FilterMenu({
  name,
  label,
  base,
  options,
  selected,
}: {
  /** Address parameter (?room=…). */
  name: string;
  label: string;
  /** The rest of the address (the other filters), without this one. */
  base: string;
  options: { value: string; text: string; count: number }[];
  selected: string[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Ticks show right away; the list catches up when the page arrives.
  const [checked, toggle] = useOptimistic(selected, (cur: string[], v: string) =>
    cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v],
  );

  const pick = (v: string) =>
    startTransition(() => {
      const next = checked.includes(v) ? checked.filter((x) => x !== v) : [...checked, v];
      toggle(v);
      const q = new URLSearchParams(base);
      for (const o of options) if (next.includes(o.value)) q.append(name, o.value);
      router.push(q.size ? `/expenses?${q}` : "/expenses", { scroll: false });
    });

  // The chip says what is chosen (as in Gmail's search chips): "Kitchen", "Kitchen +1".
  const chosen = options.filter((o) => checked.includes(o.value));
  const summary = chosen.length === 0 ? label : chosen.length === 1 ? chosen[0].text : `${chosen[0].text} +${chosen.length - 1}`;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={chosen.length > 0 ? `${label}: ${chosen.map((o) => o.text).join(", ")}` : label}
        className="group flex h-11 min-w-0 cursor-pointer items-center outline-none"
      >
        <span
          className={cn(
            "group-focus-visible:ring-ring/50 flex h-9 min-w-0 items-center gap-1 rounded-full border pr-2.5 pl-3.5 text-sm font-medium transition-colors group-focus-visible:ring-3",
            chosen.length > 0
              ? "bg-brand-muted text-brand border-transparent"
              : "border-line-strong bg-surface text-ink group-hover:bg-surface-muted group-aria-expanded:bg-surface-muted",
          )}
        >
          <span className="max-w-40 truncate">{summary}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 opacity-70 transition-transform group-aria-expanded:rotate-180" />
        </span>
      </PopoverTrigger>
      <PopoverContent className="max-h-[60vh] overflow-y-auto p-1">
        <fieldset>
          <legend className="sr-only">{label}</legend>
          {options.map((o) => (
            <label key={o.value} className="hover:bg-surface-muted flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3">
              <Checkbox checked={checked.includes(o.value)} onCheckedChange={() => pick(o.value)} />
              <span className="min-w-0 flex-1 wrap-break-word">{o.text}</span>
              <span className="text-ink-muted tabular-nums">{o.count}</span>
            </label>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}
