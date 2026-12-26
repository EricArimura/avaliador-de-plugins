# STATUS: avaliador de plugins

**Objetivo:** app local que audita, testa e dá veredito sobre plugins e skills do Claude Code. Detalhes em `PLANO.md`; uso em `README.md`.

## Feito
- Plano técnico, regras de segurança e regras do veredito (2026-12-24).
- App construído (`servidor.js`, `lib/`, `publico/`, `exemplo/`, `iniciar.cmd`). 103 testes passando (`npm test`).
- Melhorias de segurança: teste só para itens de texto, rodadas sem Bash/rede/pasta de usuário, verificações fixas, "Análise incompleta", instalação na versão analisada, skill falsa de teste.
- Verificado de verdade: busca por nome, download do napkin, SkillSpector, uma chamada mínima ao `claude -p`.
- Napkin avaliado de verdade (2026-12-24), do download ao julgamento, por menos de US$ 1. Achou 3 falhas no cenário de memória, já corrigidas. Telas conferidas (fotos em `dados/fotos-revisao/`).
- Revisão das melhorias: 4 brechas fechadas (`testes/brechas.test.js`).
- Código revisado; app aberto de verdade no navegador (2026-12-24).
- No GitHub, repositório público desde 2026-12-24. Histórico conferido: sem senhas, e-mail pessoal ou relatórios.
- Plugin do Claude Code no mesmo repositório (`.claude-plugin/`, `skills/`, `comando.js`, `lib/completo.js`): `/avaliador:avaliar` e `/avaliador:abrir`. `claude plugin validate` aprovado. Instalado pelo Eric e usado de verdade com o Notion, da busca até "Talvez". Falta testar o caminho do "Sim".
- Auditoria em continuação (2026-12-24): a do Notion parou cedo e deixou 57 arquivos sem leitura completa. Agora o app pede só o que faltou, até ler tudo, no mesmo limite de US$ 1,50. Confirmado de verdade com o Notion: leitura completa, nota 3, US$ 0,71 (`testes/continuacao.test.js`).
- Founder avaliado de verdade (2026-12-24): auditoria 4. O teste deu 4, mas o julgamento via o nome do plugin e arquivos extras. Corrigido: só o arquivo pedido, nome escondido, 3 julgamentos e nota do meio. Com as mesmas entregas, o resultado passou a nota 2, "Descartar" (Eric tinha dado 4, em outro teste). Custo 2,6 vezes maior com ele.
- Ponytail avaliado de verdade (2026-12-24 e 25): leitura completa depois de duas continuações, US$ 4,31 na análise final (fora US$ 1,51 da primeira tentativa). Resultado: nota 3, "Não testado na prática" (o Eric deu 4, "Manter, provisório"). Auditoria "Seguro com ressalvas", sem roubo de dados. O único risco grave é uma linha enorme em `hooks/band/logo.ts`: conferida, é só o desenho do logotipo. SkillSpector: 100, 148 achados, que a auditoria acha falsos positivos prováveis. Teste prático bloqueado porque traz programas.
- "Continuar a leitura" (2026-12-25): retoma uma análise incompleta de onde parou, no app e no plugin (`continuar <id>`), sempre com confirmação. Conferido na tela com dados de exemplo e usado de verdade no ponytail.
- Site de relatórios pronto em `docs/` (2026-12-26), ainda não publicado: Notion, github, napkin e ponytail. Gerado por `site.js` (incluir, retirar, gerar), sem JavaScript, só com campos permitidos e com trava contra dados pessoais. Em `site/`, tirei à mão a primeira parte da justificativa do ponytail e do Notion, que falava só dos últimos arquivos lidos: se reincluir, refazer. Também corrigido: mensagem do bloqueio, achados de outras pastas não contam para o item, e a justificativa da continuação fala do item inteiro.

## Falta
1. Decidir se o teste prático pode usar um modo de permissão mais aberto para itens que gravam em `.claude` (memória). Hoje eles ficam "Não testado na prática".
2. Publicar o site de relatórios: com o ok do Eric, fazer commit e push; depois ele liga o Pages (Settings > Pages > branch main, pasta /docs).
3. Reavaliar o founder antes de incluí-lo no site (a nota 4 salva veio do julgamento com falha).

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
Publicar o site, com o ok do Eric.
