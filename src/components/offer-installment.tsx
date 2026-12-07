"use client";

import { Plus, X } from "lucide-react";
import { Field, SourceLine, UnitInput } from "@/components/field";
import { HelpPopover } from "@/components/help-popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/i18n/client";
import { OFFER_ROWS_MAX, PERIOD_LABEL_MAX } from "@/lib/domain";
import { fieldNumber, formatEuros } from "@/lib/format";
import type { Figure, ResolvedOffer } from "@/lib/mortgage";
import { planSteps } from "@/lib/mortgage-plan";
import type { CreditValues, DiscountValues, OfferErrors, OfferValues, PeriodValues } from "@/lib/offer-validation";

export const EMPTY_PERIOD: PeriodValues = { from: "", to: "", rate: "", amount: "", label: "" };
const EMPTY_DISCOUNT: DiscountValues = { from: "", to: "", amount: "", rateDiscount: "", label: "" };
const EMPTY_CREDIT: CreditValues = { from: "", to: "", amount: "", label: "" };

type Rows<T> = { rows: T[]; set: (rows: T[]) => void };

/**
 * The installment month by month in the offer's form: its periods (each with the months, the TAN
 * and the installment, the app's in their place when left empty), the campaigns that lower it, what
 * the bank pays back, the clawback and, once there is more than one, what is paid in each stretch.
 * The rows' fields are "period.N.from" and the like (readOfferForm).
 */
export function InstallmentRows({
  periods,
  onPeriod,
  addPeriod,
  removePeriod,
  discounts,
  credits,
  clawback,
  resolved,
  ownPeriods,
  errors,
  source,
}: {
  periods: PeriodValues[];
  /** A change to row `i`; a change to its months stops the periods following the term. */
  onPeriod: (i: number, patch: Partial<PeriodValues>) => void;
  addPeriod: () => void;
  removePeriod: (i: number) => void;
  discounts: Rows<DiscountValues>;
  credits: Rows<CreditValues>;
  clawback: Pick<OfferValues, "clawbackUntil" | "clawbackText">;
  /** The app's figures for what is typed. */
  resolved: ResolvedOffer | null;
  /** Whether `resolved` has the rows' periods (they cover the term), so each row can show the app's. */
  ownPeriods: boolean;
  errors: OfferErrors;
  /** In a review, the document's sentence for a field or a row ("periods", "periods.0"). */
  source: (key: string) => string | undefined;
}) {
  const t = useT();
  const m = t.mortgage;
  const f = m.form;

  /** The app's value as the placeholder when empty; with the bank's, a warning when the app's differs. */
  const app = (figure: Figure | undefined, typed: string, unit: "€" | "%") => {
    const format = (n: number) => (unit === "€" ? fieldNumber(t, n) : fieldNumber(t, n, 3));
    return {
      placeholder: figure?.calculated && figure.value != null ? format(figure.value) : unit === "€" ? t.expenseForm.amountPlaceholder : "0",
      className: figure?.calculated && figure.value != null ? "placeholder:text-ink" : undefined,
      differs: typed.trim() && figure?.expected != null ? f.differs(unit === "€" ? formatEuros(t, figure.expected) : `${fieldNumber(t, figure.expected, 3)} %`) : null,
    };
  };

  /** A row's error, as the id of its message and the attributes that tie its controls to it. */
  const errorId = (key: string) => `${key.replace(".", "-")}-error`;
  const invalid = (key: string) => ({ "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? errorId(key) : undefined });

  const months = (prefix: string, i: number, row: { from: string; to: string }, change: (patch: { from?: string; to?: string }) => void) => (
    <div className="grid grid-cols-2 gap-2">
      <Field id={`${prefix}-${i}-from`} label={f.fromMonth}>
        <Input id={`${prefix}-${i}-from`} name={`${prefix}.${i}.from`} {...invalid(`${prefix}.${i}`)} inputMode="numeric" autoComplete="off" className="tabular-nums" value={row.from} onChange={(e) => change({ from: e.target.value })} />
      </Field>
      <Field id={`${prefix}-${i}-to`} label={f.toMonth}>
        <Input id={`${prefix}-${i}-to`} name={`${prefix}.${i}.to`} {...invalid(`${prefix}.${i}`)} inputMode="numeric" autoComplete="off" className="tabular-nums" value={row.to} onChange={(e) => change({ to: e.target.value })} />
      </Field>
    </div>
  );

  /** The app's figure differs from the bank's: the warning, and a button that empties the field to take the app's. */
  const differs = (text: string | null, field: string, use: () => void) =>
    text && (
      <>
        <span className="text-warning">{text}</span>{" "}
        <button
          type="button"
          className="text-brand focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          onClick={() => {
            use();
            document.getElementById(field)?.focus();
          }}
        >
          {f.useApp}
        </button>
      </>
    );

  /** A row's box: its name, the button that removes it, its fields, its warning, error and source. */
  const box = (key: string, title: string, remove: () => void, removeLabel: string, children: React.ReactNode, warning?: React.ReactNode) => {
    // The sources are kept by the list's name: "periods.0" for the row "period.0".
    const said = source(key.replace(/^(period|discount|credit)\./, "$1s."));
    return (
      <div key={key} className="border-line grid gap-2 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{title}</span>
          <Button type="button" variant="ghost" size="icon" aria-label={removeLabel} onClick={remove}>
            <X aria-hidden />
          </Button>
        </div>
        {children}
        {warning && <p className="text-sm">{warning}</p>}
        {errors[key] && (
          <p id={errorId(key)} className="text-negative text-sm">
            {errors[key]}
          </p>
        )}
        {said && <SourceLine>{said}</SourceLine>}
      </div>
    );
  };

  const legend = (title: string, helpLabel: string, help: string) => (
    <>
      <legend className="float-left text-sm leading-none font-medium">{title}</legend>
      <HelpPopover label={helpLabel} className="absolute -top-[15px] -right-3">
        {help}
      </HelpPopover>
    </>
  );

  const add = (text: string, onClick: () => void) => (
    <Button type="button" variant="ghost" className="text-brand -ml-4 justify-self-start" onClick={onClick}>
      <Plus aria-hidden />
      {text}
    </Button>
  );

  const steps = resolved ? planSteps(resolved.plan) : [];

  return (
    <>
      <fieldset className="relative grid min-w-0 gap-3">
        {legend(f.periods, f.periodsHelpLabel, f.periodsHelp)}
        {periods.map((p, i) => {
          const r = ownPeriods ? resolved?.periods[i] : undefined;
          const rate = app(r?.rate, p.rate, "%");
          const amount = app(r?.installment, p.amount, "€");
          return box(
            `period.${i}`,
            f.period(i + 1),
            () => removePeriod(i),
            f.removePeriod(i + 1),
            <>
              {months("period", i, p, (patch) => onPeriod(i, patch))}
              <div className="grid grid-cols-2 gap-2">
                <Field id={`period-${i}-rate`} label={f.periodRate}>
                  <UnitInput id={`period-${i}-rate`} name={`period.${i}.rate`} {...invalid(`period.${i}`)} unit="%" value={p.rate} onChange={(e) => onPeriod(i, { rate: e.target.value })} placeholder={rate.placeholder} className={rate.className} />
                </Field>
                <Field id={`period-${i}-amount`} label={f.periodAmount}>
                  <UnitInput id={`period-${i}-amount`} name={`period.${i}.amount`} {...invalid(`period.${i}`)} unit="€" value={p.amount} onChange={(e) => onPeriod(i, { amount: e.target.value })} placeholder={amount.placeholder} className={amount.className} />
                </Field>
              </div>
              <Field id={`period-${i}-label`} label={f.periodLabel}>
                <Input id={`period-${i}-label`} name={`period.${i}.label`} {...invalid(`period.${i}`)} value={p.label} maxLength={PERIOD_LABEL_MAX} autoCapitalize="sentences" onChange={(e) => onPeriod(i, { label: e.target.value })} />
              </Field>
            </>,
            differs(amount.differs, `period-${i}-amount`, () => onPeriod(i, { amount: "" })) ||
              differs(rate.differs, `period-${i}-rate`, () => onPeriod(i, { rate: "" })),
          );
        })}
        {(errors.periods ?? errors.installment) && <p className="text-negative text-sm">{errors.periods ?? errors.installment}</p>}
        {source("periods") && <SourceLine>{source("periods")}</SourceLine>}
        {periods.length < OFFER_ROWS_MAX && add(f.addPeriod, addPeriod)}
      </fieldset>

      <fieldset className="relative grid min-w-0 gap-3">
        {legend(f.discounts, f.discountsHelpLabel, f.discountsHelp)}
        {discounts.rows.map((d, i) => {
          const change = (patch: Partial<DiscountValues>) => discounts.set(discounts.rows.map((x, k) => (k === i ? { ...x, ...patch } : x)));
          const amount = app(resolved?.discounts[i]?.amount, d.amount, "€");
          return box(
            `discount.${i}`,
            d.label.trim() || f.discount(i + 1),
            () => discounts.set(discounts.rows.filter((_, k) => k !== i)),
            f.removeDiscount(i + 1),
            <>
              {months("discount", i, d, change)}
              <div className="grid grid-cols-2 gap-2">
                <Field id={`discount-${i}-amount`} label={f.discountAmount}>
                  <UnitInput id={`discount-${i}-amount`} name={`discount.${i}.amount`} {...invalid(`discount.${i}`)} unit="€" value={d.amount} onChange={(e) => change({ amount: e.target.value })} placeholder={amount.placeholder} className={amount.className} />
                </Field>
                <Field id={`discount-${i}-points`} label={f.discountPoints}>
                  <UnitInput id={`discount-${i}-points`} name={`discount.${i}.rateDiscount`} {...invalid(`discount.${i}`)} unit={f.pointsUnit} className="pr-16" value={d.rateDiscount} onChange={(e) => change({ rateDiscount: e.target.value })} placeholder="0" />
                </Field>
              </div>
              <Field id={`discount-${i}-label`} label={f.discountLabel}>
                <Input id={`discount-${i}-label`} name={`discount.${i}.label`} {...invalid(`discount.${i}`)} value={d.label} maxLength={PERIOD_LABEL_MAX} placeholder={f.discountPlaceholder} autoCapitalize="sentences" onChange={(e) => change({ label: e.target.value })} />
              </Field>
            </>,
            differs(amount.differs, `discount-${i}-amount`, () => change({ amount: "" })),
          );
        })}
        {errors.discounts && <p className="text-negative text-sm">{errors.discounts}</p>}
        {source("discounts") && <SourceLine>{source("discounts")}</SourceLine>}
        {discounts.rows.length < OFFER_ROWS_MAX && add(f.addDiscount, () => discounts.set([...discounts.rows, { ...EMPTY_DISCOUNT }]))}
      </fieldset>

      <fieldset className="relative grid min-w-0 gap-3">
        {legend(f.credits, f.creditsHelpLabel, f.creditsHelp)}
        {credits.rows.map((c, i) => {
          const change = (patch: Partial<CreditValues>) => credits.set(credits.rows.map((x, k) => (k === i ? { ...x, ...patch } : x)));
          return box(
            `credit.${i}`,
            c.label.trim() || f.credit(i + 1),
            () => credits.set(credits.rows.filter((_, k) => k !== i)),
            f.removeCredit(i + 1),
            <>
              {months("credit", i, c, change)}
              <Field id={`credit-${i}-amount`} label={f.creditAmount} className="sm:max-w-[calc(50%-0.25rem)]">
                <UnitInput id={`credit-${i}-amount`} name={`credit.${i}.amount`} {...invalid(`credit.${i}`)} unit="€" value={c.amount} onChange={(e) => change({ amount: e.target.value })} placeholder={t.expenseForm.amountPlaceholder} />
              </Field>
              <Field id={`credit-${i}-label`} label={f.creditLabel}>
                <Input id={`credit-${i}-label`} name={`credit.${i}.label`} {...invalid(`credit.${i}`)} value={c.label} maxLength={PERIOD_LABEL_MAX} placeholder={f.creditPlaceholder} autoCapitalize="sentences" onChange={(e) => change({ label: e.target.value })} />
              </Field>
            </>,
          );
        })}
        {errors.credits && <p className="text-negative text-sm">{errors.credits}</p>}
        {source("credits") && <SourceLine>{source("credits")}</SourceLine>}
        {credits.rows.length < OFFER_ROWS_MAX && add(f.addCredit, () => credits.set([...credits.rows, { ...EMPTY_CREDIT }]))}
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
        <Field id="clawbackUntil" label={f.clawbackUntil} error={errors.clawbackUntil} hint={f.clawbackHint} source={source("clawback")}>
          <Input
            id="clawbackUntil"
            name="clawbackUntil"
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
            defaultValue={clawback.clawbackUntil}
            aria-invalid={Boolean(errors.clawbackUntil)}
            aria-describedby={errors.clawbackUntil ? "clawbackUntil-error" : "clawbackUntil-hint"}
          />
        </Field>
        <Field id="clawbackText" label={f.clawbackText} error={errors.clawbackText}>
          <Input
            id="clawbackText"
            name="clawbackText"
            defaultValue={clawback.clawbackText}
            maxLength={PERIOD_LABEL_MAX}
            autoCapitalize="sentences"
            aria-invalid={Boolean(errors.clawbackText)}
            aria-describedby={errors.clawbackText ? "clawbackText-error" : undefined}
          />
        </Field>
      </div>

      {/* What is paid in each stretch, as the app works it out from what is typed. */}
      {steps.length > 1 && (
        <div className="bg-surface-muted/60 grid gap-1.5 rounded-md px-3 py-2 text-sm" aria-live="polite">
          <p className="font-medium">{m.paymentSteps}</p>
          <ul className="grid gap-1">
            {steps.map((s) => (
              <li key={s.from} className="flex items-baseline justify-between gap-3">
                <span>{m.monthsRange(s.from, s.to)}</span>
                <span className="tabular-nums whitespace-nowrap">
                  {formatEuros(t, s.total)}
                  {m.perMonth}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
