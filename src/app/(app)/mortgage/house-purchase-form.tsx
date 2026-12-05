"use client";

import { useActionState, useState } from "react";
import { saveHousePurchase, type HousePurchaseState } from "@/actions/mortgage";
import { ActionMessage } from "@/components/action-message";
import { Amount } from "@/components/amount";
import { Field, UnitInput } from "@/components/field";
import { HelpPopover } from "@/components/help-popover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { toInputAmount } from "@/lib/format";
import { IMT_YEAR, purchaseTaxes } from "@/lib/house-taxes";
import { YOUNG_SHARES, type HousePurchase } from "@/lib/offer-validation";
import { parseAmount } from "@/lib/validation";

const SHARE_TEXT = { 0: "none", 0.5: "half", 1: "all" } as const;

/**
 * Price, deposit paid, reference Euribor and IMT Jovem, saved with a single button. Under them,
 * the IMT and the stamp duty on the price, worked out while typing.
 */
export function HousePurchaseForm({ initial }: { initial: HousePurchase }) {
  const t = useT();
  const m = t.mortgage;
  const [state, action, saving] = useActionState<HousePurchaseState, FormData>(saveHousePurchase, null);
  const errors = state?.errors ?? {};
  const text = (v: number | null) => (v == null ? "" : toInputAmount(t, v));
  const [price, setPrice] = useState(text(initial.housePrice));
  const [share, setShare] = useState(String(initial.youngBuyerShare));
  const invalid = (key: keyof HousePurchase) => ({
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  const priceValue = parseAmount(price);
  const taxes = priceValue != null && priceValue > 0 ? purchaseTaxes(priceValue, Number(share)) : null;

  return (
    <Card className="p-4">
      <form action={action} className="grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="housePrice" label={m.housePrice} error={errors.housePrice}>
            <UnitInput
              id="housePrice"
              name="housePrice"
              unit="€"
              value={price}
              onChange={(ev) => setPrice(ev.target.value)}
              placeholder="0"
              {...invalid("housePrice")}
            />
          </Field>
          <Field id="depositPaid" label={m.depositPaid} error={errors.depositPaid}>
            <UnitInput id="depositPaid" name="depositPaid" unit="€" defaultValue={text(initial.depositPaid)} placeholder="0" {...invalid("depositPaid")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* The "(i)" sits next to the label, outside it (a button can't be inside a label). */}
          <div className="grid content-start gap-1.5">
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
          <Field id="youngBuyerShare" label={m.youngBuyerShare} hint={m.youngBuyerShareHint}>
            <NativeSelect
              id="youngBuyerShare"
              name="youngBuyerShare"
              value={share}
              onChange={(ev) => setShare(ev.target.value)}
              aria-describedby="youngBuyerShare-hint"
            >
              {YOUNG_SHARES.map((s) => (
                <option key={s} value={String(s)}>
                  {m.youngBuyerShares[SHARE_TEXT[s]]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        {taxes && (
          <section aria-labelledby="purchase-taxes" className="grid gap-1.5 border-t pt-4">
            <h3 id="purchase-taxes" className="text-sm font-medium">
              {m.purchaseTaxes}
            </h3>
            <dl className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3">
                <dt>{m.imt}</dt>
                <dd>
                  <Amount v={taxes.imt} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt>{m.stampDuty}</dt>
                <dd>
                  <Amount v={taxes.stampDuty} />
                </dd>
              </div>
            </dl>
            <p className="text-ink-muted text-sm">{m.taxesNote(IMT_YEAR)}</p>
          </section>
        )}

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
