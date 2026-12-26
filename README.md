# Avaliador de plugins e skills

Um app que roda no seu computador e ajuda a decidir se vale a pena instalar um plugin ou uma skill do Claude Code.

Você cola um link do GitHub (ou escreve um nome), e o app:

1. baixa uma cópia, sem rodar nada dela;
2. examina os arquivos com regras próprias e com o SkillSpector (um programa que procura padrões perigosos);
3. pede ao Claude uma auditoria, apenas lendo os arquivos;
4. se você quiser, faz um teste prático: quatro rodadas, duas sem e duas com o plugin;
5. mostra um relatório com nota e veredito, e pergunta se você deseja instalar.

O app **nunca instala nem desinstala** nada. Quando você responde "Sim", ele mostra o passo a passo.

> **Versão inicial.** O teste prático ainda está em validação. Use o resultado como apoio, não como garantia de segurança.

## Como instalar (Windows)

Reserve uns 30 minutos. Você só faz isso uma vez.

**Antes de começar, você precisa de:**

- Windows 10 (versão 1809 ou mais nova) ou Windows 11;
- uma conta do Claude com acesso ao Claude Code. O plano gratuito não serve.

### 1. Abra o PowerShell

Clique no menu Iniciar, escreva `PowerShell` e abra o **Windows PowerShell**. É uma janela em que você cola um comando e aperta Enter. Não precisa abrir como administrador.

### 2. Instale os quatro programas

Cole um comando de cada vez e espere terminar antes do próximo. O Windows pode pedir a sua autorização, e o `winget` pode pedir que você aceite os termos dele.

**Node.js**, que faz o app funcionar:

```powershell
winget install --id OpenJS.NodeJS -e
```

**Git**, que baixa os plugins para análise:

```powershell
winget install --id Git.Git -e
```

**Claude Code**, que faz a auditoria e o teste:

```powershell
winget install --id Anthropic.ClaudeCode -e
```

**uv**, que instala o SkillSpector no próximo passo:

```powershell
winget install --id astral-sh.uv -e
```

Se você já tem algum deles, pode pular. O Node precisa ser o 20 ou mais novo; para o teste prático de código, o 25 ou mais novo.

### 3. Instale o SkillSpector

Ele é um verificador de segurança da NVIDIA. **Feche o PowerShell e abra de novo**, para ele reconhecer os programas novos. Depois, cole:

```powershell
uv tool install --python 3.13 skillspector==2.14.0
```

```powershell
uv tool update-shell
```

O primeiro comando baixa também o Python que ele usa. A versão 2.14.0 é a que foi testada com este app.

### 4. Entre na sua conta do Claude

Feche e abra o PowerShell mais uma vez e escreva:

```powershell
claude
```

Siga as instruções para entrar pelo navegador. Quando o Claude Code abrir, escreva `/exit` para sair.

### 5. Confira se deu certo

Cada comando deve mostrar um número de versão:

```powershell
node --version
```

```powershell
git --version
```

```powershell
claude --version
```

```powershell
skillspector --version
```

### 6. Baixe e abra o avaliador

1. Na página deste repositório, clique no botão verde **Code** e em **Download ZIP**.
2. Clique com o botão direito no arquivo baixado e escolha **Extrair tudo**. Não abra o app de dentro do ZIP.
3. Na pasta extraída, dê dois cliques em `iniciar.cmd`.

O Windows pode mostrar um aviso, porque o arquivo veio da internet. Só continue se você baixou desta página e confia em quem a enviou a você.

### Se algo der errado

| O que aparece | O que fazer |
|---|---|
| `winget` não é reconhecido | Abra a Microsoft Store, atualize o **Instalador de Aplicativo** e tente de novo. |
| `node`, `git`, `claude`, `uv` ou `skillspector` não é reconhecido | Feche e abra o PowerShell. Se continuar, reinicie o computador. |
| "O SkillSpector não foi encontrado" no app | Repita o passo 3. Sem ele, o resultado sai como "Análise incompleta" e sem nota. |
| A auditoria falha logo no começo | Abra o PowerShell, escreva `claude` e veja se você continua conectado à sua conta. |

Se você instalou um programa com o avaliador aberto, clique em **Desligar o app**, espere o contador chegar a zero e abra o `iniciar.cmd` de novo.

### Como atualizar o avaliador

Baixe o ZIP novo e extraia em outra pasta. Para manter os seus relatórios, copie a pasta `dados` da versão antiga para a nova. Depois, abra o `iniciar.cmd` da pasta nova.

## Usar como plugin do Claude Code

Em vez de abrir o app, você também pode pedir a avaliação dentro do Claude Code. No Claude Code, rode um comando de cada vez:

```
/plugin marketplace add EricArimura/avaliador-de-plugins
```

```
/plugin install avaliador@avaliador-de-plugins
```

Depois, há dois comandos:

- `/avaliador:avaliar [nome ou link do GitHub]`: avalia o item e mostra o resumo na conversa. Usa o limite do seu plano (teto de US$ 1,50 por auditoria).
- `/avaliador:abrir`: abre o app, com o relatório completo e o teste prático, em `http://127.0.0.1:4318`. Só no Windows o navegador abre sozinho.

O plugin ainda precisa do **Node**, do **Git** e do **SkillSpector** no computador (passos 2 e 3 acima).

Os relatórios do plugin ficam na pasta `avaliador-de-plugins`, dentro da sua pasta de usuário. Ela continua lá se você remover o plugin. O app aberto pelo `iniciar.cmd` usa outra pasta, então um não mostra os relatórios do outro.

Para atualizar o plugin, rode estes dois comandos:

```
/plugin marketplace update avaliador-de-plugins
```

```
/reload-plugins
```

## Como abrir

No Windows, dê um duplo clique em `iniciar.cmd`. O navegador abre em `http://127.0.0.1:4317`. A janela preta fecha sozinha e o app continua ligado, escondido. Para desligar, use o botão **Desligar o app**, no alto da página. Se foi sem querer, o botão **Ligar de novo** funciona por 5 minutos; depois disso, abra o `iniciar.cmd`. Se você só fechar a aba, ele se desliga sozinho depois de 30 minutos, quando não há avaliação em andamento.

Também dá para abrir pelo terminal, dentro da pasta do projeto:

```
node servidor.js
```

## Site de relatórios

É um site simples, só de leitura, com relatórios escolhidos à mão, feito para o GitHub Pages (pasta `docs/`). Há três comandos:

```
node site.js incluir <caminho-do-relatorio.json>
node site.js retirar <nome-do-item>
node site.js gerar
```

`incluir` copia do relatório só o que o site mostra (em `site/`) e gera as páginas. `retirar` tira um item. `gerar` refaz as páginas. O programa troca caminhos de pastas do computador e recusa gravar se achar o nome do usuário, um e-mail ou algo com cara de chave. Mesmo assim, leia as páginas antes de publicar.

**Nada é publicado sozinho.** Só vai para a internet o que você enviar ao GitHub.

## Custo

Os valores em US$ são **estimativas a preço de API**. Na assinatura do Claude você não paga esse valor à parte: ele consome o limite de uso do plano. A auditoria tem limite de US$ 1,50. Se o Claude deixar arquivos importantes sem ler, o app pede que ele continue, dentro desse mesmo limite. Se ainda faltar algo, o veredito é "Análise incompleta". Nesse caso, o botão "Continuar a leitura" lê só o que faltou, com até mais US$ 1,50 e a sua confirmação. Relatórios de versões anteriores não têm esse botão: reavalie. O teste prático tem limite de US$ 4,50 e só começa quando você pede.

## Verificações do próprio app

Antes de qualquer IA, o app procura sinais conhecidos de risco: instruções que mandam rodar programas sem perguntar, download seguido de execução, programas prontos, arquivos compactados, conteúdo codificado ou escondido. Eles aparecem no relatório com o arquivo e a linha. Não encontrar nada não prova que é seguro.

## Quando o teste prático é permitido

Outro Claude compara as entregas às cegas: vê só o que a tarefa pediu, sem o nome do item e com rótulos sorteados. São três julgamentos, e vale a nota do meio.

Só para itens feitos de texto e imagens. Se houver programas, ganchos ou servidores, o teste fica bloqueado: seria preciso um ambiente isolado, que o app ainda não tem. Durante o teste, o Claude só lê e escreve arquivos; não roda programas, não acessa a internet e não abre a sua pasta de usuário. Nas rodadas com o item, o pedido cita o nome dele, porque o Claude nem sempre usa uma skill por conta própria.

Itens que precisam gravar na pasta `.claude` do projeto, como alguns de memória, ainda não podem ser testados: o Claude Code protege essa pasta, e o app não afrouxa essa proteção.

## Como o veredito é decidido

As regras ficam no código (`lib/veredito.js`), não no modelo. A ordem de importância é segurança, utilidade, qualidade e custo.

| Situação | Veredito |
|---|---|
| Achado crítico (do app ou da auditoria) ou "Não instalar" | Descartar (sem teste) |
| Falta examinar algo importante, ou o SkillSpector falhou | Análise incompleta (sem nota) |
| Sem teste, teste incompleto, plugin não acionado, ou sem ganho porque o teste barrou uma gravação do item | Não testado na prática |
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
- Se o app estiver ligado quando você atualizar, basta abrir o `iniciar.cmd`: ele troca a versão antiga pela nova. Durante uma avaliação, ele espera; abra de novo quando ela terminar.
- A auditoria e o SkillSpector podem errar. O veredito ajuda, mas não garante segurança.
- São só 2 rodadas de cada; o resultado pode variar.
- O app aceita apenas endereços do `github.com`, e somente ramos cujo nome não tem `/`.

## Testes do app

```
node --test "testes/*.test.js"
```

Use sempre esse comando completo (ou `npm test`). O comando `node --test` sozinho também procuraria e **executaria** arquivos de teste dentro das cópias baixadas em `dados/`.

Os testes usam um simulador no lugar do Claude e não gastam o limite do seu plano.

## Licença

[MIT](LICENSE): você pode usar, copiar e modificar, mantendo o aviso de autoria. O app é oferecido sem garantia.
