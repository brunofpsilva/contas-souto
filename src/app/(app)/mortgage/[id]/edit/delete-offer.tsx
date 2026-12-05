"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteOffer } from "@/actions/mortgage";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/** "Delete offer", with confirmation. If it works, the action goes back to the list. */
export function DeleteOffer({ id, bank }: { id: number; bank: string }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid justify-items-start gap-1">
      <ConfirmDialog
        title={t.mortgage.deleteConfirm(bank)}
        confirmText={t.mortgage.delete}
        onConfirm={async () => {
          const r = await deleteOffer(id);
          if (r && !r.ok) setError(r.message);
        }}
      >
        <Button type="button" variant="ghost" className="text-negative -ml-4">
          <Trash2 aria-hidden />
          {t.mortgage.delete}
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
