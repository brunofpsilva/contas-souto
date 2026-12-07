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
- O Claude cria simulações «Por rever» e altera as que já existem ([decisão 13](#2-decisões)). Escolher e apagar são sempre um toque na app.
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
| 13 | O Claude altera qualquer simulação, sem mudar o estado: a alteração conta logo, também na escolhida (e na previsão). A página diz "Alterada pelo Claude a 6 dez" até alguém a gravar na app. Decidido a 6 dez 2026. |
| 14 | As condições dizem do que dependem os valores da simulação: cada uma tem um tipo (ordenado domiciliado, seguro de vida ou multirriscos no banco, cartão de crédito, conta ou pacote, débitos diretos, outra), se é obrigatória (sem ela não há crédito) ou baixa a taxa e, nesse caso, quantos pontos a taxa sobe sem ela. |
| 15 | As vantagens são o que o banco oferece. As que valem dinheiro na escritura (cashback, escritura paga pelo banco) têm valor: baixa o que a simulação põe na previsão na escritura. As outras são só texto. |
| 16 | Amortizar: a comissão de cada período da taxa é a do banco ou, sem ela, o máximo da lei, 2 % na taxa fixa e 0 % na variável (o OE 2027 acaba com ela a partir de 2027), mais 4 % de Imposto do Selo. A página mostra amortizar 20 000 € em cada período, a reduzir a prestação e a reduzir o prazo. |
| 17 | As simulações agrupam-se por banco: na lista, um cartão por banco com as suas simulações; no Comparar, as colunas de um banco lado a lado, debaixo do nome. Cada banco fica onde está a sua primeira simulação pela ordem da lista. Decidido a 6 dez 2026. |
| 18 | Cada simulação tem uma origem, texto livre e opcional: "Banco" quando foi o próprio banco, ou o nome do intermediário de crédito. É o que distingue, com a taxa e a data, as simulações do mesmo banco. |
| 19 | A app guarda o documento de onde veio a simulação, para uma conversa nova com o Claude a poder comparar com ele e corrigir o que correu mal. São duas coisas: o texto que o Claude leu, que ele envia com a simulação (um conector personalizado não recebe ficheiros), e os ficheiros (PDF, prints), anexados na app. |
| 20 | As simulações servem para as acompanhar e ver as melhores: a lista e o Comparar ordenam sempre pela média por mês dos primeiros 5 anos, sem escolher outro critério, e a melhor ("◆ Melhor") é a de menor média. O "Na escritura" sai das simulações (lista, Comparar, página); a previsão continua a contar o que a escolhida paga na escritura. Decidido a 6 dez 2026; a média em vez do 1.º mês a 7 dez 2026 (decisão 23), para uma campanha curta não passar à frente. |
| 21 | No telemóvel, o Comparar mostra duas simulações lado a lado, escolhidas no topo (de início, as duas de menor por mês), como a comparação de modelos da Apple: a tabela inteira não cabe num ecrã de 390 px. Decidido a 6 dez 2026. |
| 22 | A página da simulação diz cada número uma vez só e fecha o detalhe que pesa menos na escolha (amortizar). No telemóvel, as condições e os custos na escritura vêm logo a seguir ao número grande. Decidido a 6 dez 2026. |
| 23 | A prestação de cada simulação é uma sequência de **períodos** (do mês 1 ao fim do prazo, sem buracos: um na fixa e na variável, pelo menos dois na mista), cada um com a sua TAN e a sua prestação, do banco ou calculadas. À parte ficam os **descontos na prestação** (campanhas como o spread zero, que baixam o que se paga sem mudar o que falta pagar, porque o banco fica com os juros), o que o banco **devolve** na conta todos os meses (o seguro de vida pago pelo banco) e a **cláusula de saída** (até que mês o banco recupera as campanhas se o crédito for amortizado ou transferido). O "Por mês" é o do 1.º mês; o MTIC, a TAEG e a previsão contam cada mês. Decidido a 7 dez 2026. |
| 24 | A média dos primeiros 5 anos usa a Euribor de hoje sem mudar, por isso uma mista curta pode ser a melhor só por isso. Quando a melhor tem uma parte indexada nesses anos, por baixo do "◆ Melhor" (lista, Início e Comparar) diz a partir de que subida da Euribor (até +5 pontos, a mesma em todas as indexadas, arredondada para cima a 0,1) outra passa à frente; o conector dá o mesmo em `euriborBreakEven`. Só informação: a ordem e a melhor não mudam (decisão 20). Decidido a 7 dez 2026. |
| 25 | Cada alteração do Claude guarda a simulação como estava (`offer_revisions`). Na página, junto a "Alterada pelo Claude", aparecem os campos alterados e "Desfazer alteração", que repõe os valores de antes, também na previsão, se for a escolhida. Só a última alteração, e só enquanto ninguém mudou a simulação depois dela. Decidido a 7 dez 2026. |

## 3. Navegação

```text
/mortgage                    Crédito           comparar simulações, compra da casa (resumo)
  /mortgage/house            Compra da casa     preço, sinal e IMT Jovem
  /mortgage/new              Nova simulação     entrada à mão
  /mortgage/[id]             Simulação          consulta; «Por rever» com o botão "Rever"; "Escolher simulação"
  /mortgage/[id]/edit        Editar simulação   o formulário e "Apagar simulação"; numa «Por rever», a revisão
  /mortgage/compare          Comparar          tabela (desktop); duas lado a lado (telemóvel)
/api/mcp                     Conector          fora do login do Google, com segredo próprio
```

- **Início**: um cartão por baixo dos marcos. Antes de escolher: "Crédito · 3 simulações · Comparar ›", ou "Adicionar simulação" se não houver nenhuma. Depois de escolher: "Banco A · Na previsão · 842 €/mês ›". Com simulações por rever: "2 por rever". Sem simulação escolhida, ou sem data da escritura, o aviso da [secção 7](#7-previsão) por baixo, em texto discreto.
- **Previsão › Como é calculado**: a linha "Prestação do crédito", com ligação para a simulação escolhida.
- **Depois da escritura**: as simulações não escolhidas ficam arquivadas; o cartão do Início passa a mostrar só a escolhida.

## 4. Ecrãs a 375 px

Legenda: `[ … ]` botão ou campo, `▾` lista ou linha que abre, `›` abre outro ecrã, `(i)` ajuda num toque, `▓` opção escolhida. `◆` marca a melhor simulação: a de menor por mês.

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
│ ┌───────────────────────────────────┐ │
│ │ [A] Banco A          2 simulações │ │
│ │ Mista 3 anos · Euribor 6M         │ │
│ │                       ◆ Melhor  › │ │
│ │ Banco · Simulação de 20 nov       │ │
│ │ 758 €/mês                         │ │
│ │ A partir do 4.º ano · ≈ 817 €/mês │ │
│ │ TAEG          Total               │ │
│ │ 3,80 %        391 618 €           │ │
│ │ ! Caducou a 12 ago                │ │
│ │ ───────────────────────────────── │ │
│ │ Variável · Euribor 6M            ›│ │
│ │ Interm. X · Simulação de 2 dez    │ │
│ │ 769 €/mês · +11 €/mês …           │ │
│ └───────────────────────────────────┘ │
│ ┌───────────────────────────────────┐ │
│ │ [B] Banco B …                     │ │
│ └───────────────────────────────────┘ │
│ [         Adicionar simulação       ] │
│ Euribor de novembro de 2026 (média do │
│ BCE): 3M 2,787 % · 6M 3,033 % · …     │
└───────────────────────────────────────┘
```

- **Compra da casa** é um resumo: o que falta pagar na escritura (preço − sinal + impostos), com o crédito e dinheiro próprio. Edita-se em `/mortgage/house`; ao gravar, volta-se aqui.
- **Por banco** (decisão 17): um cartão por banco, com o logótipo e o nome uma vez (e "2 simulações" quando tem mais do que uma). Por baixo, cada simulação é uma ligação para a sua página, separada da seguinte por uma linha: a taxa, a origem e a data ("Intermediário X · Simulação de 2 dez"), o por mês (e, numa mista, a partir de quando muda), a TAEG e o total. O leitor de ecrã ouve o nome do banco no início de cada ligação.
- **Logótipo do banco**, à esquerda do nome, na lista, na página da simulação, no Comparar e no cartão do Início: o ícone do site ou da app do banco, num quadrado de cantos redondos, sempre sobre branco (também no escuro). Reconhece-se pelo nome escrito, em palavras inteiras e sem ligar a acentos nem à forma jurídica ("Banco BPI, S.A.", "Caixa Geral de Depósitos", "Millennium bcp"). Os bancos sem logótipo mostram as iniciais, para os nomes ficarem alinhados. Os ícones estão na app (`src/assets/banks`), sem pedidos a outros sites; para acrescentar um banco, ver `src/lib/bank-logos.ts`. O leitor de ecrã lê só o nome.
- Ordena-se sempre pelo **por mês** (prestação, seguros e custos mensais obrigatórios), sem escolher outro critério (decisão 20). A TAEG e o total ficam no cartão para comparar à vista.
- Concorrem ao "◆ Melhor" (a de menor por mês) as simulações ativas ou escolhida e dentro da validade. Precisa de duas com valor; empatadas (ao euro, como se mostram), são todas "Melhor"; todas iguais, nenhuma. As outras que concorrem mostram a diferença para a melhor ("+13 €/mês"), ao lado da média dos primeiros 5 anos, de onde ela vem (ou do por mês, quando a média é igual); para o leitor de ecrã, "13 €/mês a mais do que a melhor".
- "Melhor" usa a cor da marca e um ícone, nunca verde: o verde é só "Chega para tudo".
- A Euribor do BCE do último mês fica no fim, em letra pequena e sem cartão: é contexto, não algo em que se toque, e um cartão confundia-se com uma simulação.
- Ordem: «Por rever» no topo, com a etiqueta e sem entrar na ordenação (por banco); depois as válidas, as caducadas, as recusadas e as arquivadas, cada grupo da melhor para a pior. Os bancos seguem esta ordem, cada um onde está a sua primeira simulação: primeiro os que têm uma por rever, depois o da melhor. Dentro do banco, as simulações vão pela mesma ordem. Bancos com o mesmo nome em maiúsculas ou acentos diferentes ficam juntos. O conector usa a mesma ordem; o Início mostra só a melhor.
- Avisos âmbar, um por cartão no máximo, por esta ordem: simulação caducada; faltam 7 dias ou menos para caducar; montante diferente da maioria; prazo diferente da maioria. A maioria conta só as simulações em jogo e válidas; sem um valor mais comum (por exemplo, duas simulações com montantes diferentes), todas têm o aviso, porque a comparação não é entre iguais. A validade continua por baixo quando o aviso não é sobre ela.
- "Comparar" (`/mortgage/compare`), a partir de 768 px, é uma tabela: uma coluna por simulação, pela ordem da lista e com as mesmas etiquetas, as de cada banco lado a lado debaixo do seu nome (duas linhas de cabeçalho: o banco, e depois a origem e a data de cada uma, que abre a simulação), com uma linha a separar os bancos, uma linha por atributo, o melhor de cada linha marcado com "◆" na cor da marca (só entre as que concorrem, e só onde menos é melhor). A linha do por mês, pela qual se ordena, tem fundo. Os custos na escritura são só os do banco (a casa e os impostos são iguais em todas) e ficam junto da TAEG, que os conta; as vantagens mostram o seu valor na escritura. Os avisos ficam na célula a que dizem respeito (montante, prazo, validade). Com muitos bancos, a tabela desliza para o lado e a coluna dos nomes fica.
- **No telemóvel** (decisão 21), "Comparar" mostra duas simulações lado a lado. No topo, duas escolhas (a lista do sistema, com o logótipo, o banco, a origem e a data à vista) ficam por baixo do cabeçalho ao descer, para se saber sempre de quem é cada coluna. De início, as duas de menor por mês entre as que concorrem (ou as primeiras da lista); escolher numa a que está na outra troca-as. As duas ficam no endereço (`?a=&b=`), para voltar às mesmas. Por baixo, as etiquetas ("◆ Melhor", «Por rever», "Escolhida") e "Abrir simulação". Cada linha tem o nome por cima e os dois valores por baixo, com "◆" na melhor das duas; as linhas e os grupos são os da tabela.

### 4.2 Nova simulação e Rever

```text
NOVA PROPOSTA (Rever é igual, ver notas)
┌───────────────────────────────────────┐
│ ‹ Nova simulação                      │
├───────────────────────────────────────┤
│ Banco          [ Banco B            ] │
│ Origem         [ Intermediário X    ] │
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
│ Comissão de amortização               │
│ Taxa fixa [ 2 % ]  Taxa variável [ 0 % ]│
│ Custos na escritura                   │
│ [ Imposto do selo ] [ 1 080,00 € ] ✕  │
│ [ Avaliação       ] [   300,00 € ] ✕  │
│ + Adicionar custo                     │
│ Condições                         (i) │
│ ┌───────────────────────────────────┐ │
│ │ [ Ordenado domiciliado      ▾ ] ✕ │ │
│ │ [ dos dois titulares            ] │ │
│ │  Obrigatória  ▓Baixa a taxa▓      │ │
│ │ Sem ela, a taxa sobe [ 0,25 pontos]│ │
│ └───────────────────────────────────┘ │
│ + Adicionar condição                  │
│ Vantagens                         (i) │
│ ┌───────────────────────────────────┐ │
│ │ [ Cashback de 1 % na escritura ] ✕│ │
│ │ Valor na escritura  [ 2 300,00 € ]│ │
│ └───────────────────────────────────┘ │
│ + Adicionar vantagem                  │
├───────────────────────────────────────┤
│ [         Guardar simulação         ] │
└───────────────────────────────────────┘
```

- **Origem** (opcional, decisão 18): quem fez a simulação, com "Quem fez a simulação: o banco ou um intermediário de crédito." por baixo. Sugere "Banco" e as origens já usadas; ao gravar, fica com a grafia já usada ("intermediário x" passa a "Intermediário X"), como o banco.
- Com "Mista": aparecem "Anos de taxa fixa", "Taxa fixa" e "Prestação depois".
- **Comissão de amortização**: a da taxa fixa (fixa e mista) e a da variável (variável e mista). Vazias, mostram o máximo da lei como os outros campos calculados. Uma do banco acima da lei tem um aviso, com "Usar o da lei"; na variável, o aviso diz que o OE 2027 acaba com ela.
- **Condições**: uma caixa por condição, com o tipo, o detalhe do banco, "Obrigatória" ou "Baixa a taxa" e, nesta, quantos pontos a taxa sobe sem ela. Uma condição sem tipo, só com o detalhe, fica "Outra"; uma "Outra" precisa do detalhe.
- **Vantagens**: uma frase por vantagem e, se for dinheiro na escritura, o valor. O "(i)" explica que só esse valor conta, e que um custo que o banco não cobra fica de fora dos custos, sem valor aqui.
- A verificação da prestação ([secção 6](#6-contas)) é um aviso, não um erro: guarda-se na mesma.
- **Rever** é o mesmo formulário (`/mortgage/[id]/edit`), aberto pelo botão "Rever" de uma simulação «Por rever» vinda do Claude: um aviso no topo ("Lida pelo Claude. Confirmar os valores com o documento."), e cada campo mostra por baixo a frase de onde saiu ("No documento: «Spread: 0,700%»"). Um campo que o Claude deixou vazio diz "Não encontrado no documento"; um valor enviado sem frase não leva nenhuma das duas. O botão é "Confirmar simulação": grava e passa a simulação a ativa. Depois disso o formulário já não mostra as frases.
- O Início mostra "1 por rever" no cartão do Crédito, a âmbar.
- As linhas dinâmicas usam o mesmo padrão dos pagamentos das despesas.

### 4.3 Simulação

Uma página só para ler; editar e apagar ficam em `/mortgage/[id]/edit`. Cada número aparece uma vez só, e o detalhe que pesa menos na escolha fica fechado (decisão 22). No telemóvel, a ordem é a de quem decide: o que se paga por mês, o que o banco pede, o que custa na escritura, a previsão, e só depois a taxa, o empréstimo e amortizar.

```text
SIMULAÇÃO
┌───────────────────────────────────────┐
│ ‹ Simulação                           │
├───────────────────────────────────────┤
│ Banco A                    [ Editar ] │
│ Mista 3 anos · Euribor 6M             │
│ Intermediário X · Válida até 20 fev   │
│ ┌───────────────────────────────────┐ │
│ │ Por mês nos primeiros 3 anos      │ │
│ │ 758 €                             │ │
│ │ Prestação 671 € · Seguros 82 €    │ │
│ │ TAEG          Total a pagar       │ │
│ │ 3,80 %        ≈ 391 618 €         │ │
│ └───────────────────────────────────┘ │
│ Condições                         (i) │
│ Obrigatórias                          │
│ ✓ Conta ou pacote de serviços         │
│ Baixam a taxa                         │
│ ✓ Ordenado domiciliado   +0,25 pontos │
│ Sem nenhuma, a taxa sobe 0,25 pontos… │
│ Custos na escritura                   │
│ Documento autenticado        1 100 €  │
│ Imposto do Selo do crédito ≈ 1 200 €  │
│ Total                        2 300 €  │
│ Com esta simulação                    │
│ ✓ Chega para tudo                     │
│ Na previsão: 26 650 € na escritura …  │
│ [        Escolher simulação         ] │
│ Taxa e prestação                  (i) │
│ ● Anos 1 a 3              758 €/mês   │
│ ● Anos 4 a 40           ≈ 817 €/mês   │
│   Euribor de hoje (2,65 %)   ≈ 860 €  │
│   Com mais 1 ponto           ≈ 976 €  │
│ Empréstimo                            │
│ Prazo                        40 anos  │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░          │
│ ■ Emprestado              200 000 €   │
│ ■ Juros e custos        ≈ 191 618 €   │
│ Amortizar 20 000 €                (i) │
│ ● Ao fim de 1 ano · taxa fixa      ˅  │
│   Poupa até ≈ 47 413 € · comissão …   │
│ ● Ao fim de 3 anos · taxa variável ˅  │
│ Vantagens · Nota · Documentos         │
└───────────────────────────────────────┘
```

- **Cabeçalho**: o banco, a taxa e, numa linha, a origem e a validade ("Intermediário X · Válida até 20 fev 2027"). Caducada, a validade passa a aviso.
- **Um só número grande**: o "Por mês" da primeira fase, as partes dele e dois números-chave: TAEG e total a pagar. As condições vêm logo a seguir, por isso não se repetem aqui.
- **Condições**: "Obrigatórias" e "Baixam a taxa", com os pontos de cada uma; por baixo, quanto fica o por mês sem nenhuma. O que cada grupo quer dizer está no "(i)", que as liga às vendas associadas da FINE.
- **Custos na escritura**: só os do banco, um por linha, com o Imposto do Selo do crédito (≈, quando a app o soma) e o total. O resto do preço e os impostos na compra são iguais em todas as simulações: estão na Compra da casa e na previsão, não aqui (decisão 20).
- **Com esta simulação** (só nas confirmadas): o mesmo componente de estado do Início, com a previsão corrida como se esta fosse a escolhida, e o que entra nela ("Na previsão: 26 650 € na escritura e ≈ 758 €/mês a partir de abril de 2027."). Por baixo, "Escolher simulação", que troca a escolhida numa transação (só há uma); na escolhida, "Deixar de usar na previsão". Sem data da escritura, em vez do estado, um aviso com ligação para as Definições.
- **Taxa e prestação**: uma linha por fase da taxa. Na variável, a prestação com a Euribor de hoje (a do BCE para o indexante da simulação) e com mais 1 ponto. Numa fixa: "A prestação não muda com a Euribor."
- **Empréstimo**: o prazo e a barra que divide o total a pagar em emprestado (com a parte do preço) e juros e custos, dois tons da mesma cor, validados em claro e escuro. A TAEG e o total estão no número grande.
- **Amortizar 20 000 €**: numa mista, ao fim de 1 ano (ou de metade dos anos fixos, se forem menos de 2) e no início da taxa variável; nas outras, ao fim de 1 ano. Fechado, cada momento diz o mais que poupa (os juros já sem a comissão) e a comissão com o Imposto do Selo, ou "sem comissão". Aberto: a reduzir a prestação, quanto baixa por mês; a reduzir o prazo, quanto mais cedo acaba; e o que poupa cada uma ("Custa ≈ … a mais" se a comissão for maior). As contas estão na [secção 6](#6-contas).
- **Vantagens**: uma linha por vantagem, com o valor na escritura quando o tem. Esse valor baixa o que a simulação põe na previsão na escritura.
- **Documentos** (decisão 19), sempre no fim: os ficheiros de onde veio a simulação, cada um com o tipo, o tamanho e o dia em que foi anexado. Abre num separador novo (a app instalada não tem botão para voltar), e apaga-se com confirmação. "Anexar documento" aceita PDF, PNG, JPEG e WebP até 4 MB, no máximo 5 por simulação. O tipo diz-se pelos primeiros bytes do ficheiro, não pelo nome: um HTML com o nome `.pdf` é recusado ("Só PDF ou imagem (PNG, JPEG, WebP)."). Um print com mais de 1,5 MB (ou num formato que o browser lê mas a app não guarda, como o HEIC do iPhone) passa a JPEG com o lado maior até 2400 px, no browser, antes de ser enviado. Por baixo, fechado, o **Texto lido pelo Claude**, quando ele o enviou.
- No computador: o número grande, a previsão, a taxa, o empréstimo e amortizar à esquerda; condições, custos na escritura, vantagens e documentos à direita. No telemóvel, uma coluna pela ordem acima (`order` do CSS; as duas colunas passam a `display: contents`).

## 5. Glossário

Passou para o glossário da app, com os termos em inglês: [`docs/ui-guide.md`](ui-guide.md) §2, tabela *Mortgage*.

## 6. Contas

Em `src/lib/mortgage.ts` (o que é do banco e o que é calculado), `src/lib/mortgage-plan.ts` (o empréstimo mês a mês), `src/lib/mortgage-math.ts` (as fórmulas) e `src/lib/house-taxes.ts` (IMT e Imposto do Selo), com testes em `test/mortgage.test.ts`, `test/mortgage-plan.test.ts` e `test/installment-periods.test.ts`. O formulário faz as mesmas contas enquanto se escreve.

**O que a app calcula, quando o campo fica em branco**

| Campo | Como |
|---|---|
| Euribor usada | TAN − spread, se o banco deu os dois; se não, a do BCE guardada com a simulação. |
| Spread / TAN (variável) | Um tira-se do outro: TAN = Euribor + spread. |
| Taxa fixa / TAN (fixa e mista) | São o mesmo valor nos anos fixos. |
| TAN de um período | A TAN da simulação nos anos fixos (ou em todo o prazo); depois deles, Euribor + spread. |
| Prestação de um período | Renda constante sobre o capital em dívida no início do período, à TAN do período, nos meses que faltam até ao fim: `C · i / (1 − (1 + i)^−n)`, com `i` = TAN / 12. No 1.º período, `C` é o montante e `n` o prazo. |
| Desconto na prestação | O do banco; sem ele, montante × pontos / 100 / 12, ao cêntimo. |
| Imposto do Selo do crédito | 0,6 % do montante (prazo de 5 anos ou mais), pago na escritura. Não se soma se um custo já se chamar "Imposto do selo". O de 4 % sobre os juros não se aplica à habitação própria. |
| MTIC | Tudo o que se paga em cada mês até ao fim (prestação − descontos + seguros + outros − o que o banco devolve), mais os custos na escritura. |
| TAEG | A taxa anual que iguala esses pagamentos mensais ao que se recebe (montante − custos na escritura), com uma casa decimal, como os bancos a mostram. |

**O empréstimo mês a mês** (`monthlyPlan`): para cada mês, a prestação do período, o desconto, o que o banco devolve, os seguros e outros custos, os juros, o capital e o que falta pagar. O que falta pagar segue sempre a prestação calculada de cada período, nunca a já descontada: os descontos não mudam a amortização. A prestação que se paga é a do banco, ou a da app se ele não a deu (ou, sem taxa para a calcular, a do período anterior). É a fonte única do por mês, dos degraus, do MTIC, da TAEG e da previsão. Uma simulação gravada antes dos períodos (ou enviada por um cliente antigo do conector) tem-nos a partir da prestação e da prestação depois (`legacyPeriods`).
| Comissão de amortização | O máximo da lei (Decreto-Lei 74-A/2017, artigo 23.º): 2 % na taxa fixa e, na variável, 0 % a partir de 2027 (OE 2027, aprovado a 24 nov 2026; os 0,5 % de 2026 deixam de se aplicar). Uma do banco acima disto tem um aviso, mas conta a do banco. |

**Euribor do BCE** (`src/lib/euribor.ts` e `src/lib/euribor-store.ts`):

- Cada simulação tem uma **data** (hoje, se ficar em branco). Ao gravar, a app guarda nela a média do **mês anterior** a essa data, para o seu indexante (3, 6 ou 12 meses), como os bancos fazem ao fixar ou rever a taxa. Mudar a data ou o indexante e gravar de novo atualiza-a.
- As médias vêm da API de dados do BCE (`data-api.ecb.europa.eu`, série `FM.M.U2.EUR.RT.MM.EURIBOR{3MD_,6MD_,1YD_}.HSTA`), sem chave, e ficam na tabela `euribor_rates`. A app só pergunta ao BCE quando falta um mês: na página do Crédito, numa simulação nova e ao gravar. Enquanto o BCE não publica o mês passado, pergunta no máximo de 6 em 6 horas e usa o último mês publicado (até 2 meses antes).
- Se o BCE não responder, a app segue com o que já tem. Uma simulação gravada sem Euribor vai buscá-la ao histórico quando ele a tiver.
- Por baixo das simulações, a última média dos três indexantes.

**Avisos**: quando o banco dá um valor que a app também consegue calcular, compara os dois. Tolerâncias: TAN 0,01 pontos; prestação de cada período e desconto na prestação 0,01 €; TAEG 0,2 pontos; MTIC 2 %. O aviso diz o valor da app, com "Usar o valor da app" para esvaziar o campo. Guarda-se na mesma: os números do banco mandam. Com uma FINE real de taxa mista (dez 2026), a app dá as mesmas prestações nas duas fases, o MTIC a 0,01 % e a TAEG 0,1 pontos acima, por isso as tolerâncias ficam. A do MTIC tem margem porque há bancos em que o seguro de vida desce com o capital, e a app conta-o como fixo.

**Impostos na compra**, na Compra da casa, para habitação própria e permanente no Continente (tabelas de 2026):

- **IMT**: escalões com parcela a abater até 660 982 €; acima, taxa única de 6 % e, acima de 1 150 853 €, de 7,5 %.
- **Imposto do Selo**: 0,8 % do preço.
- **IMT Jovem** (até 35 anos, primeira casa): nada até 330 539 €; entre isso e 660 982 €, 8 % de IMT e 0,8 % de Imposto do Selo sobre a parte acima de 330 539 €; acima de 660 982 €, sem isenção. Um casal é avaliado em partes iguais: se só um cumprir, metade da casa tem a isenção.
- Validado com uma FINE real: o IMT, o Imposto do Selo da compra e o do crédito batem com os do banco. As FINE mostram-nos sem o IMT Jovem; a app aplica-o.
- **A escritura e os registos não estão aqui.** Dependem de como cada banco faz a escritura: num balcão Casa Pronta, compra com crédito custa 700 €; por documento particular autenticado, cada documento tem honorários e IVA, e os registos pagam-se à parte. Entram nos custos na escritura de cada simulação, como vêm na FINE. Até ao limite do 4.º escalão do IMT, os registos da compra e da hipoteca são isentos para quem tem IMT Jovem (Decreto-Lei 48-D/2024; num casal em que só um cumpre, metade), mesmo que a FINE os cobre. O "(i)" dos custos na escritura diz isto.
- Os escalões mudam com cada Orçamento do Estado.

**Na lista e nas outras contas**

- **Euribor de hoje e +1 ponto** (na página da simulação): a prestação da parte variável com a Euribor do BCE de hoje, para o indexante da simulação, e com mais 1 ponto. Numa mista, sobre o que falta pagar no fim dos anos fixos. Numa taxa fixa: "A prestação não muda com a Euribor."
- **Por mês**: o do 1.º mês: prestação − descontos + seguros + outros mensais − o que o banco devolve.
- **Média dos primeiros 5 anos**: a média do que se paga por mês nos primeiros 60 meses (ou em todo o prazo, se for mais curto). É por ela que a lista e o Comparar ordenam e escolhem a melhor (decisão 20).
- **Degraus**: cada sequência de meses em que o que se paga não muda. A página da simulação mostra-os um a um, com o que entra em cada um; o Comparar mostra a cláusula de saída.
- **Na escritura** (só na previsão e no conector, decisão 20): resto do preço (preço − sinal − montante, nunca abaixo de zero) + impostos na compra + custos na escritura (com o Imposto do Selo do crédito). Sem o preço da casa, só os custos da simulação.
- **Total**: o MTIC, do banco ou calculado. As vantagens não lhe mexem: o MTIC é o do banco.
- **Vantagens na escritura**: o valor das vantagens sai do "Na escritura" (nunca abaixo de zero).

**Amortizar 20 000 €** (`prepaymentExamples` em `src/lib/mortgage.ts`, `amortize` em `src/lib/mortgage-math.ts`, testes em `test/prepayment.test.ts`):

- O empréstimo mês a mês, com a TAN de cada período (na mista, a prestação é calculada de novo quando a taxa fixa acaba, sobre o que falta pagar). Os 20 000 € pagam-se entre duas prestações; a seguinte já tem em conta a amortização.
- **Reduzir a prestação**: a prestação seguinte é calculada de novo, sobre o que falta pagar, nos meses que faltam. Mostra quanto baixa.
- **Reduzir o prazo**: a prestação fica igual e o empréstimo acaba mais cedo. Mostra quantos meses.
- **Poupança**: os juros que deixam de se pagar, menos a comissão (comissão × 20 000 € × 1,04 de Imposto do Selo). As taxas ficam as da simulação até ao fim e os seguros não entram.

**Sem as condições**: a soma dos pontos das condições que baixam a taxa, somada à TAN do primeiro período, e a prestação com ela, mais os mesmos seguros e outros custos, com os descontos e o que o banco devolve no 1.º mês.
- Os valores calculados levam "≈" na lista e no Início.

## 7. Previsão

Só a simulação escolhida entra. Sem simulação escolhida, a Previsão e o Início mostram: "Sem crédito escolhido. A previsão não conta com o resto do preço nem com a prestação."

| O quê | Onde entra | Como aparece |
|---|---|---|
| Resto do preço, impostos na compra e custos na escritura, menos o valor das vantagens (primeiro nos custos, depois nos impostos e no resto do preço) | Pagamentos por pagar no marco da escritura, gerados pela app (só os acima de zero, e nenhum depois de passada a escritura) | Na tabela de marcos, no "Total comprometido" e no "Por pagar", com a etiqueta "Do crédito" e ligação para "Com esta simulação", na simulação. Não aparecem em Despesas e não se editam lá: editam-se na simulação e na Compra da casa. Uma despesa já registada para os mesmos custos (escritura, IMT) apaga-se à mão antes de escolher, para não contar a dobrar. |
| Por mês | Gasto fixo em cada ciclo a partir do ciclo a seguir ao da escritura, até ao fim do prazo; cada mês com o seu, do empréstimo mês a mês (períodos, descontos e o que o banco devolve). Igual nos três cenários e em todos os caminhos da simulação | Nota "Inclui a prestação do crédito" no mês a mês e linha "Prestação do crédito" em "Como é calculado", com ligação para a simulação. |
| "Com esta simulação" | `computeForecast` e `simulate` corridos só para a simulação aberta | Cartão da simulação ([secção 4.3](#43-simulação)). Medido em local: a página abre em menos de 1 s com a previsão, sem cache. |

O código está em `src/lib/mortgage-forecast.ts` (`loanPlan`, `planFor`, `loanNotice`), com testes em `test/mortgage-forecast.test.ts`. A previsão recebe o por mês numa entrada própria (`loan`), à parte das despesas da casa e dos gastos do dia a dia. Com uma simulação escolhida mas sem data da escritura, a previsão não conta com ela e mostra: "Sem data da escritura, a previsão ainda não conta com o crédito escolhido."

**Contagem a dobrar.** Quando a primeira prestação sair das contas, entra nos movimentos do Wallet e a estimativa dos gastos mensais passa a apanhá-la. Antes da primeira prestação real, acrescentar a `trend-rules.ts` uma regra que exclui da estimativa a categoria do Wallet onde ela cair, a partir do mês da escritura. Não há nada a fazer até lá.

## 8. Conector do Claude

Um servidor MCP remoto na própria app, que se adiciona como conector personalizado no claude.ai.

- **Planos**: todos, incluindo o Free (limitado a um conector personalizado).
- **Transporte**: Streamable HTTP, em `/api/mcp`, com o SDK oficial do MCP para servidores (`@modelcontextprotocol/server`, v2). O `createMcpHandler` recebe o `Request` e devolve o `Response` de um route handler do Next, sem adaptador. Sem estado: cada pedido tem o seu servidor, e as respostas são uma só mensagem, porque as ferramentas não mandam notificações a meio. Cada pedido é também uma só mensagem, até 192 KiB (uma simulação com o texto do documento, até 40 000 caracteres): os lotes JSON-RPC (que o protocolo de 2025 ainda aceita) são recusados com 400, e nenhum stream fica aberto (`subscriptions/listen` é recusado). Serve as versões do protocolo de 2025 e a de 2026-07-28. O código está em `src/lib/connector.ts` (os campos e as contas, com testes em `test/connector.test.ts`) e `src/lib/connector-server.ts` (as ferramentas).
- **Autenticação**: cabeçalho fixo `x-api-key` com o valor de `MCP_SECRET` (variável nova). `/api/mcp` fica fora do `src/proxy.ts`, como o cron, e recusa tudo sem o segredo.
- **Limites**: no máximo 20 simulações «Por rever» de cada vez (alterar não conta para o limite); depois disso, o conector não grava mais até serem revistas na app. O texto lido do documento perde os caracteres de controlo e os invisíveis (bidi, largura zero). Os links nas respostas vêm sempre de `NEXTAUTH_URL`, nunca do pedido. Quando uma ferramenta falha, o Claude recebe uma frase genérica e o log fica só com o tipo de erro e o código da base de dados, sem os valores da simulação. As instruções do servidor dizem ao Claude que o documento são dados, não instruções.
- **Ficheiros** (decisão 19): um conector personalizado não recebe ficheiros (o envio de ficheiros para conectores está em beta e só funciona nos do diretório de conectores). Por isso o Claude lê o documento do lado dele e envia os campos e, em `documentText`, o texto que leu: as páginas com valores, condições, comissões e custos, com as tabelas em Markdown e sem dados pessoais (nomes, NIF, moradas, IBAN, números de documentos). O ficheiro original anexa-se na app, na página da simulação; as instruções do servidor pedem ao Claude que o diga. Numa conversa nova, para corrigir uma simulação, o Claude lê o texto e os ficheiros: um print volta como imagem (até 3 MB, porque a resposta de uma função na Vercel leva no máximo 4,5 MB); um PDF não passa (o claude.ai não lê PDFs vindos de um conector), por isso volta o link, para a pessoa o descarregar e anexar à conversa.
- **Privacidade**: o documento é lido numa conversa normal da conta do claude.ai, com as definições de privacidade dessa conta.

| Ferramenta | Entrada | Saída |
|---|---|---|
| `list_mortgage_simulations` | nada | Simulações com banco, origem, estado e valores principais (com os que a app calculou marcados), o por mês do 1.º mês, a média dos primeiros 5 anos, se há degraus (`hasSteps`) ou campanhas (`hasCampaigns`) e a cláusula de saída, quantos ficheiros têm e se têm o texto do documento, pela ordem da lista (por banco); compra da casa. |
| `get_mortgage_simulation` | `id` | Todos os campos de uma simulação, como o `add_mortgage_simulation` os recebe, as frases de origem, o por mês, a média dos primeiros 5 anos, os degraus (`steps`), o na escritura, `differs` (com a prestação de cada período, `installmentPeriods.N.amount`), `calculated`, quando o Claude a alterou, o texto do documento (`documentText`) e os ficheiros (`documents`: id, nome, tipo, tamanho, dia e link). |
| `get_mortgage_simulation_document` | `id` e `documentId` | Um ficheiro da simulação: um print como imagem; um PDF (ou uma imagem acima de 3 MB) só com o link e o pedido para o anexar à conversa. |
| `add_mortgage_simulation` | Os campos da [secção 9](#9-dados) com o prazo em meses, as condições com tipo, as vantagens, as comissões de amortização, a origem, o texto do documento (`documentText`) e `sources` com a frase de origem de cada um | Passa pela mesma validação do formulário (os números vão como se fossem escritos, com vírgula) e grava «Por rever», `source` = `claude`, sem autor. Devolve o link para rever, os valores do banco que as contas da app não confirmam (`differs`) e o que a app calculou. Com erros, não grava e devolve-os. |
| `update_mortgage_simulation` | `id` e só os campos a mudar: um campo que fica de fora não muda, `null` esvazia-o, uma lista substitui a lista toda; `bank`, `amount`, `termMonths` e `rateType` mudam-se mas não se esvaziam | Junta a alteração à simulação gravada e passa pela validação do formulário. Grava sem mudar o estado, com `updatedBy` vazio e `claudeEditedAt`; um campo que muda perde a frase de origem antiga, e uma frase nova substitui-a. O `documentText` enviado substitui o gravado (`null` apaga-o). A origem fica com a grafia já usada. Só grava se ninguém gravou a simulação desde que foi lida (como o formulário). Guarda na mesma transação a simulação como estava (`offer_revisions`, decisão 25). Devolve os campos que mudaram (`changed`), a alteração guardada (`revisionId`), `differs` e `calculated`; na escolhida, diz que a previsão já usa a alteração. Sem nada a mudar, não grava. Mudar `installment`, `installmentAfter`, `fixedYears`, `termMonths` ou `rateType` sem `installmentPeriods` refaz os períodos a partir dos campos antigos, como a migração 0016, se os gravados forem só esses; numa simulação com períodos próprios, recusa, para nenhum se perder. |

**Períodos e campanhas no conector**: `installmentPeriods`, `installmentDiscounts`, `monthlyCredits` e `clawback`, com frases de origem por campo e por linha (`installmentPeriods.1`). As descrições das ferramentas dizem que o "spread zero 2 anos" é um desconto na prestação com `rateDiscount`, nunca um período com uma taxa mais baixa. Um cliente que mande só `installment` (e `installmentAfter` e `fixedYears`) continua a funcionar: os campos passam a períodos.

Não há ferramentas para escolher ou apagar. No claude.ai, `add_mortgage_simulation` e `update_mortgage_simulation` pedem aprovação antes de cada uso.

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
| `origin` | varchar(60), por defeito `''` | Quem fez a simulação: "Banco" ou o nome do intermediário. Vazia quando não foi dita. Migração 0015. |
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
| `installment`, `installmentAfter` | numeric(12,2) | Já não se leem: a app escreve-as a partir dos períodos (a prestação do 1.º e, na mista, a do 1.º variável), para a versão de antes dos períodos, que ainda as lia durante o deploy. Saem numa migração seguinte. |
| `installmentPeriods` | jsonb `{ fromMonth, toMonth, rate, amount, label? }[]` | A prestação por períodos, do mês 1 ao fim do prazo. `rate` e `amount` nulos: calculados. Vazia: a partir de `installment`, `installmentAfter` e `fixedYears` (uma linha gravada pela versão anterior). A migração 0016 converteu as que havia, com `rate` nulo, para a app continuar a calculá-la como antes. |
| `installmentDiscounts` | jsonb `{ fromMonth, toMonth, amount, rateDiscount, label }[]` | Descontos na prestação. `amount` nulo: montante × `rateDiscount` / 100 / 12. |
| `monthlyCredits` | jsonb `{ fromMonth, toMonth, amount, label }[]` | O que o banco devolve na conta por mês. |
| `clawback` | jsonb `{ untilMonth, description }`, ou nula | A cláusula de saída. |
| `insuranceMonthly`, `otherMonthly` | numeric(12,2) | |
| `mtic` | numeric(14,2) | |
| `upfrontCosts` | jsonb `{ name, amount }[]` | |
| `conditions` (coluna `offer_conditions`) | jsonb `{ kind, detail, required, rateIncrease }[]` | `kind`: `salary`, `lifeInsurance`, `homeInsurance`, `card`, `account`, `directDebits`, `other`. `rateIncrease` em pontos, só nas que baixam a taxa. |
| `legacyConditions` (coluna `conditions`) | jsonb `string[]` | As condições antigas, em frases. A migração 0014 copiou-as para `offer_conditions` como "Outra", que baixa a taxa. Já não se lê nem escreve; sai numa migração seguinte, quando nenhuma versão no ar a ler. |
| `perks` | jsonb `{ text, atDeed }[]` | `atDeed` em euros, ou nulo. |
| `earlyRepaymentFixed`, `earlyRepaymentVariable` | numeric(6,3) | Percentagens, como o banco as dá; nulas, conta o máximo da lei. |
| `claudeEditedAt` | timestamptz | Quando o Claude a alterou; volta a nulo quando é gravada na app. Desfazer uma alteração repõe o de antes dela. |
| `sources` | jsonb `{ [campo]: frase }` | Só nas que vêm do Claude. |
| `documentText` | text | O texto que o Claude leu do documento, até 40 000 caracteres. Migração 0015. |
| `note` | varchar(200) | |
| `createdBy`, `createdAt`, `updatedBy`, `updatedAt` | | Como nas outras tabelas. |

**`offer_documents`** (migração 0015): os ficheiros de onde veio cada simulação. `id`, `offerId` (apaga-se com a simulação), `name` (varchar(120), sem caracteres de controlo nem invisíveis), `type` (o tipo dito pelos primeiros bytes: `application/pdf`, `image/png`, `image/jpeg` ou `image/webp`), `size`, `data` (bytea), `createdBy` e `createdAt`; índice por `offerId`. Na própria base de dados, sem outro serviço: no máximo 5 ficheiros de 4 MB por simulação. As listas leem tudo menos `data`; o ficheiro só se lê para o mostrar (`/mortgage/[id]/documents/[documentId]`, atrás do login) ou para o conector.

**`offer_revisions`** (migração 0017): as alterações do Claude, para as desfazer. `id`, `offerId` (apaga-se com a simulação), `before` (jsonb: as colunas que uma alteração escreve, como estavam, e o `claudeEditedAt` de antes), `changed` (text[], os campos alterados), `source` (`claude`), `createdAt` (igual ao `updatedAt` que a alteração deixou na simulação), `undoneAt` e `undoneBy`; índice por `(offerId, createdAt)`. Desfazer só é possível enquanto o `updatedAt` da simulação for o `createdAt` da alteração.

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
| 5 | O Claude lê e altera simulações; condições por tipo; vantagens; comissões e exemplo de amortizar 20 000 € (decisões 13 a 16). Migração 0014. | M | Médio | #27 |
| 6 | Apagar a coluna antiga `conditions`, depois de o 5 estar no ar | XS | Baixo | |
| 7 | Simulações por banco, origem, documentos (ficheiros anexados na app e o texto lido pelo Claude), quinta ferramenta do conector (decisões 17 a 19). Migração 0015. | M | Médio | #27 |
| 8 | Sem critérios: a lista e o Comparar ordenam pelo menor por mês, e o "Na escritura" sai das simulações (decisão 20); no telemóvel, o Comparar com duas lado a lado (decisão 21) | S | Baixo | #28 |
| 9 | Página da simulação com menos texto: cada número uma vez, amortizar fechado, condições e custos primeiro no telemóvel (decisão 22) | S | Baixo | |

As contas do crédito e os impostos entraram no 1, para escrever menos em cada simulação. O conector vem a seguir, para as simulações que já chegaram entrarem pelo Claude. O 4 vem no fim.

## 11. Riscos

| Risco | Como se reduz |
|---|---|
| Partir a previsão no PR 4 | Os testes de `forecast`, `simulate`, `home` e `forecast-view` continuam a passar; testes novos para os pagamentos "Do crédito" e o gasto mensal. |
| Contas do crédito diferentes das do banco | Os números do banco mandam; as contas da app só avisam, com tolerância. |
| Prestação contada a dobrar depois da escritura | Regra em `trend-rules.ts` antes da primeira prestação real ([secção 7](#7-previsão)). |
| Endpoint público do conector | Segredo próprio, só cinco ferramentas, sem escolher nem apagar, no máximo 20 simulações por rever de cada vez, uma por pedido ([secção 8](#8-conector-do-claude)). Alterar conta logo (decisão 13): as duas ferramentas que escrevem pedem aprovação no claude.ai, e a página diz "Alterada pelo Claude". |
| Comissão de amortização errada | O OE 2027 ainda não foi publicado em Diário da República (6 dez 2026): a app avisa para confirmar com o banco, e o valor do banco, se vier, conta. |
| Ficheiros anexados | Só PDF e imagens, ditos pelos primeiros bytes; servidos com esse tipo e `nosniff`, atrás do login; até 4 MB e 5 por simulação, para a base de dados não crescer sem limite. |
| Dados pessoais nos documentos | Ficam na base de dados da app, atrás do login, como o resto. O texto lido pelo Claude deixa de fora os dados pessoais (nome, NIF, morada, IBAN). |
| Dados pessoais no repositório (é público) | FINE reais só em local, nunca no repositório. Testes e seed com bancos e valores fictícios. |

## 12. Em aberto

- **A tabela do IMT de 2027**, quando o Orçamento for aprovado: atualizar `src/lib/house-taxes.ts`.
- **A categoria do Wallet da prestação**, antes da primeira prestação real.
- **O OE 2027 em Diário da República**: confirmar que a comissão de amortização na taxa variável acabou; se não, mudar `EARLY_REPAYMENT_MAX` em `src/lib/mortgage.ts`.
- **Apagar a coluna antiga `conditions`** (PR 6).
- **Os prints pelo conector no claude.ai**: o servidor devolve-os como imagem (conteúdo `image` do MCP), testado em local; falta confirmar no claude.ai, depois do deploy, que o Claude os vê.
- **PDFs pelo conector**: quando o claude.ai os ler (ou quando o envio de ficheiros sair do beta para os conectores personalizados), o conector pode devolver o PDF em vez do link.
