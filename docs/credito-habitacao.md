# Crédito habitação

Plano escrito a 4 dez 2026, no ramo `credito-habitacao-plano`. As decisões da [secção 2](#2-decisões) foram tomadas na mesma conversa.

A app responde a **"chega o dinheiro até à escritura e ao fim da obra, e quanto sobra?"**. O crédito mexe em três peças dessa resposta: o que se paga na escritura, um gasto mensal novo a partir dela, e a escolha entre bancos. Esta funcionalidade responde a **"que simulação escolher, e com ela chega o dinheiro?"**.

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
- O Claude só cria simulações «Por rever». Escolher e apagar são sempre um toque na app.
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
| 9 | Numa simulação, o que fica em branco é calculado pela app, quando dá: Euribor, spread, TAN, prestação, TAEG, MTIC e Imposto do Selo do crédito ([secção 6](#6-contas)). O valor do banco ganha sempre; se não bater certo com as contas, aparece um aviso. |
| 10 | A Compra da casa calcula o IMT e o Imposto do Selo da compra, com o IMT Jovem (nenhum, metade ou toda a casa; por defeito, toda). Só habitação própria e permanente no Continente. A escritura e os registos dependem de como cada banco faz a escritura (Casa Pronta, documento particular autenticado, notário): entram nos custos na escritura de cada simulação, como vêm na FINE. |
| 11 | Só se registam as simulações recebidas: sem fases (aprovação, FINE) e sem versões ligadas entre si. Cada simulação nova de um banco fica como mais uma na lista. |
| 12 | A Euribor vem do BCE, sem nada escrito à mão. Cada simulação tem uma data e guarda a média do mês anterior a essa data, para o seu indexante: uma simulação antiga fica com a Euribor do seu tempo ([secção 6](#6-contas)). |

## 3. Navegação

```text
/mortgage                    Crédito           comparar simulações, compra da casa (resumo)
  /mortgage/house            Compra da casa     preço, sinal e IMT Jovem
  /mortgage/new              Nova simulação     entrada à mão
  /mortgage/[id]             Simulação          consulta; «Por rever» com o botão "Rever"; "Escolher simulação"
  /mortgage/[id]/edit        Editar simulação   o formulário e "Apagar simulação"; numa «Por rever», a revisão
  /mortgage/compare          Comparar          tabela lado a lado (desktop)
/api/mcp                     Conector          fora do login do Google, com segredo próprio
```

- **Início**: um cartão por baixo dos marcos. Antes de escolher: "Crédito · 3 simulações · Comparar ›", ou "Adicionar simulação" se não houver nenhuma. Depois de escolher: "Banco A · Na previsão · 842 €/mês ›". Com simulações por rever: "2 por rever". Sem simulação escolhida, ou sem data da escritura, o aviso da [secção 7](#7-previsão) por baixo, em texto discreto.
- **Previsão › Como é calculado**: a linha "Prestação do crédito", com ligação para a simulação escolhida.
- **Depois da escritura**: as simulações não escolhidas ficam arquivadas; o cartão do Início passa a mostrar só a escolhida.

## 4. Ecrãs a 375 px

Legenda como no `redesenho-ux.md`. `◆` marca a melhor simulação pelo critério escolhido.

### 4.1 Crédito

```text
CRÉDITO
┌───────────────────────────────────────┐
│ ‹ Crédito                (olho) (def) │
├───────────────────────────────────────┤
│ Compra da casa             [ Editar ] │
│ ┌───────────────────────────────────┐ │
│ │ Preço                   250 000 € │ │
│ │ Sinal pago             −25 000 €  │ │
│ │ Impostos na compra            0 € │ │
│ │ IMT Jovem em toda a casa          │ │
│ │ Falta pagar (i)       225 000 €   │ │
│ └───────────────────────────────────┘ │
│ Simulações                            │
│ ┌──────────┬────────────┬───────────┐ │
│ │▓▓Mensal▓▓│Na escritura│   Total   │ │
│ └──────────┴────────────┴───────────┘ │
│ ┌───────────────────────────────────┐ │
│ │ Banco A               ◆ Melhor  › │ │
│ │ Mista 3 anos · Euribor 6M         │ │
│ │ 758 €/mês                         │ │
│ │ A partir do 4.º ano · ≈ 817 €/mês │ │
│ │ Na escritura  TAEG     Total      │ │
│ │ 26 689 €      3,80 %   391 618 €  │ │
│ │ ! Caducou a 12 ago                │ │
│ └───────────────────────────────────┘ │
│ ┌───────────────────────────────────┐ │
│ │ Banco B …                         │ │
│ └───────────────────────────────────┘ │
│ ┌───────────────────────────────────┐ │
│ │ Euribor de novembro de 2026       │ │
│ │ Média do BCE                      │ │
│ │ 3M 2,787 %  6M 3,033 %  12M 3,314 %│ │
│ └───────────────────────────────────┘ │
│ [         Adicionar simulação       ] │
└───────────────────────────────────────┘
```

- **Compra da casa** é um resumo: o que falta pagar na escritura (preço − sinal + impostos), com o crédito e dinheiro próprio. Edita-se em `/mortgage/house`; ao gravar, volta-se aqui.
- Cada simulação é um cartão que abre a sua página: por mês (e, numa mista, a partir de quando muda), e os três números da comparação.
- **Logótipo do banco**, à esquerda do nome, na lista, na página da simulação, no Comparar e no cartão do Início: o ícone do site ou da app do banco, num quadrado de cantos redondos, sempre sobre branco (também no escuro). Reconhece-se pelo nome escrito, em palavras inteiras e sem ligar a acentos nem à forma jurídica ("Banco BPI, S.A.", "Caixa Geral de Depósitos", "Millennium bcp"). Os bancos sem logótipo mostram as iniciais, para os nomes ficarem alinhados. Os ícones estão na app (`src/assets/banks`), sem pedidos a outros sites; para acrescentar um banco, ver `src/lib/bank-logos.ts`. O leitor de ecrã lê só o nome.
- Três critérios: **Mensal** (prestação, seguros e custos mensais obrigatórios), **Na escritura** (resto do preço, impostos e custos na escritura), **Total** (MTIC). O critério fica no endereço (`?sort=deed`, `?sort=total`; sem nada, Mensal), para voltar à mesma ordem. Só aparecem com duas simulações ou mais fora de «Por rever».
- Concorrem ao "◆ Melhor" as simulações ativas ou escolhida e dentro da validade. Precisa de duas com valor; empatadas (ao euro, como se mostram), são todas "Melhor"; todas iguais, nenhuma. As outras que concorrem mostram a diferença para a melhor ("+13 €/mês"); para o leitor de ecrã, "13 €/mês a mais do que a melhor".
- "Melhor" usa a cor da marca e um ícone, nunca verde: o verde é só "Chega para tudo".
- Ordem: «Por rever» no topo, com a etiqueta e sem entrar na ordenação (por banco); depois as válidas, as caducadas, as recusadas e as arquivadas, cada grupo da melhor para a pior. O Início e o conector usam a mesma ordem, por Mensal.
- Avisos âmbar, um por cartão no máximo, por esta ordem: simulação caducada; faltam 7 dias ou menos para caducar; montante diferente da maioria; prazo diferente da maioria. A maioria conta só as simulações em jogo e válidas; sem um valor mais comum (por exemplo, duas simulações com montantes diferentes), todas têm o aviso, porque a comparação não é entre iguais. A validade continua por baixo quando o aviso não é sobre ela.
- A partir de 768 px, "Comparar" abre a tabela (`/mortgage/compare`): uma coluna por banco, pela ordem da lista e com as mesmas etiquetas, uma linha por atributo, o melhor de cada linha marcado com "◆" na cor da marca (só entre as que concorrem, e só onde menos é melhor). A linha do critério escolhido tem fundo. Os avisos ficam na célula a que dizem respeito (montante, prazo, validade). Com muitos bancos, a tabela desliza para o lado e a coluna dos nomes fica.

### 4.2 Nova simulação e Rever

```text
NOVA PROPOSTA (Rever é igual, ver notas)
┌───────────────────────────────────────┐
│ ‹ Nova simulação                      │
├───────────────────────────────────────┤
│ Banco          [ Banco B            ] │
│ Data simulação [ 15/10/2026         ] │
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
│ [         Guardar simulação         ] │
└───────────────────────────────────────┘
```

- Com "Mista": aparecem "Anos de taxa fixa", "Taxa fixa" e "Prestação depois".
- A verificação da prestação ([secção 6](#6-contas)) é um aviso, não um erro: guarda-se na mesma.
- **Rever** é o mesmo formulário (`/mortgage/[id]/edit`), aberto pelo botão "Rever" de uma simulação «Por rever» vinda do Claude: um aviso no topo ("Lida pelo Claude. Confirmar os valores com o documento."), e cada campo mostra por baixo a frase de onde saiu ("No documento: «Spread: 0,700%»"). Um campo que o Claude deixou vazio diz "Não encontrado no documento"; um valor enviado sem frase não leva nenhuma das duas. O botão é "Confirmar simulação": grava e passa a simulação a ativa. Depois disso o formulário já não mostra as frases.
- O Início mostra "1 por rever" no cartão do Crédito, a âmbar.
- As linhas dinâmicas usam o mesmo padrão dos pagamentos das despesas.

### 4.3 Simulação

Uma página só para ler; editar e apagar ficam em `/mortgage/[id]/edit`. A ordem segue o "Loan Estimate" dos EUA, testado com consumidores: primeiro o que pesa no orçamento (por mês, na escritura), as prestações por períodos e só depois os termos do empréstimo.

```text
SIMULAÇÃO
┌───────────────────────────────────────┐
│ ‹ Simulação                           │
├───────────────────────────────────────┤
│ Banco A                    [ Editar ] │
│ Mista 3 anos · Euribor 6M             │
│ ! Caducou a 12 ago                    │
│ ┌───────────────────────────────────┐ │
│ │ Por mês nos primeiros 3 anos      │ │
│ │ 758 €                             │ │
│ │ Prestação 671 € · Seguros 82 €    │ │
│ │ Na escritura  TAEG    Total a pagar│ │
│ │ 26 689 €      3,80 %  ≈ 391 618 € │ │
│ └───────────────────────────────────┘ │
│ Taxa e prestação                  (i) │
│ ● Anos 1 a 3              758 €/mês   │
│   Taxa fixa de 2,60 %                 │
│ ● Anos 4 a 40           ≈ 817 €/mês   │
│   Euribor 2,647 % + spread 0,50 %     │
│   Com a Euribor de hoje ≈ 860 €/mês   │
│   Se subir mais 1 ponto ≈ 976 €/mês   │
│ Empréstimo                            │
│ Montante 200 000 € · 80 % do preço    │
│ Total a pagar           ≈ 391 618 €   │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░          │
│ ■ Emprestado · ■ Juros e custos       │
│ Nos 3 anos de taxa fixa: 27 297 €     │
│ pagos, dos quais 8 875 € abatem a     │
│ dívida.                               │
│ Na escritura                      (i) │
│ Resto do preço, impostos, custos…     │
│ Condições · Nota                      │
└───────────────────────────────────────┘
```

- **Um só número grande**: o "Por mês" da primeira fase. Por baixo, três números-chave: na escritura, TAEG e total a pagar.
- **Taxa e prestação**: uma linha por fase da taxa. Na variável, a prestação com a Euribor de hoje (a do BCE para o indexante da simulação) e com mais 1 ponto. Numa fixa: "A prestação não muda com a Euribor."
- **Empréstimo**: a barra divide o total a pagar em emprestado e juros e custos (dois tons da mesma cor, validados em claro e escuro). Nos anos fixos (ou nos primeiros 5, nas outras taxas): quanto se paga e quanto abate a dívida.
- No computador: por mês, taxa e empréstimo à esquerda; na escritura e condições à direita.
- **Com esta simulação** (só nas confirmadas): o mesmo componente de estado do Início, com a previsão corrida como se esta fosse a escolhida, e o que entra nela ("Entram na previsão 26 650 € na escritura e ≈ 758 € por mês a partir de abril de 2027."). Por baixo, "Escolher simulação", que troca a escolhida numa transação (só há uma). Na escolhida, o botão é "Deixar de usar na previsão" e a frase começa por "É esta que conta na previsão." Sem data da escritura, em vez do estado, um aviso com ligação para as Definições.

## 5. Glossário

Acrescenta ao do `redesenho-ux.md`.

| Termo | Definição | Não usar |
|---|---|---|
| **Crédito** | A página e o empréstimo da casa. | Empréstimo, hipoteca |
| **Simulação** | O que um banco enviou com as condições do crédito, registada na app. | Proposta, oferta |
| **Por rever** / **Escolhida** | Estados de uma simulação. "Por rever" só vem do Claude. | Rascunho, selecionada |
| **Prestação** | O valor mensal do crédito, sem seguros. Só se usa no crédito. | (nas despesas é "Pagamento") |
| **Pagamento** | Cada parte de uma despesa paga em várias vezes. | Prestação, parcela |
| **Por mês** | Prestação, seguros e outros custos mensais obrigatórios. | Custo mensal real |
| **Na escritura** | Resto do preço, impostos na compra e custos na escritura. Também o nome do critério da lista. | À cabeça |
| **Melhor** | A simulação que ganha pelo critério escolhido, entre as válidas e confirmadas. Cor da marca e "◆". | Recomendada, vencedora |
| **Resto do preço** | Preço − sinal − montante do crédito. Nunca negativo. | Entrada |
| **Compra da casa** | Preço, sinal e IMT Jovem. | |
| **Calculado** | Valor que a app tira dos outros, num campo deixado em branco. Nas listas leva "≈". | Estimado, automático |
| **Euribor do BCE** | A média de cada mês, publicada pelo BCE, por indexante. Cada simulação guarda a do mês anterior à sua data. | Euribor de referência |

## 6. Contas

Em `src/lib/mortgage.ts` (o que é do banco e o que é calculado), `src/lib/mortgage-math.ts` (as fórmulas) e `src/lib/house-taxes.ts` (IMT e Imposto do Selo), com testes em `test/mortgage.test.ts`. O formulário faz as mesmas contas enquanto se escreve.

**O que a app calcula, quando o campo fica em branco**

| Campo | Como |
|---|---|
| Euribor usada | TAN − spread, se o banco deu os dois; se não, a do BCE guardada com a simulação. |
| Spread / TAN (variável) | Um tira-se do outro: TAN = Euribor + spread. |
| Taxa fixa / TAN (fixa e mista) | São o mesmo valor nos anos fixos. |
| Prestação | Renda constante: `C · i / (1 − (1 + i)^−n)`, com `i` = TAN / 12 e `n` = prazo em meses. |
| Prestação depois (mista) | A mesma fórmula sobre o capital em dívida no fim dos anos fixos, com Euribor + spread e os meses que faltam. |
| Imposto do Selo do crédito | 0,6 % do montante (prazo de 5 anos ou mais), pago na escritura. Não se soma se um custo já se chamar "Imposto do selo". O de 4 % sobre os juros não se aplica à habitação própria. |
| MTIC | Todas as prestações, seguros e outros custos mensais até ao fim, mais os custos na escritura. |
| TAEG | A taxa anual que iguala os pagamentos mensais ao que se recebe (montante − custos na escritura), com uma casa decimal, como os bancos a mostram. |

**Euribor do BCE** (`src/lib/euribor.ts` e `src/lib/euribor-store.ts`):

- Cada simulação tem uma **data** (hoje, se ficar em branco). Ao gravar, a app guarda nela a média do **mês anterior** a essa data, para o seu indexante (3, 6 ou 12 meses), como os bancos fazem ao fixar ou rever a taxa. Mudar a data ou o indexante e gravar de novo atualiza-a.
- As médias vêm da API de dados do BCE (`data-api.ecb.europa.eu`, série `FM.M.U2.EUR.RT.MM.EURIBOR{3MD_,6MD_,1YD_}.HSTA`), sem chave, e ficam na tabela `euribor_rates`. A app só pergunta ao BCE quando falta um mês: na página do Crédito, numa simulação nova e ao gravar. Enquanto o BCE não publica o mês passado, pergunta no máximo de 6 em 6 horas e usa o último mês publicado (até 2 meses antes).
- Se o BCE não responder, a app segue com o que já tem. Uma simulação gravada sem Euribor vai buscá-la ao histórico quando ele a tiver.
- Por baixo das simulações, a última média dos três indexantes.

**Avisos**: quando o banco dá um valor que a app também consegue calcular, compara os dois. Tolerâncias: TAN 0,01 pontos; prestação 1 € ou 0,5 %; TAEG 0,2 pontos; MTIC 2 %. O aviso diz o valor da app, com "Usar o valor da app" para esvaziar o campo. Guarda-se na mesma: os números do banco mandam. Com uma FINE real de taxa mista (dez 2026), a app dá as mesmas prestações nas duas fases, o MTIC a 0,01 % e a TAEG 0,1 pontos acima, por isso as tolerâncias ficam. A do MTIC tem margem porque há bancos em que o seguro de vida desce com o capital, e a app conta-o como fixo.

**Impostos na compra**, na Compra da casa, para habitação própria e permanente no Continente (tabelas de 2026):

- **IMT**: escalões com parcela a abater até 660 982 €; acima, taxa única de 6 % e, acima de 1 150 853 €, de 7,5 %.
- **Imposto do Selo**: 0,8 % do preço.
- **IMT Jovem** (até 35 anos, primeira casa): nada até 330 539 €; entre isso e 660 982 €, 8 % de IMT e 0,8 % de Imposto do Selo sobre a parte acima de 330 539 €; acima de 660 982 €, sem isenção. Um casal é avaliado em partes iguais: se só um cumprir, metade da casa tem a isenção.
- Validado com uma FINE real: o IMT, o Imposto do Selo da compra e o do crédito batem com os do banco. As FINE mostram-nos sem o IMT Jovem; a app aplica-o.
- **A escritura e os registos não estão aqui.** Dependem de como cada banco faz a escritura: num balcão Casa Pronta, compra com crédito custa 700 €; por documento particular autenticado, cada documento tem honorários e IVA, e os registos pagam-se à parte. Entram nos custos na escritura de cada simulação, como vêm na FINE. Até ao limite do 4.º escalão do IMT, os registos da compra e da hipoteca são isentos para quem tem IMT Jovem (Decreto-Lei 48-D/2024; num casal em que só um cumpre, metade), mesmo que a FINE os cobre. O "(i)" dos custos na escritura diz isto.
- Os escalões mudam com cada Orçamento do Estado.

**Na lista e nas outras contas**

- **Euribor de hoje e +1 ponto** (na página da simulação): a prestação da parte variável com a Euribor do BCE de hoje, para o indexante da simulação, e com mais 1 ponto. Numa mista, sobre o que falta pagar no fim dos anos fixos. Numa taxa fixa: "A prestação não muda com a Euribor."
- **Por mês**: prestação + seguros + outros mensais. Numa mista, a dos anos fixos.
- **Na escritura**: resto do preço (preço − sinal − montante, nunca abaixo de zero) + impostos na compra + custos na escritura (com o Imposto do Selo do crédito). Sem o preço da casa, só os custos da simulação.
- **Total**: o MTIC, do banco ou calculado.
- Os valores calculados levam "≈" na lista e no Início.

## 7. Previsão

Só a simulação escolhida entra. Sem simulação escolhida, a Previsão e o Início mostram: "Sem crédito escolhido. A previsão não conta com o resto do preço nem com a prestação."

| O quê | Onde entra | Como aparece |
|---|---|---|
| Resto do preço, impostos na compra e custos na escritura | Pagamentos por pagar no marco da escritura, gerados pela app (só os acima de zero, e nenhum depois de passada a escritura) | Na tabela de marcos, no "Total comprometido" e no "Por pagar", com a etiqueta "Do crédito" e ligação para a simulação. Não aparecem em Despesas e não se editam lá: editam-se na simulação e na Compra da casa. Uma despesa já registada para os mesmos custos (escritura, IMT) apaga-se à mão antes de escolher, para não contar a dobrar. |
| Por mês | Gasto fixo em cada ciclo a partir do ciclo a seguir ao da escritura, até ao fim do prazo; numa mista, cada período com o seu. Igual nos três cenários e em todos os caminhos da simulação | Nota "Inclui a prestação do crédito" no mês a mês e linha "Prestação do crédito" em "Como é calculado", com ligação para a simulação. |
| "Com esta simulação" | `computeForecast` e `simulate` corridos só para a simulação aberta | Cartão da simulação ([secção 4.3](#43-simulação)). Medido em local: a página abre em menos de 1 s com a previsão, sem cache. |

O código está em `src/lib/mortgage-forecast.ts` (`loanPlan`, `planFor`, `loanNotice`), com testes em `test/mortgage-forecast.test.ts`. A previsão recebe o por mês numa entrada própria (`loan`), à parte das despesas da casa e dos gastos do dia a dia. Com uma simulação escolhida mas sem data da escritura, a previsão não conta com ela e mostra: "Sem data da escritura, a previsão ainda não conta com o crédito escolhido."

**Contagem a dobrar.** Quando a primeira prestação sair das contas, entra nos movimentos do Wallet e a estimativa dos gastos mensais passa a apanhá-la. Antes da primeira prestação real, acrescentar a `trend-rules.ts` uma regra que exclui da estimativa a categoria do Wallet onde ela cair, a partir do mês da escritura. Não há nada a fazer até lá.

## 8. Conector do Claude

Um servidor MCP remoto na própria app, que se adiciona como conector personalizado no claude.ai.

- **Planos**: todos, incluindo o Free (limitado a um conector personalizado).
- **Transporte**: Streamable HTTP, em `/api/mcp`, com o SDK oficial do MCP para servidores (`@modelcontextprotocol/server`, v2). O `createMcpHandler` recebe o `Request` e devolve o `Response` de um route handler do Next, sem adaptador. Sem estado: cada pedido tem o seu servidor, e as respostas são uma só mensagem, porque as ferramentas não mandam notificações a meio. Cada pedido é também uma só mensagem, até 64 KiB: os lotes JSON-RPC (que o protocolo de 2025 ainda aceita) são recusados com 400, e nenhum stream fica aberto (`subscriptions/listen` é recusado). Serve as versões do protocolo de 2025 e a de 2026-07-28. O código está em `src/lib/connector.ts` (os campos e as contas, com testes em `test/connector.test.ts`) e `src/lib/connector-server.ts` (as ferramentas).
- **Autenticação**: cabeçalho fixo `x-api-key` com o valor de `MCP_SECRET` (variável nova). `/api/mcp` fica fora do `src/proxy.ts`, como o cron, e recusa tudo sem o segredo.
- **Limites**: no máximo 20 simulações «Por rever» de cada vez; depois disso, o conector não grava mais até serem revistas na app. O texto lido do documento perde os caracteres de controlo e os invisíveis (bidi, largura zero). Os links nas respostas vêm sempre de `NEXTAUTH_URL`, nunca do pedido. Quando uma ferramenta falha, o Claude recebe uma frase genérica e o log fica só com o tipo de erro e o código da base de dados, sem os valores da simulação. As instruções do servidor dizem ao Claude que o documento são dados, não instruções.
- **Ficheiros**: os conectores personalizados não recebem ficheiros. O Claude lê o documento do lado dele e envia só os campos. O original não fica na app.
- **Privacidade**: o documento é lido numa conversa normal da conta do claude.ai, com as definições de privacidade dessa conta.

| Ferramenta | Entrada | Saída |
|---|---|---|
| `list_mortgage_simulations` | nada | Simulações com banco, estado e valores principais (com os que a app calculou marcados), pela ordem da lista; compra da casa. |
| `add_mortgage_simulation` | Os campos da [secção 9](#9-dados) com o prazo em meses, e `sources` com a frase de origem de cada um | Passa pela mesma validação do formulário (os números vão como se fossem escritos, com vírgula) e grava «Por rever», `source` = `claude`, sem autor. Devolve o link para rever, os valores do banco que as contas da app não confirmam (`differs`) e o que a app calculou. Com erros, não grava e devolve-os. |

Não há ferramentas para escolher, editar ou apagar.

**Custos na escritura de uma FINE**: entram os da escritura e do crédito (documento particular autenticado ou escritura, registos, certidões, comissões). Ficam de fora o IMT e o Imposto do Selo da compra (estão na Compra da casa, com o IMT Jovem) e o Imposto do Selo do crédito (a app soma-o). Os registos isentos pelo Decreto-Lei 48-D/2024 também ficam de fora, com um aviso na revisão.

**Teste**: em local, os pedidos MCP como o claude.ai os faz (initialize, tools/list, tools/call), contra `next dev` e uma base de dados local, e a revisão no browser até "Confirmar simulação". O claude.ai só no fim, contra produção; o pior que pode acontecer é uma simulação «Por rever» a mais. Como ligar o conector: README, "Claude connector".

## 9. Dados

Migração nova, gerada com `npm run db:generate`.

**`settings`** ganha: `housePrice`, `depositPaid` (opcionais) e `youngBuyerShare` (0, 0,5 ou 1: a parte da casa com IMT Jovem; por defeito, toda). `referenceEuribor` ficou sem uso (a Euribor passou para cada simulação). Saiu do `schema.ts` num PR de arrumação e a coluna sai na migração do PR 2. Não pode sair no mesmo deploy, porque as migrações correm antes de a versão nova entrar no ar, e a anterior ainda a lia.

**`mortgage_offers`**

| Campo | Tipo | Notas |
|---|---|---|
| `id` | identity | |
| `bank` | varchar(60) | Texto livre, como a entidade das despesas. |
| `status` | enum `review`, `active`, `chosen`, `rejected`, `archived` | Só uma `chosen` (índice único parcial). |
| `source` | enum `manual`, `claude` | |
| `receivedOn` | date | Data da simulação. Nas gravadas sem ela, conta o dia em que foram gravadas. |
| `validUntil` | date | |
| `amount` | numeric(12,2) | |
| `termMonths` | integer | |
| `rateType` | enum `variable`, `fixed`, `mixed` | |
| `rateIndex` | enum `euribor_3m`, `euribor_6m`, `euribor_12m` | Nula na fixa. |
| `indexValue`, `spread`, `fixedRate`, `tan`, `taeg` | numeric(6,3) | Percentagens. `indexValue` é a Euribor que o banco diz ter usado. |
| `referenceEuribor` | numeric(6,3) | A do BCE para o indexante, no mês anterior a `receivedOn`. Nula na fixa ou se o BCE não respondeu. |
| `fixedYears` | integer | Só na mista. |
| `installment`, `installmentAfter` | numeric(12,2) | Opcionais: sem valor, são calculadas. `installmentAfter` só na mista. |
| `insuranceMonthly`, `otherMonthly` | numeric(12,2) | |
| `mtic` | numeric(14,2) | |
| `upfrontCosts` | jsonb `{ name, amount }[]` | |
| `conditions` | jsonb `string[]` | |
| `sources` | jsonb `{ [campo]: frase }` | Só nas que vêm do Claude. |
| `note` | varchar(200) | |
| `createdBy`, `createdAt`, `updatedBy`, `updatedAt` | | Como nas outras tabelas. |

**`euribor_rates`**: `rateIndex`, `month` (`YYYY-MM`), `value` (numeric(6,3)) e `updatedAt`; chave `(rateIndex, month)`. As médias mensais do BCE, a partir de janeiro de 2024 (ou antes, se uma simulação o pedir).

## 10. Plano por PRs

Cada PR deixa a app a funcionar e passa `typecheck`, `lint` e `test`. Textos sempre em `pt.ts` e `en.ts`.

| # | PR | Tamanho | Risco | Feito |
|---|---|---|---|---|
| 0 | "Pagamento" nas despesas e este documento | XS | Nenhum | #16 |
| 1 | Compra da casa com IMT e Imposto do Selo, tabela das simulações, Nova simulação com os campos calculados, lista em `/mortgage`, cartão no Início | M | Baixo | #17, #18 (Euribor do BCE), #19 (página da simulação) |
| 2 | Conector: `/api/mcp`, duas ferramentas, «Por rever» e ecrã Rever. Apaga a coluna `settings.reference_euribor`. | S–M | Médio | #21 (apaga a coluna), #22 |
| 3 | Ordenação por Mensal, Na escritura e Total, avisos na lista, Comparar no desktop (a Euribor +1 ponto já está na página da simulação) | M | Médio | #23 |
| 4 | Escolher simulação → previsão: pagamentos "Do crédito", gasto mensal, "Com esta simulação", aviso sem crédito | M | Alto | #24 |

As contas do crédito e os impostos entraram no 1, para escrever menos em cada simulação. O conector vem a seguir, para as simulações que já chegaram entrarem pelo Claude. O 4 vem no fim.

## 11. Riscos

| Risco | Como se reduz |
|---|---|
| Partir a previsão no PR 4 | Os testes de `forecast`, `simulate`, `home` e `forecast-view` continuam a passar; testes novos para os pagamentos "Do crédito" e o gasto mensal. |
| Contas do crédito diferentes das do banco | Os números do banco mandam; as contas da app só avisam, com tolerância. |
| Prestação contada a dobrar depois da escritura | Regra em `trend-rules.ts` antes da primeira prestação real ([secção 7](#7-previsão)). |
| Endpoint público do conector | Segredo próprio, só duas ferramentas, só grava simulações por rever, no máximo 20 de cada vez, uma por pedido ([secção 8](#8-conector-do-claude)). |
| Dados pessoais no repositório (é público) | FINE reais só em local, nunca no repositório. Testes e seed com bancos e valores fictícios. |

## 12. Em aberto

- **A tabela do IMT de 2027**, quando o Orçamento for aprovado: atualizar `src/lib/house-taxes.ts`.
- **A categoria do Wallet da prestação**, antes da primeira prestação real.
