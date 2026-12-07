"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { undoClaudeEdit } from "@/actions/mortgage";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/**
 * Claude's latest change, while it can still be undone: the fields it changed and "Desfazer
 * alteração", with confirmation. The page reloads with the values before; only a failure stays here.
 */
export function UndoClaudeEdit({ revisionId, changed, chosen }: { revisionId: number; changed: string[]; chosen: boolean }) {
  const t = useT();
  const m = t.mortgage;
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid justify-items-start gap-1">
      {changed.length > 0 && <p className="text-ink-muted text-xs">{m.changedFields(changed.map((f) => m.fieldNames[f as keyof typeof m.fieldNames]).join(", "))}</p>}
      <ConfirmDialog
        title={m.undoConfirm}
        description={m.undoDescription(chosen)}
        confirmText={m.undoEdit}
        pendingText={m.undoing}
        onConfirm={async () => {
          const r = await undoClaudeEdit(revisionId);
          setError(r.ok ? null : r.message);
        }}
      >
        <Button type="button" variant="ghost" className="-ml-4">
          <Undo2 aria-hidden />
          {m.undoEdit}
        </Button>
      </ConfirmDialog>
      {error && (
        <p role="alert" className="text-negative text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
