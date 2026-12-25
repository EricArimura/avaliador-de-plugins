# STATUS: avaliador de plugins

**Objetivo:** app local que audita, testa e dá veredito sobre plugins e skills do Claude Code. Detalhes em `PLANO.md`; uso em `README.md`.

## Feito
- Plano técnico, regras de segurança e regras do veredito (2026-12-24).
- App construído (`servidor.js`, `lib/`, `publico/`, `exemplo/`, `iniciar.cmd`). 94 testes passando (`npm test`).
- Melhorias de segurança: teste só para itens de texto, rodadas sem Bash/rede/pasta de usuário, verificações fixas, "Análise incompleta", instalação na versão analisada, skill falsa de teste.
- Verificado de verdade: busca por nome, download do napkin, SkillSpector, uma chamada mínima ao `claude -p`.
- Napkin avaliado de verdade (2026-12-24), do download ao julgamento, por menos de US$ 1. Achou 3 falhas no cenário de memória, já corrigidas. Telas conferidas (fotos em `dados/fotos-revisao/`).
- Revisão das melhorias: 4 brechas fechadas (`testes/brechas.test.js`).
- Código revisado; app aberto de verdade no navegador (2026-12-24).
- No GitHub, repositório público desde 2026-12-24. Histórico conferido: sem senhas, e-mail pessoal ou relatórios.
- Plugin do Claude Code no mesmo repositório (`.claude-plugin/`, `skills/`, `comando.js`, `lib/completo.js`): `/avaliador:avaliar` e `/avaliador:abrir`. `claude plugin validate` aprovado. Instalado pelo Eric e usado de verdade com o Notion, da busca até "Talvez". Falta testar o caminho do "Sim".
- Auditoria em continuação (2026-12-24): a do Notion parou cedo e deixou 57 arquivos sem leitura completa. Agora o app pede só o que faltou, até ler tudo, no mesmo limite de US$ 1,50. Confirmado de verdade com o Notion: leitura completa, nota 3, US$ 0,71 (`testes/continuacao.test.js`).
- Founder avaliado de verdade (2026-12-24): auditoria 4, teste 4, "Manter, provisório", custo 2,6 vezes maior com ele. Repetindo o julgamento sem o nome do plugin, a nota foi 3, 3 e 2.

## Falta
1. Corrigir o julgamento: ele via o nome do plugin e arquivos extras nas entregas, e uma única nota varia demais. Proposta: mostrar só o arquivo pedido, esconder o nome e usar a mediana de 3 julgamentos.
2. Validar com ponytail, sem mostrar ao app os vereditos do Eric.
3. Decidir se o teste prático pode usar um modo de permissão mais aberto para itens que gravam em `.claude` (memória). Hoje eles ficam "Não testado na prática".
4. Depois da validação: site de relatórios no GitHub Pages.

## Decisões
- Roda só no computador; o app nunca instala plugins sozinho.
- Node sem dependências.
- Nota do plugin vem da diferença B − A do julgamento às cegas (tabela no README).
- Plugin não acionado = "Não testado na prática".
- `iniciar.cmd` fecha sozinho; o app roda escondido e desliga pelo botão da página ou após 30 min sem página aberta.
- Cada plugin aparece numa aba só: vale a decisão mais recente. Avaliações antigas do mesmo item ficam guardadas, mas ocultas.
- "Desligar" espera 5 min antes de fechar de vez; nesse tempo, "Ligar de novo" funciona.
- Relatório: resumo curto no topo (montado por `lib/resumo.js`, a IA não tira riscos graves), cada seção com resumo próprio e "Mostrar mais/menos", e confirmação dos riscos antes do passo a passo.
- Página e servidor são sempre da mesma versão (`lib/versao.js`). O `iniciar.cmd` troca sozinho uma versão antiga ligada, exceto durante uma avaliação.
- O README tem um guia de instalação para outras pessoas (Windows). Ainda não foi seguido do zero em outro computador.
- Nas rodadas com o item, o pedido cita o nome dele. No cenário de memória, o código volta ao início entre as conversas e só as anotações ficam.
- Gravação barrada pelo teste, sem ganho = "Não testado na prática", nunca "Descartar".
- Itens com programas não são testados (Windows Home, sem Sandbox).

## Próximo passo
Corrigir o julgamento às cegas; depois validar com o ponytail.
