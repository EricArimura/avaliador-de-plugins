'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { montarPassos, psAspas } = require('../lib/instalacao');

const opcoes = { pastaCopias: 'C:\\Eric Arimura\\dados\\copias', copiaExiste: true };
const textos = (r) => r.comandos.map((c) => c.texto);

test('plugin com marketplace próprio', () => {
  const r = montarPassos({ id: 'x', origem: { dono: 'd', repo: 'r' }, item: { tipo: 'plugin', nome: 'p', marketplace: 'm' } }, opcoes);
  assert.deepStrictEqual(textos(r), ['/plugin marketplace add d/r', '/plugin install p@m']);
  assert.strictEqual(r.desinstalar[0].texto, '/plugin uninstall p@m');
});

test('plugin do catálogo oficial', () => {
  const r = montarPassos({ origem: { dono: 'makenotion', repo: 'n', catalogo: true, nomeCatalogo: 'notion' }, item: { tipo: 'plugin', nome: 'outro' } }, opcoes);
  assert.deepStrictEqual(textos(r), ['/plugin marketplace add anthropics/claude-plugins-official', '/plugin install notion@claude-plugins-official']);
});

test('skill solta: copia a pasta analisada', () => {
  const r = montarPassos({ id: '20261224-abc', origem: { dono: 'blader', repo: 'napkin', pasta: '' }, item: { tipo: 'skill', nome: 'napkin', pasta: '' } }, opcoes);
  assert.ok(r.certo);
  assert.strictEqual(textos(r)[1], "Copy-Item -Recurse -LiteralPath 'C:\\Eric Arimura\\dados\\copias\\20261224-abc' -Destination '.claude\\skills\\napkin'");
});

test('quando não há certeza, aponta para o repositório', () => {
  for (const [item, origem, copiaExiste] of [
    [{ tipo: 'plugin', nome: 'p', marketplace: null }, { dono: 'd', repo: 'r' }, true],
    [{ tipo: 'plugin', nome: 'p; rm -rf', marketplace: 'm' }, { dono: 'd', repo: 'r' }, true],
    [{ tipo: 'skill', nome: 'a b & c', pasta: "x';calc" }, { dono: 'd', repo: 'r' }, true],
    [{ tipo: 'skill', nome: 's', pasta: '' }, { dono: 'd', repo: 'r' }, false],
    [{ tipo: 'outro', nome: 's' }, { dono: 'd', repo: 'r' }, true],
  ]) {
    const r = montarPassos({ id: 'x', origem, item }, { ...opcoes, copiaExiste });
    assert.deepStrictEqual([r.certo, r.comandos.length, r.link], [false, 0, 'https://github.com/d/r']);
  }
});

test('aspas do PowerShell são dobradas', () => {
  assert.strictEqual(psAspas("a'b\u2019c"), "'a''b\u2019\u2019c'");
});
