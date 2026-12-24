# Avaliador de plugins e skills

Um app que roda no seu computador e ajuda a decidir se vale a pena instalar um plugin ou uma skill do Claude Code.

Você cola um link do GitHub (ou escreve um nome), e o app:

1. baixa uma cópia, sem rodar nada dela;
2. examina os arquivos com regras próprias e com o SkillSpector (um programa que procura padrões perigosos);
3. pede ao Claude uma auditoria, apenas lendo os arquivos;
4. se você quiser, faz um teste prático: quatro rodadas, duas sem e duas com o plugin;
5. mostra um relatório com nota e veredito, e pergunta se você deseja instalar.

O app **nunca instala nem desinstala** nada. Quando você responde "Sim", ele mostra o passo a passo.

## O que você precisa

| Programa | Para que serve |
|---|---|
| [Node.js](https://nodejs.org) 20 ou mais novo | Rodar o app. Para o teste prático de código, use o Node 25 ou mais novo, que também bloqueia a rede durante a conferência. |
| [Git](https://git-scm.com) | Baixar os repositórios. |
| [Claude Code](https://claude.com/claude-code), já conectado à sua conta | Fazer a auditoria e o teste. |
| SkillSpector (ferramenta da NVIDIA, no GitHub) | Procurar padrões perigosos. |

Não é preciso instalar pacotes do Node: o app não usa nenhum.

## Como abrir

No Windows, dê um duplo clique em `iniciar.cmd`. O navegador abre em `http://127.0.0.1:4317`. A janela preta fecha sozinha e o app continua ligado, escondido. Para desligar, use o botão **Desligar o app**, no alto da página. Se foi sem querer, o botão **Ligar de novo** funciona por 5 minutos; depois disso, abra o `iniciar.cmd`. Se você só fechar a aba, ele se desliga sozinho depois de 30 minutos, quando não há avaliação em andamento.

Também dá para abrir pelo terminal, dentro da pasta do projeto:

```
node servidor.js
```

## Custo

Os valores em US$ são **estimativas a preço de API**. Na assinatura do Claude você não paga esse valor à parte: ele consome o limite de uso do plano. A auditoria tem limite de US$ 1,50. O teste prático tem limite de US$ 4,50 e só começa quando você pede.

## Verificações do próprio app

Antes de qualquer IA, o app procura sinais conhecidos de risco: instruções que mandam rodar programas sem perguntar, download seguido de execução, programas prontos, arquivos compactados, conteúdo codificado ou escondido. Eles aparecem no relatório com o arquivo e a linha. Não encontrar nada não prova que é seguro.

## Quando o teste prático é permitido

Só para itens feitos de texto e imagens. Se houver programas, ganchos ou servidores, o teste fica bloqueado: seria preciso um ambiente isolado, que o app ainda não tem. Durante o teste, o Claude só lê e escreve arquivos; não roda programas, não acessa a internet e não abre a sua pasta de usuário.

## Como o veredito é decidido

As regras ficam no código (`lib/veredito.js`), não no modelo. A ordem de importância é segurança, utilidade, qualidade e custo.

| Situação | Veredito |
|---|---|
| Achado crítico (do app ou da auditoria) ou "Não instalar" | Descartar (sem teste) |
| Falta examinar algo importante, ou o SkillSpector falhou | Análise incompleta (sem nota) |
| Sem teste, teste incompleto ou plugin não acionado | Não testado na prática |
| Nota 1 ou 2 | Descartar |
| Nota 3 | Manter, provisório, só com um ganho que as rodadas sem o plugin não tiveram; senão Descartar |
| Nota 4 | Manter, provisório |
| Nota 5 | Manter, se nenhum teste falhou, não há risco sem solução e o custo é até 1,5 vez; senão Manter, provisório |

No fim do teste, o Claude dá uma nota de 1 a 5 a cada entrega **sem saber qual usou o plugin**. A nota do plugin vem da diferença entre a média com (B) e sem (A):

| Nota | Quando |
|---|---|
| 1 | B passou em menos verificações, ou ficou 0,5 ponto ou mais abaixo de A |
| 2 | Diferença menor que 0,5 e nenhum ganho exclusivo |
| 3 | Diferença de 0,5 a menos de 1, ou um ganho exclusivo |
| 4 | Diferença de 1 ponto ou mais |
| 5 | Diferença de 1 ou mais, todas as entregas B acima de todas as A e com nota 4 ou 5 |

Sem teste, a nota vem só da auditoria: 1 (não instalar), 3 (há ressalvas ou pontos de atenção) ou 4 (seguro).

## Onde ficam os dados

Na pasta `dados/`, que não vai para o GitHub:

- `copias/`: os repositórios baixados;
- `testes/`: as pastas usadas no teste prático;
- `relatorios/`: os relatórios e as suas escolhas.

O botão "Apagar cópia baixada" remove as cópias e as pastas de teste daquele item. O relatório continua salvo.

## Cuidados

- O teste prático segue as instruções do item de verdade. As proteções reduzem o risco, mas não acabam com ele.
- Ao instalar, o app fixa a versão analisada quando o Claude Code permite (2.1.324 ou mais novo). No marketplace oficial não dá: o app avisa quando a versão mudou.
- Depois de atualizar o app, clique em **Desligar o app** e abra o `iniciar.cmd` de novo.
- A auditoria e o SkillSpector podem errar. O veredito ajuda, mas não garante segurança.
- São só 2 rodadas de cada; o resultado pode variar.
- O app aceita apenas endereços do `github.com`, e somente ramos cujo nome não tem `/`.

## Testes do app

```
node --test "testes/*.test.js"
```

Use sempre esse comando completo (ou `npm test`). O comando `node --test` sozinho também procuraria e **executaria** arquivos de teste dentro das cópias baixadas em `dados/`.

Os testes usam um simulador no lugar do Claude e não gastam o limite do seu plano.
