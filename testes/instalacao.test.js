'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { montarPassos, psAspas, podeFixar } = require('../lib/instalacao');

const opcoes = { pastaCopias: 'C:\\Eric Arimura\\dados\\copias', copiaExiste: true, versaoClaude: '2.1.351', hashAtual: 'h' };
const sha = 'a1'.repeat(20);
const textos = (r) => r.comandos.map((c) => c.texto);

test('plugin com marketplace próprio', () => {
  const rel = { id: 'x', origem: { dono: 'd', repo: 'r', commit: sha }, item: { tipo: 'plugin', nome: 'p', marketplace: 'm' } };
  const r = montarPassos(rel, opcoes);
  assert.deepStrictEqual(textos(r), [`/plugin marketplace add d/r#${sha}`, '/plugin install p@m']);
  assert.match(r.versao, /commit a1a1a1a/);
  assert.ok(r.avisos.some((a) => /atualização automática desligada/.test(a)));
  // Sem versão suficiente do Claude Code, ou sem commit válido, não há comando sem fixar.
  for (const [relatorio, extra] of [[rel, { versaoClaude: '2.1.323' }], [rel, { versaoClaude: null }], [{ ...rel, origem: { dono: 'd', repo: 'r', commit: 'main' } }, {}]]) {
    const s = montarPassos(relatorio, { ...opcoes, ...extra });
    assert.deepStrictEqual([s.certo, s.comandos.length, s.reavaliar], [false, 0, true]);
  }
  assert.ok(podeFixar('2.1.324') && podeFixar('2.2.0') && podeFixar('3.0.0') && !podeFixar('2.0.999'));
  assert.strictEqual(r.desinstalar[0].texto, '/plugin uninstall p@m');
});

test('plugin do catálogo oficial: não fixa, compara a versão', () => {
  const rel = { origem: { dono: 'makenotion', repo: 'n', commit: sha, catalogo: true, nomeCatalogo: 'notion' }, item: { tipo: 'plugin', nome: 'outro' } };
  const igual = montarPassos(rel, { ...opcoes, shaNoCatalogo: sha });
  assert.deepStrictEqual(textos(igual), ['/plugin marketplace add anthropics/claude-plugins-official', '/plugin install notion@claude-plugins-official']);
  assert.deepStrictEqual([igual.reavaliar, /mesma versão/.test(igual.versao)], [false, true]);
  for (const [shaNoCatalogo, motivo] of [['b'.repeat(40), /versão diferente/], [null, /não dá para saber/]]) {
    const r = montarPassos(rel, { ...opcoes, shaNoCatalogo });
    assert.strictEqual(r.reavaliar, true);
    assert.match(r.avisos.join(' '), motivo);
  }
});

test('cópia alterada ou risco crítico: sem comandos', () => {
  const rel = { id: '20261224-abc', hash: 'h', origem: { dono: 'd', repo: 'r' }, item: { tipo: 'skill', nome: 's', pasta: '' } };
  assert.strictEqual(montarPassos(rel, opcoes).certo, true);
  assert.deepStrictEqual([montarPassos(rel, { ...opcoes, hashAtual: 'outro' }).certo, montarPassos({ ...rel, hash: undefined }, opcoes).reavaliar], [false, true]);
  assert.strictEqual(montarPassos({ ...rel, verificacoes: { achados: [{ nivel: 'critico' }] } }, opcoes).comandos.length, 0);
});

test('skill solta: copia a pasta analisada', () => {
  const r = montarPassos({ id: '20261224-abc', hash: 'h', origem: { dono: 'blader', repo: 'napkin', pasta: '' }, item: { tipo: 'skill', nome: 'napkin', pasta: '' } }, opcoes);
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
