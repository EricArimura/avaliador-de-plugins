# STATUS: avaliador de plugins

**Objetivo:** app local que audita, testa e dá veredito sobre plugins e skills do Claude Code. Detalhes em `PLANO.md`; uso em `README.md`.

## Feito
- Plano técnico, regras de segurança e regras do veredito (2026-12-24).
- App construído (`servidor.js`, `lib/`, `publico/`, `exemplo/`, `iniciar.cmd`). 37 testes passando (`npm test`).
- Verificado de verdade: busca por nome, download do napkin, SkillSpector, uma chamada mínima ao `claude -p`.
- Só com simulador: auditoria completa, teste A/B, julgamento. Telas conferidas (fotos em `dados/fotos-revisao/`).
- Código revisado; app aberto de verdade no navegador (2026-12-24).
- Primeira versão no GitHub, repositório privado.

## Falta
1. Validar com ponytail, founder, napkin e Notion (primeira execução real da auditoria e do teste A/B), sem mostrar ao app os vereditos do Eric.
2. Depois da validação: site de relatórios no GitHub Pages.

## Decisões
- Roda só no computador; o app nunca instala plugins sozinho.
- Node sem dependências.
- Nota do plugin vem da diferença B − A do julgamento às cegas (tabela no README).
- Plugin não acionado = "Não testado na prática".

## Próximo passo
Validação real, começando pelo napkin (o menor).
