# Avaliador de plugins e skills: plano técnico

App local (abre no navegador) que recebe um link do GitHub ou um nome, audita o plugin/skill do Claude Code, faz um teste A/B opcional e dá nota e veredito. Interface em português do Brasil, frases simples, sem gírias, para leigos a partir de 15 anos.

## Tecnologia
- Node (>= 20) **sem nenhuma dependência**. Front em HTML, CSS e JS puros, sem CDN e sem fontes externas.
- `node servidor.js` abre em `http://127.0.0.1:4317`. Também `iniciar.cmd` (duplo clique: sobe o servidor e abre o navegador).
- Usa programas já instalados: `git`, `claude` e `skillspector`. Tela inicial mostra se cada um foi encontrado e, se faltar, explica.
- Dados em `dados/` (no `.gitignore`): `copias/<id>/`, `testes/<id>/`, `relatorios/<id>.json`.

## Fluxo
1. **Entrada:** link `https://github.com/dono/repo` (aceitar `/tree/ref/pasta`) ou nome.
2. **Busca por nome:** (a) catálogo oficial em `~/.claude/plugins/marketplaces/claude-plugins-official/.claude-plugin/marketplace.json`, só leitura; `source` pode ser texto (`./pasta` dentro de `anthropics/claude-plugins-official`), `{source:"url",url,sha}` ou `{source:"git-subdir",url,path,ref,sha}`; se o arquivo não existir, ler do GitHub; (b) API de busca do GitHub, sem login. Mostrar candidatos com dono, estrelas, arquivado, licença, última atualização e selo "Catálogo oficial" ou "Terceiro: confira o dono". A pessoa sempre confirma.
3. **Download:** ver Segurança. Guardar o commit e apagar o `.git` da cópia. Se houver vários plugins/skills no repositório, a pessoa escolhe um.
4. **SkillSpector:** `skillspector scan <pasta> --no-llm --format json` (saída no stdout; código de saída diferente de 0 não significa falha se o JSON for válido). Usar `risk_assessment.score` (0 a 100, menor é melhor), severidade, recomendação e achados.
5. **Auditoria do Claude:** só leitura, saída em JSON com esquema. Campos: o que é, o que faz, finalidade, para quem serve, tipo, o que roda no computador, o que sai pela rede, o que lê e escreve, contas/chaves exigidas, custo externo, licença, achados (nível critico/atencao/informativo, arquivo, linha, o que faz, por que importa, como reduzir), avaliação dos achados do SkillSpector (real ou falso positivo provável), configuração segura, arquivos não lidos, como desinstalar, categoria de teste, `testavel` e motivo, veredito de segurança (Seguro / Seguro com ressalvas / Não instalar).
6. **Teste A/B:** só com clique em botão próprio, com aviso e estimativa de custo. A1, B1, A2, B2 (A = sem, B = com). Medir custo, tokens, duração, linhas alteradas, testes aprovados, se o plugin foi acionado e permissões negadas.
7. **Julgamento às cegas:** Claude sem ferramentas compara as entregas com rótulos sorteados, sem saber qual tem o plugin. Vê só o arquivo pedido, sem o nome do item. São 3 julgamentos, e vale a nota do meio. Depois o código revela e aplica as regras.
8. **Pergunta final:** "Deseja instalar?" Sim / Não / Talvez.

## Segurança (obrigatório)
- Servidor só em `127.0.0.1`. Conferir `Host` e `Origin`; toda chamada que altera algo exige um token aleatório por execução entregue na página. CSP restritiva. Corpo com limite de tamanho.
- Texto vindo de repositório, API ou modelo entra na tela só via `textContent`. Links externos só `https:`.
- `spawn` sempre com lista de argumentos e `shell:false`. URL validada por expressão estrita (só `github.com`); argumentos nunca começam com `-`; usar `--` onde couber.
- Clone: `--depth 1 --no-tags --single-branch`, sem submódulos, `-c core.hooksPath=<pasta vazia>`, `-c core.symlinks=false`, `-c protocol.file.allow=never`, `GIT_TERMINAL_PROMPT=0`, `GIT_LFS_SKIP_SMUDGE=1`, limite de tempo e de tamanho. Se o catálogo der `sha`, buscar esse commit.
- Nunca rodar comando, instalador, `npm`, `npx` ou `pip` do repositório.
- Auditoria: `claude -p` com `--safe-mode --restricted --strict-mcp-config --tools "Read,Glob,Grep" --json-schema ... --max-budget-usd --no-session-persistence`, `cwd` numa pasta neutra e a cópia via `--add-dir`. O pedido vai por stdin e diz que o conteúdo é dado, não ordem; tentativa de dar ordens é achado.
- A tarefa do teste A/B vem de uma **lista fixa no código**; o modelo só escolhe a categoria (enum). Nunca usar texto do repositório ou do modelo como pedido.
- Teste A/B: cada rodada numa pasta nova com um mini-app de exemplo. `--setting-sources project --settings <arquivo> --strict-mcp-config --tools "Read,Glob,Grep,Edit,Write,Skill" --disallowedTools Bash PowerShell WebFetch WebSearch Agent --permission-mode acceptEdits --permission-prompts none --model claude-sonnet-5-5 --effort medium --output-format stream-json --verbose --no-session-persistence --max-budget-usd`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`. O arquivo de configurações tem `disableAllHooks`, `disableSkillShellExecution` e nega `Read`/`Edit` na pasta de usuário. As mesmas opções em A e B; muda só o plugin: `--plugin-dir <cópia>` (com `--add-dir` da mesma cópia), ou skill solta copiada para `.claude/skills/<nome>/`. Quem roda testes é o app, na conferência isolada.
- Ambiente dos processos filhos: lista do que é permitido, sem chaves nem tokens que não sejam do próprio Claude Code.
- O teste fica bloqueado (na tela e no servidor, sem "testar mesmo assim") se: houver achado crítico ou grave, "Não instalar", conta/chave obrigatória, análise incompleta, ou o item tiver qualquer coisa além de texto e imagem (programas, ganchos, servidores MCP/LSP, statusline, monitores, comando que roda ao carregar, referência `../` a programa). Testar itens assim exige um ambiente isolado, que o app ainda não tem. Se o SkillSpector recomendar não instalar e a auditoria discordar, exigir uma segunda confirmação.

## Verificações fixas e análise incompleta
- `lib/verificacoes.js` (sem modelo e sem SkillSpector) examina toda a cópia: ordem de executar sem perguntar, download seguido de execução, binários (extensão e assinatura), dependências embutidas, compactados, conteúdo codificado ou ofuscado, caracteres invisíveis. Níveis: crítico (Descartar), grave (bloqueia o teste), atenção (informa). Fora do item, só atenção. O modelo não rebaixa esses achados.
- A auditoria usa `--output-format stream-json --verbose`; o app compara as chamadas reais de `Read` com os arquivos relevantes que ele mesmo calculou.
- Arquivo relevante não lido por inteiro, arquivo não examinado, limite de arquivos ou falha do SkillSpector: veredito "Análise incompleta" (sem nota, sem verde, sem teste, com "Reavaliar"). "Descartar" tem prioridade. Relatórios antigos abrem assim.
- Scanner: ordenar por gravidade antes de cortar; nunca cortar HIGH ou CRITICAL; informar o corte.
- Tempo máximo e botão "Cancelar"; encerrar só processos que o app abriu. Um trabalho por vez.
- Apagar cópia: o id é validado, o caminho final resolvido precisa estar dentro de `dados/copias` ou `dados/testes`, atalhos/junções não são seguidos, e a pessoa confirma antes. O relatório e a escolha ficam.
- O app nunca instala nem desinstala plugin.

## Regras do veredito (no código, não no modelo)
Baseadas nas decisões do Eric em quatro testes reais: segurança, depois utilidade, qualidade e custo.
- Achado crítico ou "Não instalar" -> **Descartar**, sem teste.
- Sem teste prático -> **Não testado na prática**, com nota só da auditoria identificada assim.
- Nota 1 ou 2 -> **Descartar**.
- Nota 3 -> **Manter, provisório** só se trouxer ganho claro que A não teve; senão **Descartar**.
- Nota 4 -> **Manter, provisório**.
- Nota 5 -> **Manter** se nenhum teste falhou, não há achado de atenção sem solução e o custo mediano for até 1,5x; senão **Manter, provisório**.
- Plugin que não foi acionado em nenhuma rodada B: dizer isso e não concluir ganho.
- Mostrar sempre qual regra decidiu e a frase "são só 2 rodadas de cada; pode variar".

## Categorias de teste (lista fixa)
- `codigo`: adicionar edição de título no mini-app de tarefas, com testes.
- `visual`: melhorar o visual sem mudar comportamento.
- `escrita`: escrever um texto curto a partir de fatos dados.
- `planejamento`: avaliar uma ideia de negócio inventada, sem internet.
- `memoria`: duas conversas seguidas na mesma pasta; a segunda precisa seguir regras ditas na primeira.
- `nenhuma`: não dá para testar aqui; explicar o motivo.

## Telas
- **Avaliar**: um campo só, exemplos e estado dos programas. Durante o trabalho, etapas com progresso e tempo.
- **Relatório**: resumo no topo (o que é, veredito, riscos, contas exigidas, notas). Abaixo, seções recolhidas, nesta ordem: 1 O que é; 2 Antes de usar; 3 Segurança; 4 O que foi testado e como; 5 Números; 6 Notas e veredito; 7 Limites da análise; 8 "Deseja instalar?" no fim de tudo.
- **Abas**: "Vou instalar" (Sim), "Não quero" (Não), "Talvez". Itens podem trocar de aba. Relatório sem decisão aparece em "Avaliar", em "Aguardando sua decisão".
- **"?"** pequeno, no canto superior direito de cada item medido: o que é, para que serve, se maior ou menor é melhor. Abre com clique, toque ou teclado e fecha com Esc.
- **Custo (US$)**: explicar que é estimativa a preço de API; na assinatura consome o limite do plano.
- **Sim** abre janela com passo a passo: o que é o GitHub em uma frase, abrir o PowerShell, abrir o `claude`, comandos exatos com botão copiar, conferir, configuração segura e como desinstalar. Ilustrações em SVG desenhadas pelo app, com legenda "ilustração", nunca fingindo ser foto. Comandos vêm de dados validados (dono/repo/nome). Plugin com marketplace no próprio repositório: `/plugin marketplace add dono/repo#<commit analisado>` (Claude Code 2.1.324 ou mais novo; sem isso, não mostrar comando) e `/plugin install nome@marketplace` (nome do marketplace lido de `.claude-plugin/marketplace.json`; no catálogo oficial, `nome@claude-plugins-official`), escopo de projeto recomendado. O marketplace oficial não aceita fixar versão: comparar o `sha` do catálogo com o commit analisado e avisar. Recomendar atualização automática desligada. Skill solta só é copiada se o conteúdo não mudou desde a análise (hash). Com achado crítico das verificações fixas, não montar comandos. Skill solta: copiar a pasta para `.claude/skills/<nome>` do projeto. Se não for possível montar o comando com certeza, dizer isso e apontar para o repositório.
- **Apagar cópia baixada**: botão no relatório e nos itens das abas, com o tamanho da pasta e confirmação.
- Funciona no celular (390px), claro e escuro, foco visível, contraste mínimo 4,5:1.
