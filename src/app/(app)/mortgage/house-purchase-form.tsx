"use client";

import { useActionState, useState } from "react";
import { saveHousePurchase, type HousePurchaseState } from "@/actions/mortgage";
import { ActionMessage } from "@/components/action-message";
import { Amount } from "@/components/amount";
import { Field, UnitInput } from "@/components/field";
import { HelpPopover } from "@/components/help-popover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { fieldNumber, formatEuros, toInputAmount } from "@/lib/format";
import { CASA_PRONTA_WITH_LOAN, deedCosts, IMT_YEAR, purchaseTaxes } from "@/lib/house-taxes";
import { YOUNG_SHARES, type HousePurchase } from "@/lib/offer-validation";
import { parseAmount } from "@/lib/validation";

const SHARE_TEXT = { 0: "none", 0.5: "half", 1: "all" } as const;

/**
 * Price, deposit paid, IMT Jovem and the deed, saved with a single button. Under them, what the
 * purchase costs apart from the loan (IMT, stamp duty, deed and registrations), worked out while
 * typing. The deed, left empty, is the Casa Pronta price.
 */
export function HousePurchaseForm({ initial }: { initial: HousePurchase }) {
  const t = useT();
  const m = t.mortgage;
  const [state, action, saving] = useActionState<HousePurchaseState, FormData>(saveHousePurchase, null);
  const errors = state?.errors ?? {};
  const text = (v: number | null) => (v == null ? "" : toInputAmount(t, v));
  const [price, setPrice] = useState(text(initial.housePrice));
  const [share, setShare] = useState(String(initial.youngBuyerShare));
  const [deed, setDeed] = useState(text(initial.deedCosts));
  const invalid = (key: keyof HousePurchase) => ({
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  const priceValue = parseAmount(price);
  const taxes = priceValue != null && priceValue > 0 ? purchaseTaxes(priceValue, Number(share)) : null;
  // The deed: what is typed (a notary, the bank) or, left empty, the Casa Pronta price.
  const casaPronta = deedCosts(priceValue ?? 0, Number(share));
  const typedDeed = parseAmount(deed);
  const deedValue = deed.trim() && typedDeed != null && typedDeed >= 0 ? typedDeed : casaPronta.total;
  const deedHelp = m.deedCostsHelp(
    formatEuros(t, CASA_PRONTA_WITH_LOAN, { whole: true }),
    casaPronta.youngDiscount ? formatEuros(t, casaPronta.youngDiscount, { whole: true }) : null,
  );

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
          <Field id="youngBuyerShare" label={m.youngBuyerShare} help={{ label: m.youngBuyerShareHelpLabel, content: m.youngBuyerShareHelp }}>
            <NativeSelect
              id="youngBuyerShare"
              name="youngBuyerShare"
              value={share}
              onChange={(ev) => setShare(ev.target.value)}
            >
              {YOUNG_SHARES.map((s) => (
                <option key={s} value={String(s)}>
                  {m.youngBuyerShares[SHARE_TEXT[s]]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="deedCosts" label={m.deedCosts} error={errors.deedCosts} help={{ label: m.deedCostsHelpLabel, content: deedHelp }}>
            <UnitInput
              id="deedCosts"
              name="deedCosts"
              unit="€"
              value={deed}
              onChange={(ev) => setDeed(ev.target.value)}
              placeholder={fieldNumber(t, casaPronta.total)}
              className="placeholder:text-ink"
              aria-invalid={Boolean(errors.deedCosts)}
              aria-describedby={errors.deedCosts ? "deedCosts-error" : undefined}
            />
          </Field>
        </div>

        {taxes && (
          <section aria-labelledby="purchase-costs" className="grid gap-1.5 border-t pt-4">
            <div className="-my-2 flex items-center justify-between">
              <h3 id="purchase-costs" className="text-sm font-medium">
                {m.purchaseCosts}
              </h3>
              <HelpPopover label={m.purchaseCostsHelpLabel} className="-mr-3">
                {m.taxesNote(IMT_YEAR)}
              </HelpPopover>
            </div>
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
              <div className="flex items-baseline justify-between gap-3">
                <dt>{m.deedCosts}</dt>
                <dd>
                  <Amount v={deedValue} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 font-medium">
                <dt>{m.purchaseTotal}</dt>
                <dd>
                  <Amount v={Math.round((taxes.imt + taxes.stampDuty + deedValue) * 100) / 100} />
                </dd>
              </div>
            </dl>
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
