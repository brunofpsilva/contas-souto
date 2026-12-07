# UI guide

How Contas Souto looks and speaks today. Read the section you need before you change a screen or a text.

The code is the source of truth: texts in `src/i18n/pt.ts` and `en.ts`, colours in `src/app/globals.css`, formats in `src/lib/format.ts`, pieces in `src/components/`. If this guide and the code disagree, fix whichever is wrong in the same change.

Portuguese (`pt`, European) is the default language; English (`en`) has the same keys, and TypeScript fails if one is missing.

## 1. Writing

**Tone.** Calm, direct and impersonal. The app describes what is happening; buttons say what to do. In Portuguese, no "tu" and no "vocês". In English, no "you": describe what is needed ("It has to be reviewed first.").

| Instead of | Write |
|---|---|
| "Adiciona a primeira." | "Ainda não há despesas." and the button "Adicionar despesa" |
| "Tenta mais tarde." | "O Wallet está indisponível de momento." |
| "Define-a em Contas." | "Sem data da escritura." and the link "Definir" |

**Lengths.**

- Screen title: 1 or 2 words. Section title: 3 words at most (`Section`).
- Help: one line, and only if it prevents a mistake. Anything longer goes into an "(i)" (`HelpPopover`) or goes away.
- Empty state: one sentence and one button.
- No fixed paragraphs on screen.

**Buttons.** Verb and object: "Adicionar despesa" / "Add expense", "Atualizar saldos" / "Update balances". Only "Guardar"/"Save" and "Cancelar"/"Cancel" stand alone. Never "OK" or "Sim". While working: "A guardar…" / "Saving…" (with the ellipsis character).

**Errors.** What happened and, when there is one, how to fix it. No technical names (no `WALLET_API_TOKEN`, no "error 500"); the detail goes to the server log.

**Confirmations.** Only before deleting, or undoing a change by Claude, whose values are lost (`ConfirmDialog`). The title asks with the name ("Apagar «Sofá»?") and the button repeats the action ("Apagar despesa").

**Names in quotes.** Through `t.quote`: «Sofá» in Portuguese, “Sofa” in English. Plurals inside the dictionary: a text that takes a number is a function there (`expenseCount`, `roomsOver`…), never `n + "s"` in a component.

## 2. Glossary

One term per concept, the same on every screen. "Not" lists the words not used as the name of that concept; they may still appear in other texts ("Resumo" is a section of Home, "Sem data da escritura." is a message).

**Forecast and expenses**

| PT | EN | Meaning | Not |
|---|---|---|---|
| Início | Home | The screen that opens the app. | Resumo |
| Despesa | Expense | A purchase or payment for the house. | Despesas da casa |
| Por pagar / Paga | To pay / Paid | The two states of an expense. Changed only in the expense's form. | Previsto, Já pago |
| Atrasada | Overdue | An expense still to pay from a month that has ended. | em atraso |
| Pagamento | Installment | One part of an expense paid in several. | Prestação, parcela |
| Entidade | Payee | Who is paid. | |
| Marco | Milestone | The deed or the end of construction. | |
| Escritura | Deed | The deed signing. In a sentence: "na escritura" / "at the deed signing". | Data da escritura |
| Fim da obra | End of construction | The final payment to the builder. "no fim da obra" / "at the end of construction". | Conclusão da obra |
| Mês | Month | Payday to payday (the 26th, earlier on weekends and in December). Explained once, in the "(i)". | ciclo / cycle |
| Saldo hoje | Balance today | Sum of the chosen accounts at the last update. | Disponível hoje |
| Saldo previsto | Projected balance | The estimated balance in a month or at a date. | Saldo no fim |
| Entradas | Income | Salaries and other expected income. | Entra |
| Gastos mensais | Monthly spending | Day to day plus rent, estimated from Wallet: "Dia a dia" / "Day to day" and "Renda" / "Rent". | Saídas |
| Automático / ajustado | Automatic / adjusted | Monthly spending worked out by the app, or typed in. | valor teu |
| Reserva mínima | Minimum reserve | The balance below which the app warns. | reserva |
| Chega para tudo / Abaixo da reserva / Falta dinheiro | Enough for everything / Below the reserve / Not enough money | The three forecast states. | |
| Atualizar saldos / Atualizado | Update balances / Updated | Fetching balances and transactions from Wallet. | Sincronizar / Sync |
| Contas do Wallet | Wallet accounts | The bank accounts whose balance counts. | Contas que contam |
| Definições | Settings | Dates, reserve, accounts, theme, language and session. | Contas |

**Budget**

| PT | EN | Meaning | Not |
|---|---|---|---|
| Orçamento | Budget | The limits per room. Comparison only: not part of the forecast. | Orçamento geral |
| Divisão / Sem divisão | Room / No room | The part of the house an expense belongs to. | Não aplicável |
| Limite / Sem limite | Limit / No limit | The most a room may cost. | Orçamento máximo |
| Gasto | Spent | Paid plus still to pay, in a room. | |
| Disponível | Left | Limit minus spent. Only in the Budget. | Por gastar |
| Acima do limite | Over the limit | Spent minus limit, when it goes over. | Passou do orçamento |
| Categoria | Category | The type of expense, from a fixed list. | |

**Mortgage**

| PT | EN | Meaning | Not |
|---|---|---|---|
| Crédito | Mortgage | The page and the house loan. | Hipoteca |
| Empréstimo | Loan | Only the figure with the amount and the term ("200 000 € a 35 anos"). | |
| Simulação | Simulation | What a bank sent with the loan's terms, saved in the app (`offer` in the code). | Proposta, oferta |
| Por rever / Escolhida | To review / Chosen | States of a simulation, with Ativa, Recusada, Arquivada (Active, Rejected, Archived). "Por rever" only comes from Claude. | Rascunho, selecionada |
| Prestação | Monthly payment (short: Payment) | The loan's monthly amount, without insurance. Mortgage only. | (in expenses it is Pagamento) |
| Por mês | Per month | What the first month costs: monthly payment less payment discounts, plus insurance and other required monthly costs, less what the bank pays back. | Custo mensal real |
| Média dos primeiros 5 anos | Average of the first 5 years | What is paid per month, on average, in the first 60 months. What the list is sorted by. | |
| Melhor | Best | The simulation with the lowest average of the first 5 years, among valid, confirmed ones. Brand colour and "◆". | Recomendada |
| Período | Period | Months with the same monthly payment and rate. | Fase, tranche |
| Desconto na prestação | Payment discount | A campaign that lowers what is paid without changing what is owed (spread zero). | Período, bonificação |
| Devolvido pelo banco / Devolução | Paid back by the bank / Payback | Money the bank pays back into the account every month. | Crédito, reembolso |
| Se sair até ao mês {n} | Campaigns lost until month {n} | The clawback: the bank takes the campaigns back if the loan is paid off or moved before then. | Cláusula de saída (only in the docs) |
| Compra da casa | House purchase | Price, deposit paid and IMT Jovem. | |
| Resto do preço | Rest of the price | Price − deposit − loan amount. Never negative. | Entrada |
| Custos na escritura | Costs at the deed | What the bank's sheet lists for the deed day. | À cabeça |
| Calculado | Worked out | A value the app derives, in a field left blank. "≈" before it in lists. | Estimado, automático |
| Euribor de {mês} · média do BCE | Euribor for {month} · ECB average | The ECB's monthly average, per index. | Euribor de referência |
| Condições: Obrigatórias / Baixam a taxa | Conditions: Required / Lower the rate | What the bank asks for to give the simulation's terms. | Requisitos |
| Vantagens | Perks | What the bank offers with the simulation. | Ofertas |
| Amortizar | Paying early | Paying part of the debt before time. | Reembolso antecipado (only in the "(i)") |
| Comissão de amortização | Early repayment commission | What the bank charges for paying early. | |
| Origem | Origin | Who made the simulation: "Banco" or the credit intermediary. | Fonte (`source` is who saved it) |
| Documentos | Documents | The files the simulation came from (PDF, screenshots). | Anexos |
| Texto lido pelo Claude | Text read by Claude | What Claude read from the document (`documentText` in the code). | Transcrição |

The English words don't map one to one: an expense's parts are "Installments", the mortgage's monthly amount is the "Payment".

## 3. Numbers and dates

Always through `src/lib/format.ts`, never `toFixed` or a bare `toLocaleString`:

- `formatEuros`: `1 234,56 €` / `€1,234.56`. `whole: true` rounds to the euro for totals, the forecast and the budget; `sign: true` adds "+" for the parts of a sum.
- One minus sign, `−` (U+2212). No value: `—`.
- `formatPercent`: `3,95 %` / `3.95%`, up to three decimals.
- `shortDate`: `12 dez`, with the year only outside the current one (`15 jan 2027`).
- `monthYear`: `dezembro de 2026`. `longMonth` for list titles: the year only outside the current one.
- `axisMonth` on chart axes: `dez`, and `jan 27` at the turn of the year.
- `formatDateTime`: `10 nov, 09:14`, in Lisbon time. Only in "Atualizado …".
- `capitalize` when a month starts a sentence or a title.

Show euro amounts with `Amount`: aligned digits (`tabular-nums`), never broken, blurred when balances are hidden.

## 4. Colour

Only the semantic tokens of `globals.css`, as Tailwind classes (`bg-canvas`, `text-ink-muted`, `border-line`…). No hex values, no Tailwind palette colours, no `dark:` variant: every token already has a light and a dark value.

| Token | Use |
|---|---|
| `canvas` | Page background |
| `surface` | Cards, dialogs, fields |
| `surface-muted` | Segments, bar tracks, highlighted rows |
| `ink` / `ink-muted` | Main text / secondary text and labels |
| `line` / `line-strong` | Separators and card outlines / field outlines (3:1) |
| `brand` / `on-brand` / `brand-muted` | Main button, links, focus, chart line / text on brand / selected tab or option |
| `positive`, `-muted` | "Chega para tudo" and success messages ("Guardado.", "Despesa adicionada.") |
| `warning`, `-muted` | "Abaixo da reserva", "Acima do limite", warnings |
| `negative`, `-muted` | "Falta dinheiro" and errors |
| `chart-paid` / `chart-unpaid` | Paid and still-to-pay parts: two shades of one colour, told apart by lightness |
| `scrim` | Veil behind dialogs |

The shadcn components in `components/ui` use their own names (`primary`, `muted`, `destructive`…), mapped to the same values.

- A state never relies on colour alone: icon, text and colour together (`ForecastStatus`).
- "Melhor" uses the brand colour, never green: green only says that things are fine.
- Changing a value: keep `test/theme.test.ts` passing (WCAG AA in both themes) and `src/lib/theme.ts` in step.

## 5. Type, shape and touch

- One family, Instrument Sans. Sizes are Tailwind's (`text-xs`, `sm`, `base`, `lg`, `2xl`), plus `text-figure` (40 px) for the big number on Home. Section titles are `text-base font-semibold`.
- Fields are `text-base` (16 px), so iOS doesn't zoom in.
- Three radii: 6 px boxes, 10 px buttons and fields, 16 px cards and dialogs (the theme maps Tailwind's radius classes to these).
- Cards have an outline and no shadow. Two shadows: `shadow-segment` (the selected segment) and `shadow-floating` (dialogs, popovers).
- Touch targets of 44 px at least: buttons `h-11`, icon buttons `size-11`, fields `h-11`, section headers `min-h-11`.
- Icons from `lucide-react`, mostly `size-4` or `size-5`.
- Screens change with a short view transition (`PageTransition` in the app layout; CSS in `globals.css`): the new screen rises in; nothing animates within a screen. The header and the bottom bar stay still. Keep it under 250 ms: taps are lost while it runs.
- Motion stops for "reduce motion" (set globally in `globals.css`).

## 6. Layout

- Designed for phones first (375 px). Phones have a fixed bottom navigation; from `md` up, tabs in the header.
- `main` is `max-w-5xl` with `gap-6` between blocks. Forms are `max-w-xl`.
- Desktop pages use a 12-column grid (`md:grid-cols-12`): the main figure full width (`md:col-span-12`), then two columns of 7 and 5. Each column starts with a titled `Section`, so the cards line up.
- Reorder for phones with `max-md:order-*`.
- Form buttons go in `ActionBar`: fixed at the bottom on phones, at the end of the form from `md` up.

## 7. Components

Use these before writing new markup.

| Need | Use |
|---|---|
| A titled block of a screen | `Section` (title, optional action on the right) with a `Card` |
| A euro amount | `Amount` |
| A label with its value on the right; a key figure | `Line`, `KeyFigure` (`figures.tsx`) |
| A form field with label, hint and error | `Field`; `UnitInput` for a value with a unit |
| Form buttons | `ActionBar` |
| The result of an action | `ActionMessage` (announced to screen readers) |
| Confirming a delete or an undo | `ConfirmDialog` |
| An explanation on demand | `HelpPopover` (the "(i)") |
| The forecast state | `ForecastStatus` |
| Paid / still to pay against a limit | `BudgetBar`, `BarLegend` |
| Steps over time (rate periods, payments) | `Timeline`, `TimelineItem` |
| Two or three options side by side | `SegmentedLinks` (changes the address), `SegmentedChoice` (form) |
| The best simulation; a warning beside it | `BestBadge`, `BestMark`, `WarningText` |
| A bank's logo or initials | `BankLogo` |
| An expense in a list | `ExpenseRow` |
| Month-by-month figures | `MonthByMonth` (list on phones, table from `md`) |

`components/ui` holds the shadcn primitives (`Button`, `Input`, `NativeSelect`, `Checkbox`, `Alert`, `Badge`, `Popover`, `AlertDialog`). Use them directly only when no house component fits.
