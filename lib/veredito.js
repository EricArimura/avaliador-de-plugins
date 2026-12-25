'use strict';
// As regras do veredito ficam no código. O modelo não decide o resultado final.
const AVISO = 'São só 2 rodadas de cada; pode variar.';

const achadosDe = (auditoria, nivel) => (auditoria.achados || []).filter((a) => a.nivel === nivel);
const temCritico = (auditoria) => achadosDe(auditoria, 'critico').length > 0;
const barrado = (auditoria) => temCritico(auditoria) || auditoria.veredito_seguranca === 'Não instalar';

const media = (lista) => lista.reduce((s, n) => s + n, 0) / lista.length;
function mediana(lista) {
  const o = [...lista].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/*
 * Transforma as notas de qualidade (1 a 5) do julgamento às cegas na nota do plugin.
 * O que conta é a diferença entre "com" (B) e "sem" (A), e não a qualidade sozinha.
 */
function notaDoTeste({ qualidadeA, qualidadeB, aprovadosA, aprovadosB, ganhoExclusivo }) {
  const diferenca = media(qualidadeB) - media(qualidadeA);
  if (media(aprovadosB) < media(aprovadosA) || diferenca <= -0.5) return 1;
  if (diferenca >= 1) {
    return Math.min(...qualidadeB) > Math.max(...qualidadeA) && Math.min(...qualidadeB) >= 4 ? 5 : 4;
  }
  if (diferenca >= 0.5 || ganhoExclusivo) return 3;
  return 2;
}

function notaDaAuditoria(auditoria, graves = 0) {
  if (barrado(auditoria)) return 1;
  if (graves || auditoria.veredito_seguranca === 'Seguro com ressalvas' || achadosDe(auditoria, 'atencao').length) return 3;
  return 4;
}

// "fixas": contagem das verificações do app. "faltou": o que a análise não conseguiu cobrir.
function decidir(auditoria, teste, { fixas = { criticos: 0, graves: 0 }, faltou = [] } = {}) {
  const sair = (veredito, regra, nota, origemNota) => ({ veredito, regra, nota, origemNota, aviso: AVISO });
  if (fixas.criticos) {
    return sair('Descartar', 'As verificações fixas do app acharam um risco crítico. A segurança vem primeiro, então não há teste.', 1, 'verificações do app');
  }
  if (barrado(auditoria)) {
    return sair('Descartar', 'Há um achado crítico ou a auditoria disse "Não instalar". A segurança vem primeiro, então não há teste.', 1, 'auditoria');
  }
  if (faltou.length) {
    return sair('Análise incompleta', 'Parte do que importa não foi examinada. Sem isso, não dá para dizer que é seguro nem que vale a pena.', null, 'nenhuma');
  }
  const semTeste = (regra) => sair('Não testado na prática', regra, notaDaAuditoria(auditoria, fixas.graves), 'auditoria');
  if (!teste) return semTeste('O teste prático não foi feito. A nota vem só da auditoria.');
  if (!teste.completo) return semTeste('O teste prático não terminou por completo, então não serve para concluir. A nota vem só da auditoria.');
  if (!teste.acionado) return semTeste('O plugin não foi acionado em nenhuma rodada com ele. Não dá para concluir que houve ganho. A nota vem só da auditoria.');
  if (fixas.graves) return semTeste('Há um risco grave que impede o teste. A nota vem só da auditoria.');

  const n = teste.nota;
  // Sem ganho, mas com uma gravação barrada pelo app: a culpa pode ser do teste, não do item.
  if (teste.gravacaoNegada && n <= 2) {
    return semTeste('O item tentou gravar um arquivo e o teste não permitiu. O resultado seria injusto, então ele não conta. A nota vem só da auditoria.');
  }
  if (n <= 2) return sair('Descartar', 'Nota 1 ou 2: não trouxe ganho suficiente.', n, 'teste');
  if (n === 3) {
    return teste.ganhoExclusivo
      ? sair('Manter, provisório', 'Nota 3 com um ganho claro que as rodadas sem o plugin não tiveram.', n, 'teste')
      : sair('Descartar', 'Nota 3 sem um ganho claro que as rodadas sem o plugin não tiveram.', n, 'teste');
  }
  if (n === 4) return sair('Manter, provisório', 'Nota 4: ajudou, mas ainda pede mais uso para confirmar.', n, 'teste');

  const pendencias = [];
  if (teste.testesFalharam) pendencias.push('algum teste falhou');
  if (achadosDe(auditoria, 'atencao').some((a) => !String(a.como_reduzir || '').trim())) pendencias.push('há um achado de atenção sem solução');
  if (!Number.isFinite(teste.razaoCusto) || teste.razaoCusto > 1.5) pendencias.push('o custo mediano passou de 1,5 vez o custo sem o plugin');
  return pendencias.length
    ? sair('Manter, provisório', `Nota 5, mas ${pendencias.join(' e ')}.`, n, 'teste')
    : sair('Manter', 'Nota 5, nenhum teste falhou, nenhum risco sem solução e custo até 1,5 vez.', n, 'teste');
}

module.exports = { decidir, notaDoTeste, notaDaAuditoria, temCritico, barrado, media, mediana, AVISO };
