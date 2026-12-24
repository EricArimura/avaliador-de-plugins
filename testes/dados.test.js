'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarDados } = require('../lib/dados');

const novo = () => criarDados(fs.mkdtempSync(path.join(os.tmpdir(), 'dados com espaço-')));

test('apaga a cópia e os testes, mas mantém o relatório e a escolha', () => {
  const d = novo();
  const id = d.novoId();
  for (const tipo of ['copias', 'testes']) {
    fs.mkdirSync(path.join(d.caminho(tipo, id), 'a'), { recursive: true });
    const arquivo = path.join(d.caminho(tipo, id), 'a', 'x.txt');
    fs.writeFileSync(arquivo, '12345');
    fs.chmodSync(arquivo, 0o444);
  }
  d.salvar({ id, decisao: null });
  d.decidir(id, 'talvez');
  assert.strictEqual(d.tamanhoCopia(id).bytes, 10);
  d.apagarCopias(id);
  assert.deepStrictEqual(d.tamanhoCopia(id), { existe: false, bytes: 0 });
  assert.strictEqual(d.ler(id).decisao, 'talvez');
  assert.ok(d.ler(id).copiaApagada);
});

test('não sai da pasta nem segue junções', () => {
  const d = novo();
  const fora = fs.mkdtempSync(path.join(os.tmpdir(), 'fora-'));
  fs.writeFileSync(path.join(fora, 'importante.txt'), 'não apagar');
  for (const id of ['..', '../../x', 'C:\\Windows']) assert.throws(() => d.apagarCopias(id), /inválido|Identificador/);

  // Junção no lugar da própria cópia: recusa.
  const id = d.novoId();
  fs.symlinkSync(fora, d.caminho('copias', id), 'junction');
  assert.throws(() => d.apagarCopias(id), /atalho/);

  // Junção dentro da cópia: remove só o atalho.
  const id2 = d.novoId();
  fs.mkdirSync(d.caminho('copias', id2));
  fs.symlinkSync(fora, path.join(d.caminho('copias', id2), 'atalho'), 'junction');
  d.apagarCopias(id2);
  assert.ok(!fs.existsSync(d.caminho('copias', id2)));
  assert.ok(fs.existsSync(path.join(fora, 'importante.txt')));
});

test('recusa escolhas desconhecidas', () => {
  const d = novo();
  const id = d.novoId();
  d.salvar({ id });
  assert.throws(() => d.decidir(id, 'apagar'));
});
