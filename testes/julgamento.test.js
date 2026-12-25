'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { esconderNomes, juntarJulgamentos } = require('../lib/testeAB');
const { CENARIOS } = require('../lib/cenarios');

test('o nome do item some das entregas, sem estragar outras palavras', () => {
  const c = CENARIOS.planejamento;
  const r = esconderNomes('<!-- /founder:validar -->\n<!-- nota comum -->\nRode `/founder:x`. O Founder ajuda; cofounders não muda.', ['founder', ''], c);
  assert.strictEqual(r, '<!-- nota comum -->\nRode `/ferramenta:x`. O ferramenta ajuda; cofounders não muda.');
  assert.strictEqual(esconderNomes('a.b axb', ['a.b'], c), 'ferramenta axb');
  assert.strictEqual(esconderNomes('ideia ab', ['ideia', 'ab'], c), 'ideia ab', 'palavras da tarefa e nomes curtos ficam');
});

test('três julgamentos: nota do meio, critérios da maioria e textos do mais próximo', () => {
  const j = (a, b, criterios, comparacao) => ({ comparacao, porRotulo: { A1: { nota: a, criterios_atendidos: [1], letra: 'W' }, B1: { nota: b, criterios_atendidos: criterios, letra: 'X' } } });
  const r = juntarJulgamentos([j(3, 5, [1, 2], 'longe'), j(4, 4, [1, 2], 'perto'), j(4, 3, [1], 'outro')]);
  assert.deepStrictEqual([r.porRotulo.A1.nota, r.porRotulo.B1.nota], [4, 4]);
  assert.deepStrictEqual(r.porRotulo.B1.criterios_atendidos, [1, 2]);
  assert.deepStrictEqual(r.porRotulo.B1.notas, [5, 4, 3]);
  assert.strictEqual(r.comparacao, 'perto');
});
