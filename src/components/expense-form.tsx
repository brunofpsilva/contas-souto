"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import type { ExpenseFormState } from "@/actions/expenses";
import { ActionBar } from "@/components/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/i18n/client";
import type { Messages } from "@/i18n/config";
import { CATEGORIES, DESCRIPTION_MAX, NO_ROOM, NOTE_MAX, PAYEE_MAX, PAYMENTS_MAX } from "@/lib/domain";
import { shortDate, toInputAmount } from "@/lib/format";
import { keepRows, respread } from "@/lib/installments";
import { milestoneDate, type Milestone, type MilestoneDates } from "@/lib/milestones";
import { addMonths, isValidMonth } from "@/lib/months";
import { cn } from "@/lib/utils";
import { parseAmount, type ExpenseErrors, type ExpenseValues, type PaymentValues } from "@/lib/validation";

export type { ExpenseValues };

export function ExpenseForm({
  action,
  initial,
  submitText,
  dates,
  rooms,
  payees,
  allowAnother = false,
  paidNotes = {},
}: {
  action: (previous: ExpenseFormState, form: FormData) => Promise<ExpenseFormState>;
  initial: ExpenseValues;
  submitText: string;
  dates: MilestoneDates;
  rooms: { id: number; name: string }[];
  /** Payees already used, suggested while typing. */
  payees: string[];
  allowAnother?: boolean;
  /** Who paid each saved payment and when, by payment id. */
  paidNotes?: Record<string, string>;
}) {
  const t = useT();
  const f = t.expenseForm;
  const [state, submit, saving] = useActionState(action, null);
  const v = state?.values ?? initial;
  const errors = state?.errors ?? {};
  // After a submission with errors, mount the fields again with what was typed.
  const key = state ? JSON.stringify(state.values) : "initial";

  return (
    // On phones, the bottom of the form leaves room for the buttons fixed at the bottom.
    <form action={submit} className={cn("grid max-w-xl gap-5", allowAnother && "max-md:pb-14")} noValidate key={key}>
      {state?.message && (
        <Alert variant="negative" role="alert">
          {state.message}
        </Alert>
      )}

      {v.version && <input type="hidden" name="version" value={v.version} />}
      <Field id="description" label={f.description} error={errors.description}>
        <Input
          id="description"
          name="description"
          defaultValue={v.description}
          maxLength={DESCRIPTION_MAX}
          required
          autoFocus={!initial.description}
          autoCapitalize="sentences"
          enterKeyHint="next"
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? "description-error" : undefined}
        />
      </Field>

      <Payments initial={v.payments} errors={errors} dates={dates} paidNotes={paidNotes} />

      <Field id="payee" label={f.payee} error={errors.payee}>
        <Input
          id="payee"
          name="payee"
          list="payees"
          defaultValue={v.payee}
          maxLength={PAYEE_MAX}
          placeholder={f.payeePlaceholder}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          aria-invalid={Boolean(errors.payee)}
          aria-describedby={errors.payee ? "payee-error" : undefined}
        />
        <datalist id="payees">
          {payees.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="category" label={f.category}>
          <NativeSelect id="category" name="category" defaultValue={v.category}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t.categories[c]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="room" label={f.room} error={errors.roomId}>
          {/* A room deleted in the meantime goes back to no room. */}
          <NativeSelect id="room" name="room" defaultValue={rooms.some((r) => String(r.id) === v.room) ? v.room : NO_ROOM}>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
            <option value={NO_ROOM}>{t.budget.noRoom}</option>
          </NativeSelect>
        </Field>
      </div>

      <Field id="note" label={f.note} error={errors.note}>
        <Textarea
          id="note"
          name="note"
          defaultValue={v.note}
          maxLength={NOTE_MAX}
          rows={2}
          autoCapitalize="sentences"
          aria-invalid={Boolean(errors.note)}
          aria-describedby={errors.note ? "note-error" : undefined}
        />
      </Field>

      <ActionBar>
        <Button type="submit" disabled={saving}>
          {saving ? t.common.saving : submitText}
        </Button>
        {allowAnother && (
          <Button type="submit" name="next" value="another" variant="outline" disabled={saving}>
            {f.addAnother}
          </Button>
        )}
      </ActionBar>
    </form>
  );
}

/** `total` spread over the rows (see `respread`); null if the paid ones already add up to more. */
function spread(t: Messages, rows: PaymentValues[], total: number, all = false): PaymentValues[] | null {
  const amounts = respread(
    rows.map((r) => parseAmount(r.amount) ?? 0),
    rows.map((r) => r.paid),
    total,
    all,
  );
  return amounts && rows.map((r, i) => (amounts[i] == null ? r : { ...r, amount: toInputAmount(t, amounts[i]) }));
}

const sumOf = (rows: PaymentValues[]) => Math.round(rows.reduce((s, r) => s + (parseAmount(r.amount) ?? 0), 0) * 100) / 100;

/**
 * The total and how many installments. Changing either splits the total in equal parts; each
 * part can then be adjusted, and the total becomes their sum.
 */
function Payments({
  initial,
  errors,
  dates,
  paidNotes,
}: {
  initial: PaymentValues[];
  errors: ExpenseErrors;
  dates: MilestoneDates;
  paidNotes: Record<string, string>;
}) {
  const t = useT();
  const f = t.expenseForm;
  const [rows, setRows] = useState<PaymentValues[]>(initial.length ? initial : [{ id: "", amount: "", month: "", when: "month", paid: false }]);
  const [total, setTotal] = useState(rows.length === 1 ? rows[0].amount : toInputAmount(t, sumOf(rows)));
  const [count, setCount] = useState(String(rows.length));
  /** Lowering the count would remove a paid installment. */
  const [paidKept, setPaidKept] = useState(false);
  const single = rows.length === 1;
  const totalOfRows = (list: PaymentValues[]) => (list.length === 1 ? list[0].amount : toInputAmount(t, sumOf(list)));

  const changeTotal = (text: string) => {
    setTotal(text);
    const v = parseAmount(text);
    if (single) setRows([{ ...rows[0], amount: text }]);
    else if (v != null && v >= 0) {
      // Below what is already paid nothing changes; on leaving the field, the total shows the sum again.
      const next = spread(t, rows, v);
      if (next) setRows(next);
    }
  };

  // The installments and total as they were when the count field got focus. Every count typed is applied to
  // them, so the "1" on the way to "12" removes nothing, and going back to the first count restores them.
  const before = useRef<{ rows: PaymentValues[]; total: string } | null>(null);

  const changeCount = (text: string) => {
    setCount(text);
    setPaidKept(false);
    const from = before.current?.rows ?? rows;
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1 || n > PAYMENTS_MAX) return;
    if (n === from.length) {
      setRows(from);
      return setTotal(totalOfRows(from));
    }
    const keep = keepRows(
      from.map((r) => r.paid),
      n,
    );
    if (!keep) return setPaidKept(true);
    let next = keep.map((k) => from[k]);
    while (next.length < n) {
      const last = next.at(-1)!;
      const month = isValidMonth(last.month) ? addMonths(last.month, 1) : last.month;
      next.push({ id: "", amount: "", month, when: "month", paid: false });
    }
    const v = parseAmount(before.current?.total ?? total);
    // From a single payment to installments, it takes its part too, even if paid (the 1st installment
    // already paid). Otherwise paid amounts never change: if only paid ones are left, the total becomes their sum.
    next = (v != null && v >= 0 && spread(t, next, v, from.length === 1)) || next;
    setRows(next);
    setTotal(totalOfRows(next));
  };

  const changeRow = (i: number, change: Partial<PaymentValues>) => {
    const month = change.month;
    // New installments after this one follow its month (saved ones are left as they are).
    const follows = (r: PaymentValues, k: number) => month && isValidMonth(month) && k > i && !r.id && r.when === "month";
    const next = rows.map((r, k) => (k === i ? { ...r, ...change } : follows(r, k) ? { ...r, month: addMonths(month!, k - i) } : r));
    setRows(next);
    if (change.amount !== undefined) setTotal(single ? change.amount : toInputAmount(t, sumOf(next)));
  };

  const countError = paidKept ? f.paidKept : errors.payments;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto] gap-4">
        <Field id="total" label={f.total} error={single ? errors["amount.0"] : undefined}>
          <div className="relative">
            <Input
              id="total"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              value={total}
              onChange={(ev) => changeTotal(ev.target.value)}
              onBlur={() => setTotal(totalOfRows(rows))}
              placeholder={f.amountPlaceholder}
              required
              className="pr-8 tabular-nums"
              aria-invalid={Boolean(single && errors["amount.0"])}
              aria-describedby={single && errors["amount.0"] ? "total-error" : undefined}
            />
            <span className="text-ink-muted pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">€</span>
          </div>
        </Field>
        <Field id="installments" label={f.installments} error={countError}>
          <Input
            id="installments"
            type="number"
            inputMode="numeric"
            min={1}
            max={PAYMENTS_MAX}
            value={count}
            onChange={(ev) => changeCount(ev.target.value)}
            onFocus={() => {
              before.current = { rows, total };
            }}
            onBlur={() => {
              before.current = null;
              setCount(String(rows.length));
              setPaidKept(false);
            }}
            className="w-24 tabular-nums"
            aria-invalid={Boolean(countError)}
            aria-describedby={countError ? "installments-error" : undefined}
          />
        </Field>
      </div>
      {!single && <p className="text-ink-muted -mt-2 px-1 text-sm">{f.installmentsHint}</p>}

      {rows.map((r, i) => (
        <PaymentRow
          key={i}
          i={i}
          row={r}
          single={single}
          dates={dates}
          errors={errors}
          paidNote={r.id ? paidNotes[r.id] : undefined}
          onChange={(change) => changeRow(i, change)}
        />
      ))}
    </div>
  );
}

/**
 * One payment: in a chosen month, at the deed or at the end of construction (it then gets the
 * milestone date's month and follows it when it changes), its amount, and whether it is paid.
 */
function PaymentRow({
  i,
  row,
  single,
  dates,
  errors,
  paidNote,
  onChange,
}: {
  i: number;
  row: PaymentValues;
  single: boolean;
  dates: MilestoneDates;
  errors: ExpenseErrors;
  paidNote?: string;
  onChange: (change: Partial<PaymentValues>) => void;
}) {
  const t = useT();
  const f = t.expenseForm;
  const name = (field: string) => `payment.${i}.${field}`;
  const id = (field: string) => `payment-${i}-${field}`;
  const milestone = row.when === "deed" || row.when === "construction" ? (row.when as Milestone) : null;
  const date = milestone ? milestoneDate(milestone, dates) : null;
  const monthError = errors[`month.${i}`];
  const amountError = errors[`amount.${i}`];

  const body = (
    <>
      <input type="hidden" name={name("id")} value={row.id} />
      {single && <input type="hidden" name={name("amount")} value={row.amount} />}
      {/* One label per field, every cell aligned to the top: When | Month, then Amount | Paid. */}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field id={id("when")} label={f.when}>
          <NativeSelect id={id("when")} name={name("when")} value={milestone ?? "month"} onChange={(ev) => onChange({ when: ev.target.value })}>
            <option value="month">{f.inMonth}</option>
            <option value="deed">{t.milestones.deed.title}</option>
            <option value="construction">{t.milestones.construction.title}</option>
          </NativeSelect>
        </Field>
        {/* At a milestone there is no month to type: the label points at nothing. */}
        <Field id={id("month")} labelFor={milestone ? null : undefined} label={f.month} error={monthError}>
          {milestone ? (
            <>
              <input type="hidden" name={name("month")} value={row.month} />
              <p className="text-ink-muted flex min-h-11 flex-wrap items-center gap-x-1 px-1 text-sm">
                {date ? (
                  f.followsDate(shortDate(t, date))
                ) : (
                  <>
                    {t.milestones[milestone].noDate}
                    <Link
                      href="/settings#dates"
                      className="text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                    >
                      {t.common.set}
                    </Link>
                  </>
                )}
              </p>
            </>
          ) : (
            <Input
              id={id("month")}
              name={name("month")}
              type="month"
              value={row.month}
              onChange={(ev) => onChange({ month: ev.target.value })}
              placeholder={f.monthPlaceholder}
              pattern="\d{4}-\d{2}"
              required
              aria-invalid={Boolean(monthError)}
              aria-describedby={monthError ? `${id("month")}-error` : undefined}
            />
          )}
        </Field>
        {!single && (
          <Field id={id("amount")} label={f.amount} error={amountError}>
            <div className="relative">
              <Input
                id={id("amount")}
                name={name("amount")}
                inputMode="decimal"
                autoComplete="off"
                value={row.amount}
                onChange={(ev) => onChange({ amount: ev.target.value })}
                placeholder={f.amountPlaceholder}
                className="pr-8 tabular-nums"
                aria-invalid={Boolean(amountError)}
                aria-describedby={amountError ? `${id("amount")}-error` : undefined}
              />
              <span className="text-ink-muted pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">€</span>
            </div>
          </Field>
        )}
        {/* Next to the amount, the top padding (label + gap) lines the checkbox up with the input. */}
        <div className={cn("flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-1", single ? "sm:col-span-2" : "sm:mt-5")}>
          <div className="flex items-center gap-3">
            <Checkbox id={id("paid")} name={name("paid")} checked={row.paid} onCheckedChange={(c) => onChange({ paid: c === true })} />
            <Label htmlFor={id("paid")}>{single ? f.paid : f.paymentPaid}</Label>
          </div>
          {row.paid && paidNote && <span className="text-ink-muted text-sm">{paidNote}</span>}
        </div>
      </div>
    </>
  );

  if (single) return <div className="grid gap-2">{body}</div>;
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{f.installmentTitle(i + 1)}</legend>
      {body}
    </fieldset>
  );
}

function Field({
  id,
  labelFor = id,
  label,
  error,
  children,
}: {
  id: string;
  /** The control the label names; null when there is none. */
  labelFor?: string | null;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={labelFor ?? undefined}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-negative text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
