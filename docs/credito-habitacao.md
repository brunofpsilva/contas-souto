# Crédito habitação

Plano escrito a 4 dez 2026, no ramo `credito-habitacao-plano`. As decisões da [secção 2](#2-decisões) foram tomadas na mesma conversa.

A app responde a **"chega o dinheiro até à escritura e ao fim da obra, e quanto sobra?"**. O crédito mexe em três peças dessa resposta: o que se paga na escritura, um gasto mensal novo a partir dela, e a escolha entre bancos. Esta funcionalidade responde a **"que proposta escolher, e com ela chega o dinheiro?"**.

## Índice

1. [Princípio](#1-princípio)
2. [Decisões](#2-decisões)
3. [Navegação](#3-navegação)
4. [Ecrãs a 375 px](#4-ecrãs-a-375-px)
5. [Glossário](#5-glossário)
6. [Contas](#6-contas)
7. [Previsão](#7-previsão)
8. [Conector do Claude](#8-conector-do-claude)
9. [Dados](#9-dados)
10. [Plano por PRs](#10-plano-por-prs)
11. [Riscos](#11-riscos)
12. [Em aberto](#12-em-aberto)

---

## 1. Princípio

**O Claude lê, a app decide.**

- Ler FINE e prints é feito pelo Claude, na app do Claude, com a subscrição, através de um conector. Não há créditos da API nem leitor de documentos dentro da app.
- Rever, comparar, escolher e ver o efeito na previsão é feito na Contas Souto, que é o sítio comum aos dois e funciona sem o Claude.
- O Claude só cria propostas «Por rever». Escolher e apagar são sempre um toque na app.
- Os números que contam na comparação são os do banco (prestação, TAEG, MTIC). As contas da app servem para confirmar, simular a Euribor e calcular a entrada; nunca substituem os números do banco.

## 2. Decisões

| # | Decisão |
|---|---|
| 1 | O crédito é entregue todo na escritura, sem tranches. A prestação começa no mês a seguir à escritura. |
| 2 | O sinal e as obras já pagos não estão registados. Não mudam a previsão (as despesas pagas já saíram das contas). Podem ser registados como despesas pagas, só para o total comprometido. |
| 3 | O resto do preço (preço − sinal − montante do crédito) passa a ser calculado pela app e pago na escritura. Hoje a previsão não conta com ele. |
| 4 | A renda continua até ao fim da obra. Entre a escritura e o fim da obra há renda e prestação ao mesmo tempo. Os gastos mensais já incluem a renda: nada muda. |
| 5 | Nas despesas, "Prestação 1/3" passa a "Pagamento 1/3" (só em português). "Prestação" fica só para o crédito. Feito neste ramo. |
| 6 | Sem LLM dentro da app. A leitura é feita pelo Claude através de um conector MCP, com a subscrição. A entrada à mão fica sempre disponível. |
| 7 | O crédito não é um separador. É uma sub-página, com entrada pelo Início. |
| 8 | A prestação real ainda não sai do Wallet. A regra para não a contar a dobrar nos gastos mensais fica para quando sair a primeira ([secção 7](#7-previsão)). |
| 9 | Numa proposta, o que fica em branco é calculado pela app, quando dá: Euribor, spread, TAN, prestação, TAEG, MTIC e Imposto do Selo do crédito ([secção 6](#6-contas)). O valor do banco ganha sempre; se não bater certo com as contas, aparece um aviso. |
| 10 | A Compra da casa calcula o IMT e o Imposto do Selo da compra, com o IMT Jovem (nenhum, metade ou toda a casa). Só habitação própria e permanente no Continente. |

## 3. Navegação

```text
/mortgage                    Crédito           comparar propostas, compra da casa
  /mortgage/new              Nova proposta     entrada à mão
  /mortgage/[id]             Proposta          detalhe, rever (?review=1), escolher
  /mortgage/compare          Comparar          tabela lado a lado (desktop)
/api/mcp                     Conector          fora do login do Google, com segredo próprio
```

- **Início**: um cartão por baixo dos marcos. Antes de escolher: "Crédito · 3 propostas · Comparar ›", ou "Adicionar proposta" se não houver nenhuma. Depois de escolher: "Banco A · 842 €/mês ›". Com propostas por rever: "2 por rever".
- **Previsão › Como é calculado**: a linha "Prestação do crédito", com ligação para a proposta escolhida.
- **Depois da escritura**: as propostas não escolhidas ficam arquivadas; o cartão do Início passa a mostrar só a escolhida.

## 4. Ecrãs a 375 px

Legenda como no `redesenho-ux.md`. `◆` marca a melhor proposta pelo critério escolhido.

### 4.1 Crédito

```text
CRÉDITO
┌───────────────────────────────────────┐
│ ‹ Crédito                (olho) (def) │
├───────────────────────────────────────┤
│ Compra da casa                        │
│ ┌───────────────────────────────────┐ │
│ │ Preço                   250 000 € │ │
│ │ Sinal pago               25 000 € │ │
│ │ Euribor de referência    2,45 %   │ │
│ │                        [ Editar ] │ │
│ └───────────────────────────────────┘ │
│ Propostas                             │
│ ┌───────────┬───────────┬───────────┐ │
│ │▓▓Mensal▓▓▓│ À cabeça  │   Total   │ │
│ └───────────┴───────────┴───────────┘ │
│ ┌───────────────────────────────────┐ │
│ │ Banco A · Mista 5 anos   ◆ Melhor │ │
│ │ 842 €/mês              TAEG 3,9 % │ │
│ │ ✓ Escolhida · válida até 12 jan   │ │
│ ├───────────────────────────────────┤ │
│ │ Banco B · Variável 12M            │ │
│ │ 861 €/mês    +19 €     TAEG 4,1 % │ │
│ │ 2 versões · spread 0,95 → 0,85 %  │ │
│ ├───────────────────────────────────┤ │
│ │ Banco C · Variável 6M             │ │
│ │ 868 €/mês    +26 €     TAEG 4,0 % │ │
│ │ ! Montante diferente: 175 000 €   │ │
│ └───────────────────────────────────┘ │
│ [         Adicionar proposta        ] │
└───────────────────────────────────────┘
```

- Três critérios: **Mensal** (prestação, seguros e custos mensais obrigatórios), **À cabeça** (resto do preço e custos na escritura), **Total** (MTIC). Cada proposta mostra a diferença para a melhor.
- "Melhor" usa a cor da marca e um ícone, nunca verde: o verde é só "Chega para tudo".
- Avisos âmbar, um por linha no máximo: montante ou prazo diferentes da maioria, proposta caducada, faltam 7 dias ou menos para caducar.
- Propostas «Por rever» aparecem no topo, com a etiqueta e sem entrar na ordenação.
- A partir de 768 px, "Comparar" abre a tabela: uma coluna por banco, uma linha por atributo, o melhor de cada linha marcado.

### 4.2 Nova proposta e Rever

```text
NOVA PROPOSTA (Rever é igual, ver notas)
┌───────────────────────────────────────┐
│ ‹ Nova proposta                       │
├───────────────────────────────────────┤
│ Banco          [ Banco B            ] │
│ Fase           Simulação▓FINE▓Aprovada│
│ Válida até     [ 12/01/2027         ] │
│ Montante       [ 180 000,00       € ] │
│ Prazo          [ 420 ] meses · 35 anos│
│ Tipo           ▓Variável▓ Fixa  Mista │
│ Indexante      [ Euribor 12 meses ▾ ] │
│ Spread         [ 0,85             % ] │
│ TAN            [ 3,30             % ] │
│ TAEG           [ 3,95             % ] │
│ Prestação      [ 812,40           € ] │
│  ! Com estes valores dá 798 €.        │
╞════ dobra · 667 px · botões fixos ════╡
│ Seguros por mês  [ 38,20          € ] │
│ Outros por mês   [ 3,50           € ] │
│ MTIC             [ 312 480,00     € ] │
│ Custos na escritura                   │
│ [ Imposto do selo ] [ 1 080,00 € ] ✕  │
│ [ Avaliação       ] [   300,00 € ] ✕  │
│ + Adicionar custo                     │
│ Condições                             │
│ [ Domiciliar ordenado             ] ✕ │
│ + Adicionar condição                  │
├───────────────────────────────────────┤
│ [         Guardar proposta          ] │
└───────────────────────────────────────┘
```

- Com "Mista": aparecem "Anos de taxa fixa", "Taxa fixa" e "Prestação depois".
- A verificação da prestação ([secção 6](#6-contas)) é um aviso, não um erro: guarda-se na mesma.
- **Rever** é o mesmo formulário, aberto a partir de uma proposta «Por rever» vinda do Claude: um aviso no topo ("Lida pelo Claude. Confirmar os valores."), e cada campo mostra por baixo a frase de onde saiu. Um campo que não estava no documento fica vazio, com "Não encontrado no documento". O botão é "Confirmar proposta".
- As linhas dinâmicas usam o mesmo padrão dos pagamentos das despesas.

### 4.3 Proposta

```text
PROPOSTA
┌───────────────────────────────────────┐
│ ‹ Banco A                             │
├───────────────────────────────────────┤
│ Com esta proposta                     │
│ ┌───────────────────────────────────┐ │
│ │ ✓ Cerca de 85 % de chegar ao fim  │ │
│ │   da obra com a reserva intacta   │ │
│ │ Na escritura            −6 840 €  │ │
│ │ Por mês, desde a escritura −842 € │ │
│ │ Depois da obra            7 649 € │ │
│ │ [       Escolher proposta       ] │ │
│ └───────────────────────────────────┘ │
│ Mista 5 anos · 180 000 € · 35 anos    │
│ Prestação 812 € · seguros 30 €        │
│ Se a Euribor subir 1 ponto: +98 €/mês │
│ Condições: ordenado domiciliado       │
│ Válida até 12 jan · faltam 8 dias     │
│ ▸ Versões (2)                         │
│ [ Editar ]  [ Apagar proposta ]       │
└───────────────────────────────────────┘
```

- O cartão de cima usa o mesmo componente de estado do Início.
- "Escolher proposta" troca a escolhida (só há uma). Na escolhida, o botão é "Deixar de usar na previsão".
- "Versões" lista as anteriores do mesmo banco, com o que mudou.

## 5. Glossário

Acrescenta ao do `redesenho-ux.md`.

| Termo | Definição | Não usar |
|---|---|---|
| **Crédito** | A página e o empréstimo da casa. | Empréstimo, hipoteca |
| **Proposta** | O que um banco enviou: simulação, aprovação ou FINE. | Simulação (genérico), oferta |
| **Fase** | Simulação, Aprovada ou FINE. | |
| **Por rever** / **Escolhida** | Estados de uma proposta. "Por rever" só vem do Claude. | Rascunho, selecionada |
| **Prestação** | O valor mensal do crédito, sem seguros. Só se usa no crédito. | (nas despesas é "Pagamento") |
| **Pagamento** | Cada parte de uma despesa paga em várias vezes. | Prestação, parcela |
| **Por mês** | Prestação, seguros e outros custos mensais obrigatórios. | Custo mensal real |
| **Na escritura** | Resto do preço mais custos na escritura. | À cabeça (só no segmento) |
| **Resto do preço** | Preço − sinal − montante do crédito. Nunca negativo. | Entrada |
| **Compra da casa** | Preço, sinal, Euribor de referência e IMT Jovem. | |
| **Calculado** | Valor que a app tira dos outros, num campo deixado em branco. Nas listas leva "≈". | Estimado, automático |
| **Euribor de referência** | O valor usado para comparar e simular. Um só, escrito à mão. | |

## 6. Contas

Em `src/lib/mortgage.ts` (o que é do banco e o que é calculado), `src/lib/mortgage-math.ts` (as fórmulas) e `src/lib/house-taxes.ts` (IMT e Imposto do Selo), com testes em `test/mortgage.test.ts`. O formulário faz as mesmas contas enquanto se escreve.

**O que a app calcula, quando o campo fica em branco**

| Campo | Como |
|---|---|
| Euribor usada | TAN − spread, se o banco deu os dois; se não, a Euribor de referência. |
| Spread / TAN (variável) | Um tira-se do outro: TAN = Euribor + spread. |
| Taxa fixa / TAN (fixa e mista) | São o mesmo valor nos anos fixos. |
| Prestação | Renda constante: `C · i / (1 − (1 + i)^−n)`, com `i` = TAN / 12 e `n` = prazo em meses. |
| Prestação depois (mista) | A mesma fórmula sobre o capital em dívida no fim dos anos fixos, com Euribor + spread e os meses que faltam. |
| Imposto do Selo do crédito | 0,6 % do montante (prazo de 5 anos ou mais), pago na escritura. Não se soma se um custo já se chamar "Imposto do selo". O de 4 % sobre os juros não se aplica à habitação própria. |
| MTIC | Todas as prestações, seguros e outros custos mensais até ao fim, mais os custos na escritura. |
| TAEG | A taxa anual que iguala os pagamentos mensais ao que se recebe (montante − custos na escritura), com uma casa decimal, como os bancos a mostram. |

**Avisos**: quando o banco dá um valor que a app também consegue calcular, compara os dois. Tolerâncias: TAN 0,01 pontos; prestação 1 € ou 0,5 %; TAEG 0,2 pontos; MTIC 2 %. O aviso diz o valor da app, com "Usar o valor da app" para esvaziar o campo. Guarda-se na mesma: os números do banco mandam. As tolerâncias da TAEG e do MTIC afinam-se com uma FINE real, porque o seguro de vida desce com o capital e a app conta-o como fixo.

**Impostos na compra**, na Compra da casa, para habitação própria e permanente no Continente (tabelas de 2026):

- **IMT**: escalões com parcela a abater até 660 982 €; acima, taxa única de 6 % e, acima de 1 150 853 €, de 7,5 %.
- **Imposto do Selo**: 0,8 % do preço.
- **IMT Jovem** (até 35 anos, primeira casa): nada até 330 539 €; entre isso e 660 982 €, 8 % de IMT e 0,8 % de Imposto do Selo sobre a parte acima de 330 539 €; acima de 660 982 €, sem isenção. Um casal é avaliado em partes iguais: se só um cumprir, metade da casa tem a isenção.
- Os escalões mudam com cada Orçamento do Estado.

**Na lista e nas outras contas**

- **Euribor +1 ponto**: a mesma conta com a taxa variável mais 1 ponto. Numa taxa fixa: "Não muda".
- **Por mês**: prestação + seguros + outros mensais. Numa mista, a dos anos fixos.
- **Na escritura**: resto do preço + custos na escritura (com o Imposto do Selo do crédito).
- **Total**: o MTIC, do banco ou calculado.
- Os valores calculados levam "≈" na lista e no Início.

## 7. Previsão

Só a proposta escolhida entra. Sem proposta escolhida, a Previsão e o Início mostram: "Sem crédito escolhido. A previsão não conta com o resto do preço nem com a prestação."

| O quê | Onde entra | Como aparece |
|---|---|---|
| Resto do preço e custos na escritura | Pagamentos por pagar no marco da escritura, gerados pela app | Na tabela de marcos e no "Por pagar", com a etiqueta "Do crédito". Não aparecem em Despesas e não se editam lá: editam-se na proposta. |
| Por mês | Gasto fixo em cada mês a partir do mês a seguir à escritura, igual em todos os caminhos da simulação | Linha "Crédito" no mês a mês e em "Como é calculado". |
| "Com esta proposta" | `computeForecast` e `simulate` corridos para cada proposta | Cartão da proposta. Medir o tempo com 5 propostas antes de decidir se é preciso guardar em cache. |

**Contagem a dobrar.** Quando a primeira prestação sair das contas, entra nos movimentos do Wallet e a estimativa dos gastos mensais passa a apanhá-la. Antes da primeira prestação real, acrescentar a `trend-rules.ts` uma regra que exclui da estimativa a categoria do Wallet onde ela cair, a partir do mês da escritura. Não há nada a fazer até lá.

## 8. Conector do Claude

Um servidor MCP remoto na própria app, que se adiciona como conector personalizado no claude.ai.

- **Planos**: todos, incluindo o Free (limitado a um conector personalizado).
- **Transporte**: Streamable HTTP, em `/api/mcp`. A biblioteca escolhe-se depois de ler os docs do Next 16 em `node_modules/next/dist/docs/`.
- **Autenticação**: cabeçalho fixo `x-api-key` com o valor de `MCP_SECRET` (variável nova). `/api/mcp` fica fora do `src/proxy.ts`, como o cron, e recusa tudo sem o segredo.
- **Ficheiros**: os conectores personalizados não recebem ficheiros. O Claude lê o documento do lado dele e envia só os campos. O original não fica na app.
- **Privacidade**: o documento é lido numa conversa normal da conta do claude.ai, com as definições de privacidade dessa conta.

| Ferramenta | Entrada | Saída |
|---|---|---|
| `listar_propostas` | nada | Propostas com banco, fase, estado, versões e valores principais; compra da casa. |
| `adicionar_proposta` | Os campos da [secção 9](#9-dados), cada um com a frase de origem; opcional `substitui` (id da versão anterior) | Grava «Por rever». Devolve os avisos da verificação e o link para rever. |

Não há ferramentas para escolher, editar ou apagar.

**Teste**: em local, ligar o Claude Code a `http://localhost:3000/api/mcp` com uma base de dados local. O claude.ai só no fim, contra produção; o pior que pode acontecer é uma proposta «Por rever» a mais.

## 9. Dados

Migração nova, gerada com `npm run db:generate`.

**`settings`** ganha: `housePrice`, `depositPaid`, `referenceEuribor` (todos opcionais) e `youngBuyerShare` (0, 0,5 ou 1: a parte da casa com IMT Jovem).

**`mortgage_offers`**

| Campo | Tipo | Notas |
|---|---|---|
| `id` | identity | |
| `bank` | varchar(60) | Texto livre, como a entidade das despesas. |
| `phase` | enum `simulation`, `approved`, `fine` | |
| `status` | enum `review`, `active`, `chosen`, `rejected`, `archived` | Só uma `chosen` (índice único parcial). |
| `source` | enum `manual`, `claude` | |
| `replacesId` | → `mortgage_offers.id` | Versão anterior do mesmo banco. |
| `receivedOn`, `validUntil` | date | |
| `amount` | numeric(12,2) | |
| `termMonths` | integer | |
| `rateType` | enum `variable`, `fixed`, `mixed` | |
| `rateIndex` | enum `euribor_3m`, `euribor_6m`, `euribor_12m` | Nula na fixa. |
| `indexValue`, `spread`, `fixedRate`, `tan`, `taeg` | numeric(6,3) | Percentagens. |
| `fixedYears` | integer | Só na mista. |
| `installment`, `installmentAfter` | numeric(12,2) | Opcionais: sem valor, são calculadas. `installmentAfter` só na mista. |
| `insuranceMonthly`, `otherMonthly` | numeric(12,2) | |
| `mtic` | numeric(14,2) | |
| `upfrontCosts` | jsonb `{ name, amount }[]` | |
| `conditions` | jsonb `string[]` | |
| `sources` | jsonb `{ [campo]: frase }` | Só nas que vêm do Claude. |
| `note` | varchar(200) | |
| `createdBy`, `createdAt`, `updatedBy`, `updatedAt` | | Como nas outras tabelas. |

## 10. Plano por PRs

Cada PR deixa a app a funcionar e passa `typecheck`, `lint` e `test`. Textos sempre em `pt.ts` e `en.ts`.

| # | PR | Tamanho | Risco |
|---|---|---|---|
| 0 | "Pagamento" nas despesas e este documento | XS | Nenhum |
| 1 | Compra da casa com IMT e Imposto do Selo, tabela das propostas, Nova proposta com os campos calculados, lista em `/mortgage`, cartão no Início | M | Baixo |
| 2 | Conector: `/api/mcp`, duas ferramentas, «Por rever» e ecrã Rever | S–M | Médio |
| 3 | Ordenação por Mensal, Na escritura e Total, avisos na lista, Euribor +1 ponto, Comparar no desktop, versões | M | Médio |
| 4 | Escolher proposta → previsão: pagamentos "Do crédito", gasto mensal, "Com esta proposta", aviso sem crédito | M | Alto |

As contas do crédito e os impostos entraram no 1, para escrever menos em cada proposta. O conector vem a seguir, para as simulações que já chegaram entrarem pelo Claude. O 4 vem no fim.

## 11. Riscos

| Risco | Como se reduz |
|---|---|
| Partir a previsão no PR 4 | Os testes de `forecast`, `simulate`, `home` e `forecast-view` continuam a passar; testes novos para os pagamentos "Do crédito" e o gasto mensal. |
| Contas do crédito diferentes das do banco | Os números do banco mandam; as contas da app só avisam, com tolerância. |
| Prestação contada a dobrar depois da escritura | Regra em `trend-rules.ts` antes da primeira prestação real ([secção 7](#7-previsão)). |
| Endpoint público do conector | Segredo próprio, só duas ferramentas, só grava propostas por rever. |
| Dados pessoais no repositório (é público) | FINE reais só em local, nunca no repositório. Testes e seed com bancos e valores fictícios. |

## 12. Em aberto

- **Uma FINE real**, para afinar as tolerâncias dos avisos e confirmar a TAEG calculada. Fica fora do repositório.
- **A tabela do IMT de 2027**, quando o Orçamento for aprovado: atualizar `src/lib/house-taxes.ts`.
- **A categoria do Wallet da prestação**, antes da primeira prestação real.
