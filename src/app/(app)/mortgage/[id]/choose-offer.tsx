"use client";

import { useState, useTransition } from "react";
import { chooseOffer, stopUsingOffer } from "@/actions/mortgage";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/**
 * "Escolher simulação", or "Deixar de usar na previsão" on the chosen one. The page reloads with
 * the forecast that follows; only a failure stays here.
 */
export function ChooseOffer({ id, chosen }: { id: number; chosen: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        type="button"
        variant={chosen ? "outline" : "default"}
        disabled={pending}
        className="max-sm:w-full"
        onClick={() =>
          start(async () => {
            const r = await (chosen ? stopUsingOffer(id) : chooseOffer(id));
            setError(r.ok ? null : r.message);
          })
        }
      >
        {pending ? t.common.saving : chosen ? t.mortgage.stopUsing : t.mortgage.choose}
      </Button>
      {error && (
        <p role="alert" className="text-negative text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
