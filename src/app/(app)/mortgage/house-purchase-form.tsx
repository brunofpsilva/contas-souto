"use client";

import { useActionState } from "react";
import { saveHousePurchase, type HousePurchaseState } from "@/actions/mortgage";
import { ActionMessage } from "@/components/action-message";
import { Field, UnitInput } from "@/components/field";
import { HelpPopover } from "@/components/help-popover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/client";
import { toInputAmount } from "@/lib/format";
import type { HousePurchase } from "@/lib/offer-validation";

/** Price, deposit paid and reference Euribor, saved with a single button. */
export function HousePurchaseForm({ initial }: { initial: HousePurchase }) {
  const t = useT();
  const m = t.mortgage;
  const [state, action, saving] = useActionState<HousePurchaseState, FormData>(saveHousePurchase, null);
  const errors = state?.errors ?? {};
  const text = (v: number | null) => (v == null ? "" : toInputAmount(t, v));
  const invalid = (key: keyof HousePurchase) => ({
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  return (
    <Card className="p-4">
      <form action={action} className="grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="housePrice" label={m.housePrice} error={errors.housePrice}>
            <UnitInput id="housePrice" name="housePrice" unit="€" defaultValue={text(initial.housePrice)} placeholder="0" {...invalid("housePrice")} />
          </Field>
          <Field id="depositPaid" label={m.depositPaid} error={errors.depositPaid}>
            <UnitInput id="depositPaid" name="depositPaid" unit="€" defaultValue={text(initial.depositPaid)} placeholder="0" {...invalid("depositPaid")} />
          </Field>
        </div>
        {/* The "(i)" sits next to the label, outside it (a button can't be inside a label). */}
        <div className="grid gap-1.5 sm:max-w-[calc(50%-0.5rem)]">
          <div className="-my-2 flex items-center justify-between">
            <Label htmlFor="referenceEuribor">{m.referenceEuribor}</Label>
            <HelpPopover label={m.referenceEuriborHelpLabel} className="-mr-3">
              {m.referenceEuriborHelp}
            </HelpPopover>
          </div>
          <UnitInput
            id="referenceEuribor"
            name="referenceEuribor"
            unit="%"
            defaultValue={text(initial.referenceEuribor)}
            placeholder="0"
            {...invalid("referenceEuribor")}
          />
          {errors.referenceEuribor && (
            <p id="referenceEuribor-error" className="text-negative text-sm">
              {errors.referenceEuribor}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="submit" className="max-sm:w-full" disabled={saving}>
            {saving ? t.common.saving : t.common.save}
          </Button>
          {state?.message && <ActionMessage state={{ ok: state.ok, message: state.message }} />}
        </div>
      </form>
    </Card>
  );
}
