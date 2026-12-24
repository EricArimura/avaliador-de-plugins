'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarDados, visiveis } = require('../lib/dados');

const r = (id, dia, decisao, extra = {}) => ({
  id, criadoEm: `2026-12-${dia}T10:00:00.000Z`, decisao, origem: { dono: 'Dono', repo: 'repo' }, item: { nome: 'Notion', pasta: '' }, ...extra,
});
const ver = (lista) => visiveis(lista).map((x) => `${x.id}:${x.decisao}`);

test('o mesmo item aparece só na aba da decisão mais recente', () => {
  assert.deepStrictEqual(ver([r('a', 10, 'sim'), r('b', 12, 'nao'), r('c', 11, null)]), ['b:nao']);
  assert.deepStrictEqual(visiveis([r('a', 10, 'sim'), r('b', 11, 'nao')])[0].anteriores, ['a']);
  // Conta quando a pessoa decidiu, e não quando a avaliação foi feita.
  assert.deepStrictEqual(ver([r('a', 10, 'talvez', { decididoEm: '2026-12-20T10:00:00.000Z' }), r('b', 11, 'nao')]), ['a:talvez']);
});

test('avaliação nova sem decisão fica em espera e a antiga guarda a escolha', () => {
  assert.deepStrictEqual(ver([r('a', 10, 'sim'), r('b', 11, null), r('c', 12, null)]), ['c:null', 'a:sim']);
});

test('itens diferentes não se misturam', () => {
  const outro = { item: { nome: 'Outro', pasta: 'x' } };
  assert.deepStrictEqual(ver([r('a', 10, 'sim'), r('b', 11, 'nao', outro)]), ['b:nao', 'a:sim']);
});

test('trocar a decisão move o item, e apagar inclui as cópias antigas', () => {
  const dados = criarDados(fs.mkdtempSync(path.join(os.tmpdir(), 'abas-')));
  for (const [id, dia] of [['antigo-0001', 10], ['recente-0001', 11]]) {
    dados.salvar(r(id, dia, null));
    fs.mkdirSync(dados.caminho('copias', id));
    fs.writeFileSync(path.join(dados.caminho('copias', id), 'a.txt'), '12345');
  }
  dados.decidir('antigo-0001', 'sim');
  dados.decidir('recente-0001', 'nao');
  assert.deepStrictEqual(dados.listarVisiveis().map((x) => [x.id, x.decisao]), [['recente-0001', 'nao']]);
  assert.strictEqual(dados.tamanhoComAnteriores('recente-0001').bytes, 10);
  assert.deepStrictEqual(dados.comAnteriores('recente-0001'), ['recente-0001', 'antigo-0001']);
});
