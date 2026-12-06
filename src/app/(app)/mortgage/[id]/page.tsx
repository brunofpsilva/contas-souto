import { Check, Gift, Pencil, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Amount } from "@/components/amount";
import { BudgetBar } from "@/components/budget-bar";
import { ForecastStatus } from "@/components/forecast-status";
import { HelpPopover } from "@/components/help-popover";
import { Section } from "@/components/section";
import { BankLogo } from "@/components/bank-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Messages } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { cycleOf } from "@/lib/cycle";
import { getAccounts, getOffer, getSettings, getTrend, listOfferDocuments, listPayments, userNames } from "@/lib/data";
import { euriborOn } from "@/lib/euribor";
import { ensureEuribor } from "@/lib/euribor-store";
import { computeForecast } from "@/lib/forecast";
import { fieldNumber, formatEuros, formatNumber, formatPercent, longMonth, monthYear, shortDate, statusText } from "@/lib/format";
import { dayOf } from "@/lib/months";
import {
  atDeed,
  firstYears,
  installmentWithEuribor,
  isExpired,
  offerEuribor,
  offerPhases,
  perMonth,
  PREPAYMENT_EXAMPLE,
  prepaymentExamples,
  rateLine,
  resolveOffer,
  withoutConditions,
  type Phase,
} from "@/lib/mortgage";
import type { OfferCondition } from "@/lib/domain";
import { planFor } from "@/lib/mortgage-forecast";
import { simulate } from "@/lib/simulate";
import { cn } from "@/lib/utils";
import { KeyFigure, Line } from "@/components/figures";
import { Timeline, TimelineItem } from "@/components/timeline";
import { requireUser } from "@/lib/auth";
import { ChooseOffer } from "./choose-offer";
import { OfferDocuments } from "./offer-documents";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).nav.offer };
}

/** "Anos 1 a 3", or "Meses 1 a 30" when a stretch doesn't start and end on whole years. */
function phaseLabel(t: Messages, p: Phase): string {
  const whole = (p.from - 1) % 12 === 0 && p.to % 12 === 0;
  return whole ? t.mortgage.yearsRange((p.from - 1) / 12 + 1, p.to / 12) : t.mortgage.monthsRange(p.from, p.to);
}

/** A condition's name: its kind's, or the bank's words for "other". */
function conditionName(t: Messages, c: OfferCondition): string {
  return c.kind === "other" ? c.detail : t.mortgage.conditionKinds[c.kind];
}

/**
 * One simulation, to read (editing is a page of its own): what it costs per month in each stretch
 * of the rate, with today's Euribor and one point more; what is paid at the deed; the loan and
 * where its total goes; what the bank asks for. The bank's figures first; "≈" marks the app's.
 */
export default async function OfferPage({ params }: PageProps<"/mortgage/[id]">) {
  await requireUser();
  const id = Number((await params).id);
  const [t, offer, documents, settings, names, payments, accounts, trend] = await Promise.all([
    getT(),
    getOffer(id),
    listOfferDocuments(id),
    getSettings(),
    userNames(),
    // For "Com esta simulação": the forecast as if this one were the chosen one.
    listPayments(),
    getAccounts(),
    getTrend(),
  ]);
  if (!offer) notFound();
  const m = t.mortgage;
  const f = m.form;
  const o = offer;
  const today = dayOf(new Date());
  // With the months this simulation needs (when it has no Euribor of its own) and today's.
  const history = await ensureEuribor(o.referenceEuribor == null ? [o.receivedOn ?? dayOf(o.createdAt)] : []);

  const r = resolveOffer(o, offerEuribor(o, history));
  const approx = (calculated: boolean) => (calculated ? m.approx : "");
  const phases = offerPhases(o, r);
  const monthly = perMonth(r.installment.value, o);
  const deed = atDeed(o, r, settings);
  const first = firstYears(o, r);
  const years = (n: number) => m.years(formatNumber(t, n));
  const expired = isExpired(o, today);

  // Today's Euribor for the simulation's index, and the installment with it and with one point more.
  const variable = o.rateType !== "fixed";
  const now = variable ? euriborOn(history, o.rateIndex, today) : null;
  const offerIndex = r.indexValue.value;
  const showNow = now != null && (offerIndex == null || Math.abs(now.value - offerIndex) >= 0.0005);
  const base = now?.value ?? offerIndex;
  const scenarios = variable
    ? [
        now && showNow ? { label: m.todayEuribor(formatPercent(t, now.value)), monthly: perMonth(installmentWithEuribor(o, r, now.value), o) } : null,
        base != null ? { label: now ? m.plusOnePoint : m.plusOnePointFromOffer, monthly: perMonth(installmentWithEuribor(o, r, base + 1), o) } : null,
      ].filter((s): s is { label: string; monthly: number } => s != null && s.monthly != null)
    : [];

  // "Com esta simulação" (confirmed ones only): the forecast with this simulation instead of the chosen
  // one, the same status as Home's, and what it puts in. Without a deed date there is no month for it.
  const usable = o.status === "active" || o.status === "chosen";
  const plan = usable ? planFor(o, history, settings, cycleOf(new Date())) : null;
  const withThis = plan && (() => {
    const fc = computeForecast({
      expenses: [...payments, ...plan.atDeed],
      available: accounts.available,
      reserve: accounts.reserve,
      deedDate: settings.deedDate,
      constructionEndDate: settings.constructionEndDate,
      flows: trend.flows,
      loan: plan.monthly,
    });
    const atTheDeed = plan.atDeed.reduce((s, p) => s + p.amount, 0);
    const first = plan.monthly[0];
    // "≈" when the app worked the installment out, as in the big number above.
    const monthlyText = first && `${approx(r.installment.calculated)}${formatEuros(t, first.amount, { whole: true })}`;
    const enters = first
      ? atTheDeed > 0
        ? m.whatEnters(formatEuros(t, atTheDeed, { whole: true }), monthlyText!, longMonth(t, first.month))
        : m.whatEntersMonthly(monthlyText!, longMonth(t, first.month))
      : null;
    return { status: statusText(t, fc.summary, fc, simulate(fc, trend)), enters };
  })();

  const firstPhase = phases.length > 1 ? phases[0] : null;
  const heroLabel = firstPhase ? m.perMonthFirst(years((firstPhase.to - firstPhase.from + 1) / 12)) : m.perMonthLabel;
  const parts = [
    { label: m.installmentShort, v: r.installment.value },
    { label: m.insurance, v: o.insuranceMonthly },
    { label: m.otherShort, v: o.otherMonthly },
  ].filter((p) => p.v != null && p.v > 0);
  const mtic = r.mtic.value;
  const costOfCredit = mtic != null && mtic > o.amount ? mtic - o.amount : null;
  const share = settings.housePrice ? Math.round((o.amount / settings.housePrice) * 100) : null;
  const meta = [
    o.receivedOn && m.simulatedOn(shortDate(t, o.receivedOn)),
    o.source === "claude" && m.readByClaude,
    o.createdBy && m.createdBy(names.get(o.createdBy) ?? o.createdBy),
    o.claudeEditedAt && m.editedByClaude(shortDate(t, dayOf(o.claudeEditedAt))),
  ].filter(Boolean);

  // What the bank asks for: the required ones, then those that lower the rate, and what it costs without them.
  const required = o.conditions.filter((c) => c.required);
  const forRate = o.conditions.filter((c) => !c.required);
  const without = withoutConditions(o, r);
  const points = (n: number) => fieldNumber(t, n, 3);
  // "ordenado domiciliado, seguro de vida no banco e cartão de crédito": the kinds in lower case, mid-sentence.
  const lower = (text: string) => text.charAt(0).toLocaleLowerCase(t.intl) + text.slice(1);
  const conditionList = new Intl.ListFormat(t.intl, { type: "conjunction" }).format(
    o.conditions.map((c) => (c.kind === "other" ? c.detail : lower(m.conditionKinds[c.kind]))),
  );
  const prepay = prepaymentExamples(o, r);

  return (
    // Phones: one column. From md up: the monthly figures and the loan on the left, the deed and the conditions on the right.
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      {/* The logo and the action on one line, so the name has the whole width below them, even on a phone. */}
      <header className="grid gap-3 md:col-span-12">
        <div className="flex items-center justify-between gap-3">
          <BankLogo bank={o.bank} size="lg" />
          {/* Read by Claude and not confirmed yet: reviewing it is the next step. */}
          <Button asChild variant={o.status === "review" ? "default" : "outline"} className="shrink-0">
            <Link href={`/mortgage/${o.id}/edit`}>
              <Pencil aria-hidden />
              {o.status === "review" ? m.review : t.common.edit}
            </Link>
          </Button>
        </div>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold wrap-break-word">{o.bank}</h2>
            {(o.status === "review" || o.status === "chosen") && (
              <Badge variant={o.status === "review" ? "warning" : "neutral"}>{m.statuses[o.status]}</Badge>
            )}
          </div>
          <p className="text-ink-muted">{rateLine(t, o)}</p>
          {o.origin && <p className="text-ink-muted text-sm">{m.originLine(o.origin)}</p>}
          {o.validUntil &&
            (expired ? (
              <p className="text-warning flex items-center gap-1.5 text-sm font-medium">
                <TriangleAlert className="size-4 shrink-0" aria-hidden />
                {m.expired(shortDate(t, o.validUntil))}
              </p>
            ) : (
              <p className="text-ink-muted text-sm">{m.validUntil(shortDate(t, o.validUntil))}</p>
            ))}
        </div>
      </header>

      <div className="grid content-start gap-6 md:col-span-7">
        {/* The one big number: what leaves the accounts every month, at first. */}
        <Card className="grid gap-1 p-4">
          <h3 className="text-ink-muted text-sm">{heroLabel}</h3>
          <p className="text-figure font-semibold">
            {approx(r.installment.calculated)}
            <Amount v={monthly} whole />
          </p>
          {parts.length > 1 && (
            <p className="text-ink-muted text-sm">
              {parts.map((p) => `${p.label} ${formatEuros(t, p.v, { whole: true })}`).join(" · ")}
            </p>
          )}
          {o.conditions.length > 0 && (
            <p className="text-sm">
              <a href="#conditions" className="underline-offset-4 hover:underline">
                {m.forTheseFigures(conditionList)}
              </a>
            </p>
          )}
          <dl className="mt-3 grid grid-cols-3 gap-3 border-t pt-3">
            <KeyFigure label={m.atDeed}>
              <Amount v={deed.total} whole />
            </KeyFigure>
            <KeyFigure label={f.taeg}>
              {approx(r.taeg.calculated)}
              {formatPercent(t, r.taeg.value)}
            </KeyFigure>
            <KeyFigure label={m.totalToPay}>
              {approx(r.mtic.calculated)}
              <Amount v={mtic} whole />
            </KeyFigure>
          </dl>
        </Card>

        {usable && (
          <Section id="forecast" title={m.withThisOffer}>
            <Card className="grid gap-3 p-4">
              {withThis ? (
                <>
                  <ForecastStatus tone={withThis.status.tone}>{withThis.status.text}</ForecastStatus>
                  {(o.status === "chosen" || withThis.enters) && (
                    <p className="text-ink-muted text-sm">
                      {[o.status === "chosen" && m.isChosen, withThis.enters].filter(Boolean).join(" ")}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-ink-muted text-sm">
                  {m.noDeedDate}{" "}
                  <Link href="/settings#dates" className="text-brand font-medium underline-offset-4 hover:underline">
                    {t.common.set}
                  </Link>
                </p>
              )}
              <ChooseOffer id={o.id} chosen={o.status === "chosen"} />
            </Card>
          </Section>
        )}

        <Section
          id="rate"
          title={m.rateAndInstallment}
          action={
            variable &&
            o.rateIndex && (
              <HelpPopover label={m.euriborHelpLabel} className="-mr-3">
                {m.euriborHelp(now ? monthYear(t, now.month) : null, m.revision[o.rateIndex])}
              </HelpPopover>
            )
          }
        >
          <Card className="p-4">
            <Timeline>
              {/* The stretches of the rate: dark for the fixed one, lighter for the variable one. */}
              {phases.map((p) => (
                <TimelineItem key={p.from} dot={p.kind === "fixed" ? "dark" : "light"}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{phaseLabel(t, p)}</span>
                    <span className="text-ink-muted text-sm whitespace-nowrap">
                      <span className="text-ink text-base font-semibold">
                        {approx(p.installment.calculated)}
                        <Amount v={perMonth(p.installment.value, o)} whole />
                      </span>
                      {m.perMonth}
                    </span>
                  </div>
                  <span className="text-ink-muted text-sm">
                    {p.kind === "fixed"
                      ? m.fixedRateText(formatPercent(t, p.rate))
                      : `${m.variableRateText(formatPercent(t, r.indexValue.value), formatPercent(t, r.spread.value))} = ${formatPercent(t, p.rate)}`}
                  </span>
                  {p.kind === "variable" && scenarios.length > 0 && (
                    <dl className="bg-surface-muted/60 mt-2 grid gap-1.5 rounded-md px-3 py-2 text-sm">
                      {scenarios.map((s) => (
                        <Line key={s.label} label={s.label}>
                          <span className="font-medium">
                            {m.approx}
                            <Amount v={s.monthly} whole />
                          </span>
                          <span className="text-ink-muted">{m.perMonth}</span>
                        </Line>
                      ))}
                    </dl>
                  )}
                </TimelineItem>
              ))}
            </Timeline>
            {!variable &&<p className="text-ink-muted mt-2 text-sm">{m.noEuriborEffect}</p>}
          </Card>
        </Section>

        <Section id="loan" title={m.loan}>
          <Card className="grid gap-4 p-4">
            <dl className="grid gap-2">
              <Line label={f.amount} sub={share != null ? m.ofPrice(t.percent(String(share))) : undefined}>
                <Amount v={o.amount} whole />
              </Line>
              <Line label={f.term}>{f.inYears(o.termMonths)}</Line>
              <Line label={f.taeg}>
                {approx(r.taeg.calculated)}
                {formatPercent(t, r.taeg.value)}
              </Line>
            </dl>
            {mtic != null && (
              <div className="grid gap-2 border-t pt-4">
                <dl>
                  <Line label={<span className="font-medium">{m.totalToPay}</span>}>
                    <span className="font-semibold">
                      {approx(r.mtic.calculated)}
                      <Amount v={mtic} whole />
                    </span>
                  </Line>
                </dl>
                {costOfCredit != null && (
                  <>
                    {/* What is borrowed and what it costs: two shades of the same colour, with the figures beside them. */}
                    <BudgetBar paid={o.amount} unpaid={costOfCredit} />
                    <dl className="grid gap-1 text-sm">
                      <Line label={<Swatch className="bg-chart-paid">{m.borrowed}</Swatch>}>
                        <Amount v={o.amount} whole />
                      </Line>
                      <Line label={<Swatch className="bg-chart-unpaid">{m.interestAndCosts}</Swatch>}>
                        <Amount v={costOfCredit} whole />
                      </Line>
                    </dl>
                  </>
                )}
              </div>
            )}
            {first && (
              <p className="text-ink-muted border-t pt-4 text-sm">
                {m.firstYears(years(first.years), first.fixed)}:{" "}
                {m.paidOfWhich(formatEuros(t, first.paid, { whole: true }), formatEuros(t, first.principal, { whole: true }))}
              </p>
            )}
          </Card>
        </Section>

        {prepay.length > 0 && (
          <Section
            id="prepay"
            title={m.prepayTitle(formatEuros(t, PREPAYMENT_EXAMPLE, { whole: true }))}
            action={
              <HelpPopover label={m.prepayHelpLabel} className="-mr-3">
                {m.prepayHelp}
              </HelpPopover>
            }
          >
            <Card className="p-4">
              <Timeline>
                {/* One moment per stretch of the rate: dark for the fixed one, lighter for the variable one, as above. */}
                {prepay.map((x) => (
                  <TimelineItem key={x.after} dot={x.kind === "fixed" ? "dark" : "light"}>
                    <span className="font-medium">{m.prepayAt(m.duration(x.after), x.kind)}</span>
                    <dl className="mt-1 grid gap-2 text-sm">
                      <Line label={x.fee > 0 ? m.prepayFee(`${approx(x.rate.calculated)}${formatPercent(t, x.rate.value)}`) : m.noFee}>
                        {x.fee > 0 && <Amount v={x.fee} />}
                      </Line>
                      <Line label={m.lowerInstallment} sub={m.lowerInstallmentBy(`${m.approx}${formatEuros(t, x.lowerInstallment.less, { whole: true })}`)}>
                        <Saving t={t} v={x.lowerInstallment.saved} />
                      </Line>
                      <Line label={m.shorterTerm} sub={m.endsSooner(m.duration(x.shorterTerm.months))}>
                        <Saving t={t} v={x.shorterTerm.saved} />
                      </Line>
                    </dl>
                    {x.rate.expected != null && (
                      <p className="text-warning mt-1 text-sm">{x.kind === "variable" ? f.noVariableFee : f.aboveLaw(formatPercent(t, x.rate.expected))}</p>
                    )}
                  </TimelineItem>
                ))}
              </Timeline>
            </Card>
          </Section>
        )}
      </div>

      <div className="grid content-start gap-6 md:col-span-5">
        <Section
          id="deed"
          title={m.atDeed}
          action={
            <HelpPopover label={m.atDeedHelpLabel} className="-mr-3">
              {m.atDeedHelp}
            </HelpPopover>
          }
        >
          <Card className="p-4">
            <dl className="grid gap-2">
              {deed.rest != null && (
                <Line label={m.restOfPrice}>
                  <Amount v={deed.rest} />
                </Line>
              )}
              {deed.taxes != null && (
                <Line label={m.purchaseTaxes}>
                  <Amount v={deed.taxes} />
                </Line>
              )}
              {o.upfrontCosts.map((c, i) => (
                <Line key={i} label={c.name}>
                  <Amount v={c.amount} />
                </Line>
              ))}
              {r.loanStampDuty != null && (
                <Line label={f.loanStampDuty}>
                  {m.approx}
                  <Amount v={r.loanStampDuty} />
                </Line>
              )}
              {o.perks
                .filter((p) => p.atDeed)
                .map((p, i) => (
                  <Line key={`perk-${i}`} label={p.text}>
                    <Amount v={-p.atDeed!} />
                  </Line>
                ))}
              <Line label={<span className="font-medium">{m.total}</span>} className="mt-1 border-t pt-3">
                <span className="font-semibold">
                  <Amount v={deed.total} whole />
                </span>
              </Line>
            </dl>
            {deed.rest == null && (
              <p className="text-ink-muted mt-3 text-sm">
                {m.noHousePriceDeed}{" "}
                <Link href="/mortgage/house" className="text-brand font-medium underline-offset-4 hover:underline">
                  {t.common.set}
                </Link>
              </p>
            )}
          </Card>
        </Section>

        {o.conditions.length > 0 && (
          <Section
            id="conditions"
            title={f.conditions}
            action={
              <HelpPopover label={m.conditionsHelpLabel} className="-mr-3">
                {m.conditionsHelp}
              </HelpPopover>
            }
          >
            <Card className="grid gap-4 p-4">
              {[
                { key: "required", title: m.conditionsRequired, sub: m.conditionsRequiredSub, rows: required },
                { key: "rate", title: m.conditionsForRate, sub: m.conditionsForRateSub, rows: forRate },
              ]
                .filter((g) => g.rows.length > 0)
                .map((g, n) => (
                  <div key={g.key} className={cn("grid gap-2", n > 0 && "border-t pt-4")}>
                    <div>
                      <h3 className="font-medium">{g.title}</h3>
                      <p className="text-ink-muted text-sm">{g.sub}</p>
                    </div>
                    <ul className="grid gap-2">
                      {g.rows.map((c, i) => (
                        <li key={i} className="flex gap-2">
                          <Check className="text-ink-muted mt-0.5 size-5 shrink-0" aria-hidden />
                          <span className="grid min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="wrap-break-word">{conditionName(t, c)}</span>
                              {c.rateIncrease != null && <span className="text-ink-muted text-sm whitespace-nowrap">{m.points(points(c.rateIncrease))}</span>}
                            </span>
                            {c.kind !== "other" && c.detail && <span className="text-ink-muted text-sm wrap-break-word">{c.detail}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              {without && (
                <p className="text-ink-muted border-t pt-4 text-sm">
                  {m.withoutConditions(points(without.points), without.perMonth == null ? null : formatEuros(t, without.perMonth, { whole: true }))}
                </p>
              )}
            </Card>
          </Section>
        )}

        {o.perks.length > 0 && (
          <Section
            id="perks"
            title={m.perks}
            action={
              <HelpPopover label={m.perksHelpLabel} className="-mr-3">
                {m.perksHelp}
              </HelpPopover>
            }
          >
            <Card className="p-4">
              <ul className="grid gap-2">
                {o.perks.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <Gift className="text-ink-muted mt-0.5 size-5 shrink-0" aria-hidden />
                    <span className="grid min-w-0">
                      <span className="wrap-break-word">{p.text}</span>
                      {p.atDeed != null && <span className="text-ink-muted text-sm">{m.atDeedValue(formatEuros(t, p.atDeed))}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </Section>
        )}

        {o.note && (
          <Section id="note" title={m.note}>
            <Card className="p-4">
              <p className="wrap-break-word">{o.note}</p>
            </Card>
          </Section>
        )}

        {/* What it came from: the files attached here and, read by Claude, its transcription. */}
        <Section
          id="documents"
          title={m.documents}
          action={
            <HelpPopover label={m.documentsHelpLabel} className="-mr-3">
              {m.documentsHelp}
            </HelpPopover>
          }
        >
          <Card className="grid gap-4 p-4">
            <OfferDocuments
              offerId={o.id}
              documents={documents.map((d) => ({ id: d.id, name: d.name, type: d.type, size: d.size, addedOn: dayOf(d.createdAt) }))}
            />
            {o.documentText && (
              <details className="border-t pt-4">
                <summary className="focus-visible:ring-ring/50 -mx-2 flex min-h-11 cursor-pointer items-center rounded-md px-2 font-medium outline-none focus-visible:ring-3">
                  {m.transcription}
                </summary>
                <p className="text-ink-muted text-sm">{m.transcriptionSub}</p>
                <pre className="bg-surface-muted/60 mt-2 max-h-96 overflow-auto rounded-md p-3 font-sans text-sm whitespace-pre-wrap wrap-break-word">{o.documentText}</pre>
              </details>
            )}
          </Card>
        </Section>

        {meta.length > 0 && <p className="text-ink-muted text-xs">{meta.join(" · ")}</p>}
      </div>
    </div>
  );
}

/** A legend entry: the colour of its part of the bar, then the name. */
function Swatch({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2.5 shrink-0 rounded-sm", className)} aria-hidden />
      {children}
    </span>
  );
}

/** What paying early saves, less the commission; when the commission is more, what it costs. */
function Saving({ t, v }: { t: Messages; v: number }) {
  const m = t.mortgage;
  return v >= 0 ? (
    <span className="font-medium">{m.saves(formatEuros(t, v, { whole: true }))}</span>
  ) : (
    <span className="text-warning font-medium">{m.costsMore(formatEuros(t, -v, { whole: true }))}</span>
  );
}
