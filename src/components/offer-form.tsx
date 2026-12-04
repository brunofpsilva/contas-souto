"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState } from "react";
import type { OfferFormState } from "@/actions/mortgage";
import { ActionBar } from "@/components/action-bar";
import { Field, UnitInput } from "@/components/field";
import { SegmentedChoice } from "@/components/segmented";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/i18n/client";
import { BANK_MAX, CONDITION_MAX, COST_NAME_MAX, NOTE_MAX, OFFER_PHASES, OFFER_ROWS_MAX, RATE_INDEXES, RATE_TYPES, TERM_MAX, type RateType } from "@/lib/domain";
import { RATE_FIELDS, type OfferErrors, type OfferValues } from "@/lib/offer-validation";

/**
 * A mortgage offer, typed by hand (or reviewed, when it came from Claude). Only the bank, the
 * amount, the term and the installment are required; the rate fields follow the rate type.
 */
export function OfferForm({
  action,
  initial,
  submitText,
  banks,
}: {
  action: (previous: OfferFormState, form: FormData) => Promise<OfferFormState>;
  initial: OfferValues;
  submitText: string;
  /** Banks already used, suggested while typing. */
  banks: string[];
}) {
  const t = useT();
  const [state, submit, saving] = useActionState(action, null);
  const v = state?.values ?? initial;
  // After a submission with errors, mount the fields again with what was typed.
  const key = state ? JSON.stringify(state.values) : "initial";

  return (
    <form action={submit} className="grid max-w-xl gap-5" noValidate key={key}>
      {state?.message && (
        <Alert variant="negative" role="alert">
          {state.message}
        </Alert>
      )}
      <p className="text-ink-muted text-sm">{t.mortgage.form.required}</p>
      {v.version && <input type="hidden" name="version" value={v.version} />}
      <OfferFields v={v} errors={state?.errors ?? {}} banks={banks} />
      <ActionBar>
        <Button type="submit" disabled={saving}>
          {saving ? t.common.saving : submitText}
        </Button>
      </ActionBar>
    </form>
  );
}

function OfferFields({ v, errors, banks }: { v: OfferValues; errors: OfferErrors; banks: string[] }) {
  const t = useT();
  const f = t.mortgage.form;
  const [rateType, setRateType] = useState<RateType>(RATE_TYPES.find((r) => r === v.rateType) ?? "variable");
  const [term, setTerm] = useState(v.term);
  const [termUnit, setTermUnit] = useState(v.termUnit === "months" ? "months" : "years");
  const [costs, setCosts] = useState(v.costs);
  const [conditions, setConditions] = useState(v.conditions);
  const applies = RATE_FIELDS[rateType];

  /** The error of a field and the attributes that tie it to the control. */
  const err = (key: string) => ({
    error: errors[key],
    invalid: { "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${key}-error` : undefined },
  });

  const money = (key: keyof OfferValues & string, label: string, hint?: string) => {
    const e = err(key);
    return (
      <Field id={key} label={label} error={e.error} hint={hint}>
        <UnitInput id={key} name={key} unit="€" defaultValue={String(v[key])} placeholder={t.expenseForm.amountPlaceholder} {...e.invalid} />
      </Field>
    );
  };
  const percent = (key: keyof OfferValues & string, label: string) => {
    const e = err(key);
    return (
      <Field id={key} label={label} error={e.error}>
        <UnitInput id={key} name={key} unit="%" defaultValue={String(v[key])} placeholder="0" {...e.invalid} />
      </Field>
    );
  };

  // How the term reads in years, while typing it in months.
  const termNumber = Number(term);
  const termHint =
    termUnit === "months" && Number.isInteger(termNumber) && termNumber >= 12 && termNumber <= TERM_MAX ? f.inYears(termNumber) : undefined;
  const termError = err("term");

  return (
    <>
      <Field id="bank" label={f.bank} error={err("bank").error}>
        <Input
          id="bank"
          name="bank"
          list="banks"
          defaultValue={v.bank}
          maxLength={BANK_MAX}
          autoComplete="off"
          autoCapitalize="words"
          autoFocus={!v.bank}
          enterKeyHint="next"
          {...err("bank").invalid}
        />
        <datalist id="banks">
          {banks.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </Field>

      <SegmentedChoice name="phase" label={f.phase} value={v.phase} options={OFFER_PHASES.map((p) => ({ value: p, text: t.mortgage.phases[p] }))} />

      <div className="grid gap-5 sm:grid-cols-2">
        {money("amount", f.amount)}
        <Field id="term" label={f.term} error={termError.error} hint={termHint}>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <Input
              id="term"
              name="term"
              inputMode="numeric"
              autoComplete="off"
              value={term}
              onChange={(ev) => setTerm(ev.target.value)}
              className="tabular-nums"
              {...termError.invalid}
            />
            <NativeSelect name="termUnit" aria-label={f.termUnit} value={termUnit} onChange={(ev) => setTermUnit(ev.target.value)}>
              <option value="years">{f.years}</option>
              <option value="months">{f.months}</option>
            </NativeSelect>
          </div>
        </Field>
      </div>

      <SegmentedChoice
        name="rateType"
        label={f.rateType}
        value={rateType}
        onChange={(r) => setRateType(r as RateType)}
        options={RATE_TYPES.map((r) => ({ value: r, text: t.mortgage.rateTypes[r] }))}
      />

      {applies.index && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="rateIndex" label={f.rateIndex}>
            <NativeSelect id="rateIndex" name="rateIndex" defaultValue={v.rateIndex || "euribor_12m"}>
              {RATE_INDEXES.map((r) => (
                <option key={r} value={r}>
                  {t.mortgage.rateIndexes[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {percent("indexValue", f.indexValue)}
          {percent("spread", f.spread)}
        </div>
      )}
      {applies.fixed && (
        <div className="grid gap-5 sm:grid-cols-2">
          {percent("fixedRate", f.fixedRate)}
          {applies.years && (
            <Field id="fixedYears" label={f.fixedYears} error={err("fixedYears").error}>
              <Input
                id="fixedYears"
                name="fixedYears"
                inputMode="numeric"
                autoComplete="off"
                defaultValue={v.fixedYears}
                className="tabular-nums"
                {...err("fixedYears").invalid}
              />
            </Field>
          )}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        {percent("tan", f.tan)}
        {percent("taeg", f.taeg)}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {money("installment", rateType === "mixed" ? f.installmentFixed : f.installment)}
        {rateType === "mixed" && money("installmentAfter", f.installmentAfter)}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {money("insuranceMonthly", f.insuranceMonthly)}
        {money("otherMonthly", f.otherMonthly, f.otherMonthlyHint)}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {money("mtic", f.mtic)}
        <Field id="validUntil" label={f.validUntil} error={err("validUntil").error}>
          <Input id="validUntil" name="validUntil" type="date" defaultValue={v.validUntil} min="2020-01-01" max="2100-12-31" {...err("validUntil").invalid} />
        </Field>
      </div>

      {/* Costs at the deed: a name and an amount per row. */}
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-1.5 text-sm leading-none font-medium">{f.upfrontCosts}</legend>
        {costs.map((c, i) => (
          <div key={i} className="grid gap-1">
            <div className="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
              <Input
                name={`cost.${i}.name`}
                aria-label={`${f.costName} ${i + 1}`}
                value={c.name}
                onChange={(ev) => setCosts(costs.map((x, k) => (k === i ? { ...x, name: ev.target.value } : x)))}
                maxLength={COST_NAME_MAX}
                placeholder={f.costPlaceholder}
                autoCapitalize="sentences"
                aria-invalid={Boolean(errors[`cost.${i}`])}
                aria-describedby={errors[`cost.${i}`] ? `cost-${i}-error` : undefined}
              />
              <UnitInput
                name={`cost.${i}.amount`}
                aria-label={`${f.costAmount} ${i + 1}`}
                unit="€"
                value={c.amount}
                onChange={(ev) => setCosts(costs.map((x, k) => (k === i ? { ...x, amount: ev.target.value } : x)))}
                placeholder={t.expenseForm.amountPlaceholder}
                aria-invalid={Boolean(errors[`cost.${i}`])}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={f.removeCost(i + 1)} onClick={() => setCosts(costs.filter((_, k) => k !== i))}>
                <X aria-hidden />
              </Button>
            </div>
            {errors[`cost.${i}`] && (
              <p id={`cost-${i}-error`} className="text-negative text-sm">
                {errors[`cost.${i}`]}
              </p>
            )}
          </div>
        ))}
        {errors.costs && <p className="text-negative text-sm">{errors.costs}</p>}
        {costs.length < OFFER_ROWS_MAX && (
          <Button type="button" variant="ghost" className="text-brand -ml-4 justify-self-start" onClick={() => setCosts([...costs, { name: "", amount: "" }])}>
            <Plus aria-hidden />
            {f.addCost}
          </Button>
        )}
      </fieldset>

      {/* What the bank asks for, one per row. */}
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-1.5 text-sm leading-none font-medium">{f.conditions}</legend>
        {conditions.map((c, i) => (
          <div key={i} className="grid gap-1">
            <div className="grid grid-cols-[1fr_auto] items-start gap-2">
              <Input
                name={`condition.${i}`}
                aria-label={`${f.conditions} ${i + 1}`}
                value={c}
                onChange={(ev) => setConditions(conditions.map((x, k) => (k === i ? ev.target.value : x)))}
                maxLength={CONDITION_MAX}
                placeholder={f.conditionPlaceholder}
                autoCapitalize="sentences"
                aria-invalid={Boolean(errors[`condition.${i}`])}
                aria-describedby={errors[`condition.${i}`] ? `condition-${i}-error` : undefined}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={f.removeCondition(i + 1)}
                onClick={() => setConditions(conditions.filter((_, k) => k !== i))}
              >
                <X aria-hidden />
              </Button>
            </div>
            {errors[`condition.${i}`] && (
              <p id={`condition-${i}-error`} className="text-negative text-sm">
                {errors[`condition.${i}`]}
              </p>
            )}
          </div>
        ))}
        {errors.conditions && <p className="text-negative text-sm">{errors.conditions}</p>}
        {conditions.length < OFFER_ROWS_MAX && (
          <Button type="button" variant="ghost" className="text-brand -ml-4 justify-self-start" onClick={() => setConditions([...conditions, ""])}>
            <Plus aria-hidden />
            {f.addCondition}
          </Button>
        )}
      </fieldset>

      <Field id="note" label={f.note} error={err("note").error}>
        <Textarea id="note" name="note" defaultValue={v.note} maxLength={NOTE_MAX} rows={2} autoCapitalize="sentences" {...err("note").invalid} />
      </Field>
    </>
  );
}
