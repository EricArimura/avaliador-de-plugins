# STATUS: avaliador de plugins

**Objetivo:** app local que audita, testa e dá veredito sobre plugins e skills do Claude Code. Detalhes em `PLANO.md`; uso em `README.md`.

## Feito
- Plano técnico, regras de segurança e regras do veredito (2026-12-24).
- App construído (`servidor.js`, `lib/`, `publico/`, `exemplo/`, `iniciar.cmd`). 74 testes passando (`npm test`).
- Melhorias de segurança: teste só para itens de texto, rodadas sem Bash/rede/pasta de usuário, verificações fixas, "Análise incompleta", instalação na versão analisada, skill falsa de teste.
- Verificado de verdade: busca por nome, download do napkin, SkillSpector, uma chamada mínima ao `claude -p`.
- Só com simulador: auditoria completa, teste A/B, julgamento. Telas conferidas (fotos em `dados/fotos-revisao/`).
- Revisão das melhorias: 4 brechas fechadas (`testes/brechas.test.js`).
- Código revisado; app aberto de verdade no navegador (2026-12-24).
- No GitHub, repositório público desde 2026-12-24. Histórico conferido: sem senhas, e-mail pessoal ou relatórios.

## Falta
- Ainda sem execução real: teste A/B e julgamento (a auditoria nova já rodou de verdade com o Notion).
1. Validar com ponytail, founder, napkin e Notion (primeira execução real da auditoria e do teste A/B), sem mostrar ao app os vereditos do Eric.
2. Depois da validação: site de relatórios no GitHub Pages.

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
- Itens com programas não são testados (Windows Home, sem Sandbox).

## Próximo passo
Revisar, reiniciar o app e validar começando pelo napkin.
