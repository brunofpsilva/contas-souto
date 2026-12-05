"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState } from "react";
import type { OfferFormState } from "@/actions/mortgage";
import { ActionBar } from "@/components/action-bar";
import { Field, SourceLine, UnitInput } from "@/components/field";
import { HelpPopover } from "@/components/help-popover";
import { SegmentedChoice } from "@/components/segmented";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/i18n/client";
import { BANK_MAX, CONDITION_MAX, COST_NAME_MAX, NOTE_MAX, OFFER_ROWS_MAX, RATE_INDEXES, RATE_TYPES, TERM_MAX, type RateType } from "@/lib/domain";
import { euriborOn, type EuriborHistory } from "@/lib/euribor";
import { fieldNumber, formatEuros, formatPercent, monthYear } from "@/lib/format";
import { YOUNG_EXEMPT_UP_TO } from "@/lib/house-taxes";
import { dayOf } from "@/lib/months";
import { resolveOffer, type Figure } from "@/lib/mortgage";
import { offerFigures, RATE_FIELDS, type OfferErrors, type OfferValues } from "@/lib/offer-validation";

/**
 * A mortgage offer, typed by hand (or reviewed, when it came from Claude: `review`, with the
 * sentence each value came from under its field). Only the bank, the
 * amount, the term and the rate (or the installment) are required; the rate fields follow the rate
 * type. What is left empty and can be worked out shows the app's value in its place; the Euribor
 * is the ECB's average of the month before the simulation's date.
 */
export function OfferForm({
  action,
  initial,
  submitText,
  banks,
  history,
  review = false,
  sources = null,
}: {
  action: (previous: OfferFormState, form: FormData) => Promise<OfferFormState>;
  initial: OfferValues;
  submitText: string;
  /** Banks already used, suggested while typing. */
  banks: string[];
  /** The ECB's Euribor by month, for the offers that don't give the one they used. */
  history: EuriborHistory;
  /** A simulation read by Claude, still to confirm. */
  review?: boolean;
  /** Read by Claude: the document's sentence for each field, by the field's name. */
  sources?: Record<string, string> | null;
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
      {review && <Alert variant="warning">{t.mortgage.reviewNotice}</Alert>}
      <p className="text-ink-muted text-sm">{t.mortgage.form.required}</p>
      {v.version && <input type="hidden" name="version" value={v.version} />}
      <OfferFields v={v} errors={state?.errors ?? {}} banks={banks} history={history} sources={review ? (sources ?? {}) : null} />
      <ActionBar>
        <Button type="submit" disabled={saving}>
          {saving ? t.common.saving : submitText}
        </Button>
      </ActionBar>
    </form>
  );
}

/** The fields the app can work out when they are left empty. */
type CalculatedKey = "indexValue" | "spread" | "fixedRate" | "tan" | "installment" | "installmentAfter" | "taeg" | "mtic";

function OfferFields({
  v,
  errors,
  banks,
  history,
  sources,
}: {
  v: OfferValues;
  errors: OfferErrors;
  banks: string[];
  history: EuriborHistory;
  /** Null outside a review. */
  sources: Record<string, string> | null;
}) {
  const t = useT();
  const f = t.mortgage.form;
  const [values, setValues] = useState(v);
  const [rateType, setRateType] = useState<RateType>(RATE_TYPES.find((r) => r === v.rateType) ?? "variable");
  const [costs, setCosts] = useState(v.costs);
  const [conditions, setConditions] = useState(v.conditions);
  const applies = RATE_FIELDS[rateType];

  // The ECB's Euribor for the index on the simulation's date (today when it is empty), as saving does.
  const rateIndex = RATE_INDEXES.find((r) => r === values.rateIndex) ?? "euribor_12m";
  const madeOn = /^\d{4}-\d{2}-\d{2}$/.test(values.receivedOn) ? values.receivedOn : dayOf(new Date());
  const ecb = rateType === "fixed" ? null : euriborOn(history, rateIndex, madeOn);

  // What the app works out from what is typed so far.
  const figures = offerFigures({ ...values, rateType, costs });
  const resolved = figures ? resolveOffer(figures, ecb?.value ?? null) : null;

  const set = (key: keyof OfferValues) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((s) => ({ ...s, [key]: ev.target.value }));

  /**
   * In a review, where the field's value came from: the document's sentence; or, for a field Claude
   * left empty, that it isn't in the document. A value without its sentence gets neither.
   */
  const source = (key: string) => {
    if (!sources) return undefined;
    if (sources[key]) return t.mortgage.inDocument(sources[key]);
    const sent = key === "costs" ? v.costs.length > 0 : key === "conditions" ? v.conditions.length > 0 : String(v[key as keyof OfferValues] ?? "").trim() !== "";
    return sent ? undefined : t.mortgage.notInDocument;
  };

  /** The error of a field and the attributes that tie it (its hint, its source) to the control. */
  const err = (key: string, hasHint = false) => ({
    error: errors[key],
    invalid: {
      "aria-invalid": Boolean(errors[key]),
      "aria-describedby":
        [errors[key] ? `${key}-error` : hasHint ? `${key}-hint` : null, source(key) ? `${key}-source` : null].filter(Boolean).join(" ") || undefined,
    },
  });

  const money = (key: "amount" | "insuranceMonthly" | "otherMonthly", label: string, hint?: string) => {
    const e = err(key, Boolean(hint));
    return (
      <Field id={key} label={label} error={e.error} hint={hint} source={source(key)}>
        <UnitInput id={key} name={key} unit="€" value={values[key]} onChange={set(key)} placeholder={t.expenseForm.amountPlaceholder} {...e.invalid} />
      </Field>
    );
  };

  /**
   * A field the app can work out. Empty, it shows the app's value (in the text colour, not the
   * placeholder's) and says where it comes from; with the bank's value, it warns when the app's
   * differs, with a button that empties it to take the app's.
   */
  const calculated = (key: CalculatedKey, label: string, unit: "€" | "%", why: string) => {
    const figure: Figure | undefined = resolved?.[key];
    const shown = figure?.calculated && figure.value != null ? figure.value : null;
    const expected = values[key].trim() ? figure?.expected : undefined;
    const format = (n: number) => (unit === "€" ? fieldNumber(t, n) : fieldNumber(t, n, 3));
    const hint =
      shown != null ? (
        why
      ) : expected != null ? (
        <>
          <span className="text-warning">{f.differs(unit === "€" ? formatEuros(t, expected) : formatPercent(t, expected))}</span>{" "}
          <button
            type="button"
            className="text-brand focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            onClick={() => {
              setValues((s) => ({ ...s, [key]: "" }));
              document.getElementById(key)?.focus();
            }}
          >
            {f.useApp}
          </button>
        </>
      ) : undefined;
    const e = err(key, hint != null);
    return (
      <Field id={key} label={label} error={e.error} hint={hint} source={source(key)}>
        <UnitInput
          id={key}
          name={key}
          unit={unit}
          value={values[key]}
          onChange={set(key)}
          placeholder={shown != null ? format(shown) : unit === "€" ? t.expenseForm.amountPlaceholder : "0"}
          className={shown != null ? "placeholder:text-ink" : undefined}
          {...e.invalid}
        />
      </Field>
    );
  };

  // How the term reads in years, while typing it in months.
  const termNumber = Number(values.term);
  const termHint =
    values.termUnit === "months" && Number.isInteger(termNumber) && termNumber >= 12 && termNumber <= TERM_MAX ? f.inYears(termNumber) : undefined;
  const termError = err("term", Boolean(termHint));
  const c = f.calculated;
  // The Euribor of a variable rate comes from the TAN and the spread when both are typed.
  const indexWhy = rateType === "variable" && values.tan.trim() && values.spread.trim() ? c.indexFromTan : ecb ? c.indexReference(monthYear(t, ecb.month)) : "";

  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="bank" label={f.bank} error={err("bank").error} source={source("bank")}>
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
        <Field id="receivedOn" label={f.receivedOn} error={err("receivedOn").error} source={source("receivedOn")}>
          <Input
            id="receivedOn"
            name="receivedOn"
            type="date"
            value={values.receivedOn}
            onChange={set("receivedOn")}
            min="2000-01-01"
            max="2100-12-31"
            {...err("receivedOn").invalid}
          />
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {money("amount", f.amount)}
        <Field id="term" label={f.term} error={termError.error} hint={termHint} source={source("term")}>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <Input
              id="term"
              name="term"
              inputMode="numeric"
              autoComplete="off"
              value={values.term}
              onChange={set("term")}
              className="tabular-nums"
              {...termError.invalid}
            />
            <NativeSelect name="termUnit" aria-label={f.termUnit} value={values.termUnit === "months" ? "months" : "years"} onChange={set("termUnit")}>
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
      {source("rateType") && <SourceLine>{source("rateType")}</SourceLine>}

      {applies.fixed && (
        <div className="grid gap-5 sm:grid-cols-2">
          {calculated("fixedRate", f.fixedRate, "%", c.fixedRate)}
          {applies.years && (
            <Field id="fixedYears" label={f.fixedYears} error={err("fixedYears").error} source={source("fixedYears")}>
              <Input
                id="fixedYears"
                name="fixedYears"
                inputMode="numeric"
                autoComplete="off"
                value={values.fixedYears}
                onChange={set("fixedYears")}
                className="tabular-nums"
                {...err("fixedYears").invalid}
              />
            </Field>
          )}
        </div>
      )}
      {applies.index && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="rateIndex" label={f.rateIndex} source={source("rateIndex")}>
            <NativeSelect id="rateIndex" name="rateIndex" value={rateIndex} onChange={set("rateIndex")} aria-describedby={source("rateIndex") ? "rateIndex-source" : undefined}>
              {RATE_INDEXES.map((r) => (
                <option key={r} value={r}>
                  {t.mortgage.rateIndexes[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {calculated("indexValue", f.indexValue, "%", indexWhy)}
          {calculated("spread", f.spread, "%", c.spread)}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        {calculated("tan", f.tan, "%", rateType === "variable" ? c.tanVariable : c.tanFixed)}
        {calculated("installment", rateType === "mixed" ? f.installmentFixed : f.installment, "€", c.installment)}
      </div>
      {rateType === "mixed" && <div className="grid gap-5 sm:grid-cols-2">{calculated("installmentAfter", f.installmentAfter, "€", c.installmentAfter)}</div>}

      <div className="grid gap-5 sm:grid-cols-2">
        {money("insuranceMonthly", f.insuranceMonthly)}
        {money("otherMonthly", f.otherMonthly, f.otherMonthlyHint)}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {calculated("taeg", f.taeg, "%", c.taeg)}
        {calculated("mtic", f.mtic, "€", c.mtic)}
      </div>

      <Field id="validUntil" label={f.validUntil} error={err("validUntil").error} source={source("validUntil")} className="sm:max-w-[calc(50%-0.625rem)]">
        <Input id="validUntil" name="validUntil" type="date" defaultValue={v.validUntil} min="2020-01-01" max="2100-12-31" {...err("validUntil").invalid} />
      </Field>

      {/* Costs at the deed: a name and an amount per row. The "(i)" sits on the legend's line, outside it
          (inside, its name would join the group's); floated, the legend is inside the box and they line up. */}
      <fieldset className="relative grid min-w-0 gap-2">
        <legend className="float-left text-sm leading-none font-medium">{f.upfrontCosts}</legend>
        <HelpPopover label={f.upfrontCostsHelpLabel} className="absolute -top-[15px] -right-3">
          {f.upfrontCostsHelp(formatEuros(t, YOUNG_EXEMPT_UP_TO, { whole: true }))}
        </HelpPopover>
        {/* The stamp duty on the loan, worked out by the app unless a row already has it. */}
        {resolved?.loanStampDuty != null && (
          <div className="grid gap-1">
            <div className="grid min-h-11 grid-cols-[1fr_8rem_2.75rem] items-center gap-2">
              <span className="px-3">{f.loanStampDuty}</span>
              <span className="pr-3 text-right tabular-nums">{formatEuros(t, resolved.loanStampDuty)}</span>
            </div>
            <p className="text-ink-muted px-3 text-sm">{f.loanStampDutyHint}</p>
          </div>
        )}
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
        {source("costs") && <SourceLine>{source("costs")}</SourceLine>}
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
        {source("conditions") && <SourceLine>{source("conditions")}</SourceLine>}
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
