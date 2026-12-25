'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { decidir, notaDoTeste, notaDaAuditoria, AVISO } = require('../lib/veredito');

const limpa = { veredito_seguranca: 'Seguro', achados: [] };
const atencao = (como) => ({ veredito_seguranca: 'Seguro com ressalvas', achados: [{ nivel: 'atencao', como_reduzir: como }] });
const teste = (nota, extra = {}) => ({ completo: true, acionado: true, nota, ganhoExclusivo: false, testesFalharam: false, razaoCusto: 1.2, ...extra });
const v = (a, t) => decidir(a, t).veredito;

test('segurança vem primeiro', () => {
  assert.strictEqual(v({ veredito_seguranca: 'Seguro', achados: [{ nivel: 'critico' }] }, teste(5)), 'Descartar');
  assert.strictEqual(v({ veredito_seguranca: 'Não instalar', achados: [] }, null), 'Descartar');
});

test('sem teste, teste incompleto ou plugin não acionado', () => {
  for (const t of [null, teste(5, { completo: false }), teste(5, { acionado: false })]) {
    const r = decidir(limpa, t);
    assert.deepStrictEqual([r.veredito, r.origemNota, r.nota, r.aviso], ['Não testado na prática', 'auditoria', 4, AVISO]);
  }
  assert.match(decidir(limpa, teste(5, { acionado: false })).regra, /não foi acionado/);
});

test('notas de 1 a 4', () => {
  assert.strictEqual(v(limpa, teste(1)), 'Descartar');
  assert.strictEqual(v(limpa, teste(2, { ganhoExclusivo: true })), 'Descartar');
  assert.strictEqual(v(limpa, teste(3)), 'Descartar');
  assert.strictEqual(v(limpa, teste(3, { ganhoExclusivo: true })), 'Manter, provisório');
  assert.strictEqual(v(limpa, teste(4)), 'Manter, provisório');
});

test('nota 5: manter só sem pendências', () => {
  assert.strictEqual(v(limpa, teste(5)), 'Manter');
  assert.strictEqual(v(atencao('usar em um projeto'), teste(5, { razaoCusto: 1.5 })), 'Manter');
  assert.strictEqual(v(limpa, teste(5, { testesFalharam: true })), 'Manter, provisório');
  assert.strictEqual(v(atencao(''), teste(5)), 'Manter, provisório');
  assert.strictEqual(v(limpa, teste(5, { razaoCusto: 1.51 })), 'Manter, provisório');
  assert.strictEqual(v(limpa, teste(5, { razaoCusto: null })), 'Manter, provisório');
});

test('nota do teste compara com e sem o plugin', () => {
  const n = (a, b, extra = {}) => notaDoTeste({ qualidadeA: a, qualidadeB: b, aprovadosA: [1, 1], aprovadosB: [1, 1], ganhoExclusivo: false, ...extra });
  assert.strictEqual(n([4, 4], [3, 4]), 1);
  assert.strictEqual(n([3, 3], [5, 5], { aprovadosB: [1, 0.5] }), 1);
  assert.strictEqual(n([4, 4], [4, 4]), 2);
  assert.strictEqual(n([4, 4], [4, 4], { ganhoExclusivo: true }), 3);
  assert.strictEqual(n([3, 4], [4, 4]), 3);
  assert.strictEqual(n([3, 4], [4, 5]), 4);
  assert.strictEqual(n([3, 3], [5, 5]), 5);
});

test('nota só da auditoria', () => {
  assert.strictEqual(notaDaAuditoria(limpa), 4);
  assert.strictEqual(notaDaAuditoria(atencao('x')), 3);
  assert.strictEqual(notaDaAuditoria({ veredito_seguranca: 'Não instalar', achados: [] }), 1);
});

test('gravação barrada pelo teste não vira "Descartar", mas um ganho real continua valendo', () => {
  const r = decidir(limpa, teste(2, { gravacaoNegada: true }));
  assert.strictEqual(r.veredito, 'Não testado na prática');
  assert.match(r.regra, /não permitiu/);
  assert.strictEqual(decidir(limpa, teste(2)).veredito, 'Descartar');
  assert.strictEqual(decidir(limpa, teste(4, { gravacaoNegada: true })).nota, 4);
});
